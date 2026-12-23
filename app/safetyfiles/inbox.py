"""What the inbox lists for a person: their delegations, and evidence waiting on them (ADRs 0016 and 0018).

The inbox page, the envelope's count and the seen route all read the same
lists from here, so the number on the envelope is always the number of
rows the inbox shows waiting.

**The index only narrows which files to open.** Each file still decides:
a delegation through `member_mitigations`, evidence waiting for a CSO
through `can_give_mitigation`, and evidence returned to a member through
their live delegation. A stale `IndexedDelegation` or `IndexedSubmission`
row grants nothing, and a missing one only leaves its item out until the
index is rebuilt.

**Whether a delegation is seen is not evidence.** It is a `DelegationSeen`
row, a fact about one person's reading, kept out of the safety file's Git
history.
"""

from __future__ import annotations

from dataclasses import dataclass

from django.contrib.auth.models import AbstractBaseUser, AnonymousUser

from app.organisations.models import Membership
from app.safetyfiles.access import can_give_mitigation, current_actor, member_mitigations
from app.safetyfiles.models import DelegationSeen, SafetyFile, SubmissionState
from app.safetyfiles.submission_index import inbox_state
from safety_file.delegation import Delegation, Delegations
from safety_file.errors import SafetyFileError

#: Whoever is making the request, signed in or not.
Actor = AbstractBaseUser | AnonymousUser


@dataclass(frozen=True)
class GivenMitigation:
    """One mitigation delegated to the person, as the inbox lists it.

    Attributes:
        slug: The safety file's slug, for the member's page.
        file_name: The safety file's name.
        mitigation_id: The mitigation, such as `MIT-001`.
        title: The mitigation's title, which the member may read.
        status: The mitigation's status.
        new: Whether the person has not yet opened its delegation.
    """

    slug: str
    file_name: str
    mitigation_id: str
    title: str
    status: str
    new: bool


def own_active_delegations(delegations: Delegations, user_id: str) -> dict[str, Delegation]:
    """The person's active delegation of each mitigation, by mitigation ID.

    A person holds at most one active delegation of a mitigation, which the
    storage layer and `give_mitigation` both enforce. Only their own are
    returned, so a caller never reads out another member's ask.

    Args:
        delegations: Every delegation the file records.
        user_id: The person's account ID.

    Returns:
        Each mitigation ID mapped to that person's active delegation of it.
    """
    return {
        value.mitigation_id: value
        for value in delegations.active
        if value.person.user_id == user_id
    }


def mitigations_given_to(actor: Actor) -> list[GivenMitigation]:
    """Every mitigation the signed-in person may read as a member, new ones first.

    Args:
        actor: The signed-in account, or an anonymous one.

    Returns:
        The mitigations, those not yet opened first, each group in safety
        file name order. Empty for someone who is not a current, verified
        account.
    """
    current = current_actor(actor)
    if current is None:
        return []

    organisations = Membership.objects.filter(user=current, active=True).values("organisation_id")
    candidates = SafetyFile.objects.filter(
        team_managed=True,
        organisation_unit_id__in=organisations,
        indexed_delegations__user_id=current.pk,
        indexed_delegations__active=True,
    ).distinct()
    seen = {
        (safety_file_id, str(delegation_id))
        for safety_file_id, delegation_id in DelegationSeen.objects.filter(
            user=current
        ).values_list("safety_file_id", "delegation_id")
    }
    given: list[GivenMitigation] = []

    for safety_file in candidates.order_by("name"):
        try:
            repository = safety_file.repository()
            with repository.snapshot():
                delegations = repository.delegations()
                held = member_mitigations(repository.team(), delegations, current)
                own = own_active_delegations(delegations, str(current.pk))
                given.extend(
                    GivenMitigation(
                        slug=safety_file.slug,
                        file_name=safety_file.name,
                        mitigation_id=mitigation.id,
                        title=mitigation.title,
                        status=mitigation.status,
                        new=(safety_file.pk, own[mitigation.id].id) not in seen,
                    )
                    for mitigation in repository.mitigations()
                    if mitigation.id in held
                )
        except SafetyFileError, OSError:
            # An unreadable file cannot establish a grant. An operator
            # inspects it; the inbox lists what it can prove.
            continue

    # A stable sort, so each group keeps the files' order.
    given.sort(key=lambda item: not item.new)

    return given


@dataclass(frozen=True)
class EvidenceToDecide:
    """A member's evidence waiting for the signed-in CSO to verify or return.

    Attributes:
        slug: The safety file's slug, for the mitigation's page.
        file_name: The safety file's name.
        mitigation_id: The mitigation, such as `MIT-001`.
        title: The mitigation's title.
        sent_by: The member's name, as the file records it.
        sent_at: When they sent it, as an ISO 8601 date and time.
    """

    slug: str
    file_name: str
    mitigation_id: str
    title: str
    sent_by: str
    sent_at: str


@dataclass(frozen=True)
class EvidenceReturned:
    """The signed-in member's evidence a CSO returned, with nothing sent since.

    Attributes:
        slug: The safety file's slug, for the member's page.
        file_name: The safety file's name.
        mitigation_id: The mitigation, such as `MIT-001`.
        title: The mitigation's title, which the member may read.
        returned_at: When a CSO returned it, as an ISO 8601 date and time.
        reason: The CSO's reason, which the member's page shows too.
    """

    slug: str
    file_name: str
    mitigation_id: str
    title: str
    returned_at: str
    reason: str


def evidence_to_decide(actor: Actor) -> list[EvidenceToDecide]:
    """Every member's evidence waiting on a file whose team names the person as a CSO.

    Args:
        actor: The signed-in account, or an anonymous one.

    Returns:
        The waiting submissions, the longest waiting first. Empty for
        someone who is not a current, verified account, or not named as a
        CSO with a live appointment on any file's team.
    """
    current = current_actor(actor)
    if current is None:
        return []

    appointed = Membership.objects.filter(
        user=current, active=True, cso_appointment__isnull=False
    ).values("organisation_id")
    candidates = SafetyFile.objects.filter(
        team_managed=True,
        organisation_unit_id__in=appointed,
        indexed_submissions__state=SubmissionState.WAITING,
    ).distinct()
    found: list[EvidenceToDecide] = []

    for safety_file in candidates.order_by("name"):
        try:
            repository = safety_file.repository()
            with repository.snapshot():
                team = repository.team()
                if team is None or not can_give_mitigation(team, current):
                    continue

                titles = {value.id: value.title for value in repository.mitigations()}
                found.extend(
                    EvidenceToDecide(
                        slug=safety_file.slug,
                        file_name=safety_file.name,
                        mitigation_id=value.mitigation_id,
                        title=titles[value.mitigation_id],
                        sent_by=value.person.name,
                        sent_at=value.submitted_at,
                    )
                    for value in repository.evidence().waiting
                    if value.mitigation_id in titles
                )
        except SafetyFileError, OSError:
            # An unreadable file cannot establish a grant, as above.
            continue

    found.sort(key=lambda item: item.sent_at)

    return found


def evidence_returned_to(actor: Actor) -> list[EvidenceReturned]:
    """The person's returned evidence, under a delegation they still hold, with nothing sent since.

    One leaves the list when they send again under the same delegation, or
    when the delegation is removed or no longer matches their membership.

    Args:
        actor: The signed-in account, or an anonymous one.

    Returns:
        The returned submissions, in safety file name order. Empty for
        someone who is not a current, verified account.
    """
    current = current_actor(actor)
    if current is None:
        return []

    organisations = Membership.objects.filter(user=current, active=True).values("organisation_id")
    candidates = SafetyFile.objects.filter(
        team_managed=True,
        organisation_unit_id__in=organisations,
        indexed_submissions__user_id=current.pk,
        indexed_submissions__state=SubmissionState.RETURNED,
    ).distinct()
    found: list[EvidenceReturned] = []

    for safety_file in candidates.order_by("name"):
        try:
            repository = safety_file.repository()
            with repository.snapshot():
                delegations = repository.delegations()
                held = member_mitigations(repository.team(), delegations, current)
                own = own_active_delegations(delegations, str(current.pk))
                record = repository.evidence()
                titles = {value.id: value.title for value in repository.mitigations()}

                for index, value in enumerate(record.submissions):
                    live = own.get(value.mitigation_id)
                    if (
                        value.mitigation_id in held
                        and value.mitigation_id in titles
                        and live is not None
                        and live.id == value.delegation_id
                        and value.person.user_id == str(current.pk)
                        and value.decision is not None
                        and inbox_state(record, index, value) == SubmissionState.RETURNED
                    ):
                        found.append(
                            EvidenceReturned(
                                slug=safety_file.slug,
                                file_name=safety_file.name,
                                mitigation_id=value.mitigation_id,
                                title=titles[value.mitigation_id],
                                returned_at=value.decision.at,
                                reason=value.decision.reason,
                            )
                        )
        except SafetyFileError, OSError:
            continue

    return found


def mark_seen(safety_file: SafetyFile, actor: Actor, mitigation_id: str) -> bool:
    """Record that the person has opened the mitigation delegated to them.

    Only the mitigation's own member marks it: the same decision as their
    read of it. Marking it again changes nothing.

    Args:
        safety_file: The file holding the delegation.
        actor: The signed-in account.
        mitigation_id: The mitigation they opened.

    Returns:
        True once marked, or False when they hold no active delegation of
        it that `member_mitigations` accepts.
    """
    current = current_actor(actor)
    if current is None:
        return False

    repository = safety_file.repository()
    with repository.snapshot():
        delegations = repository.delegations()
        if mitigation_id not in member_mitigations(repository.team(), delegations, current):
            return False
        delegation_id = own_active_delegations(delegations, str(current.pk))[mitigation_id].id

    # Two openings at once both try to insert; the constraint keeps one.
    DelegationSeen.objects.bulk_create(
        [DelegationSeen(user=current, safety_file=safety_file, delegation_id=delegation_id)],
        ignore_conflicts=True,
    )

    return True

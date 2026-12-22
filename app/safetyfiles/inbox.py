"""The mitigations delegated to a person, and which of them they have not opened (ADR 0016).

The inbox page, the envelope's count and the seen route all read the same
list from here, so the number on the envelope is always the number of rows
the inbox marks new.

**The index only narrows which files to open.** Each file still decides
through `member_mitigations`: a stale `IndexedDelegation` row grants
nothing, and a missing one only leaves the delegation out until the index
is rebuilt.

**Whether a delegation is seen is not evidence.** It is a `DelegationSeen`
row, a fact about one person's reading, kept out of the safety file's Git
history.
"""

from __future__ import annotations

from dataclasses import dataclass

from django.contrib.auth.models import AbstractBaseUser, AnonymousUser

from app.organisations.models import Membership
from app.safetyfiles.access import current_actor, member_mitigations
from app.safetyfiles.models import DelegationSeen, SafetyFile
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

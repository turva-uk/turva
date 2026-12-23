"""What the inbox lists for a person: everything asked of them, to do or done (ADRs 0016 and 0018).

The inbox page shows one list, `inbox_items`: one row for each thing a
person is asked about, whatever kind it is, newest first. Nothing leaves
it. The envelope counts the rows still to do from the same list, so its
number is always the number of rows drawn heavy.

**A row has one state: to do or done.** A task is to do until the safety
file records it done: evidence to verify until a CSO verifies or returns
it, or the member replaces it, and evidence to give until the member sends
it. Opening a task changes nothing. A row that only informs, such as
"Evidence verified" for its member, is to do until they open its page,
since reading it is all anyone can check.

**The index only narrows which files to open.** Each file still decides:
a delegation through `member_mitigations`, and a CSO's rows through
`can_give_mitigation`. A stale `IndexedDelegation` row grants nothing, and
a missing one only leaves its rows out until the index is rebuilt.

**Whether a row is opened is not evidence.** It is a `SubmissionSeen`
row, a fact about one person's reading, kept out of the safety file's Git
history.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from django.contrib.auth.models import AbstractBaseUser, AnonymousUser

from app.organisations.models import Membership
from app.safetyfiles.access import can_give_mitigation, current_actor, member_mitigations
from app.safetyfiles.models import SafetyFile, SubmissionSeen
from safety_file.delegation import Delegation, Delegations
from safety_file.errors import SafetyFileError
from safety_file.evidence import EvidenceRecord, Submission
from safety_file.models import Mitigation

#: Whoever is making the request, signed in or not.
Actor = AbstractBaseUser | AnonymousUser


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


def mark_seen(safety_file: SafetyFile, actor: Actor, mitigation_id: str) -> bool:
    """Record that the member has opened the mitigation delegated to them.

    Only the mitigation's own member marks it: the same decision as their
    read of it. It marks every CSO's decision on their evidence under the
    delegation, since their page shows each one, so "Evidence verified" is
    done. Their delegation itself needs no mark: "Give evidence" is to do
    until they send. Marking again changes nothing.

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
        decided = [
            value.id
            for value in _own_submissions(repository.evidence(), delegation_id, str(current.pk))
            if value.decision is not None
        ]

    # Two openings at once both try to insert; the constraint keeps one.
    SubmissionSeen.objects.bulk_create(
        [
            SubmissionSeen(user=current, safety_file=safety_file, submission_id=submission_id)
            for submission_id in decided
        ],
        ignore_conflicts=True,
    )

    return True


#: What an inbox row says: what its person is asked to do, or how it ended.
Ask = Literal[
    "verify_evidence",
    "evidence_returned",
    "evidence_replaced",
    "give_evidence",
    "waiting_for_cso",
    "give_evidence_again",
    "evidence_verified",
]

#: Which page a row opens: the mitigation's, for a CSO, or the member's own.
Opens = Literal["mitigation", "member"]


@dataclass(frozen=True)
class InboxItem:
    """One row of the inbox: something a person was asked to do, and about what.

    Attributes:
        ask: What they are asked to do, or how it ended.
        opens: Which page the row opens.
        slug: The safety file's slug, for the page the row opens.
        file_name: The safety file's name.
        mitigation_id: The mitigation the row is about, such as `MIT-001`.
        title: The mitigation's title, which the person may read.
        sent_from: Who the row came from: the member who sent the
            evidence, the CSO who delegated the mitigation, or the CSO who
            decided the evidence.
        at: When the row's latest event happened, as an ISO 8601 date and
            time: delegated, sent, replaced, returned or verified.
        to_do: Whether it still waits on the person: a task not yet done,
            or something that informs them not yet opened.
    """

    ask: Ask
    opens: Opens
    slug: str
    file_name: str
    mitigation_id: str
    title: str
    sent_from: str
    at: str
    to_do: bool


def _own_submissions(record: EvidenceRecord, delegation_id: str, user_id: str) -> list[Submission]:
    """The person's own submissions under one delegation, oldest first."""
    return [
        value
        for value in record.submissions
        if value.delegation_id == delegation_id and value.person.user_id == user_id
    ]


def _seen_submissions(user_id: object) -> set[tuple[int, str]]:
    """Every submission the person has opened, as (safety file, submission ID) pairs."""
    return {
        (safety_file_id, str(submission_id))
        for safety_file_id, submission_id in SubmissionSeen.objects.filter(
            user_id=user_id
        ).values_list("safety_file_id", "submission_id")
    }


def _member_item(
    safety_file: SafetyFile,
    mitigation: Mitigation,
    delegation: Delegation,
    record: EvidenceRecord,
    user_id: str,
    seen: set[tuple[int, str]],
) -> InboxItem:
    """A member's row for one live delegation, whose ask follows their latest evidence on it."""
    mine = _own_submissions(record, delegation.id, user_id)
    latest = mine[-1] if mine else None
    ask: Ask
    sent_from = delegation.delegated_by.name

    if latest is None:
        # Their task is to send evidence, so opening it changes nothing.
        ask = "give_evidence"
        at = delegation.delegated_at
        to_do = True
    elif latest.decision is None:
        # Nothing for them to do: it waits on a CSO.
        ask = "waiting_for_cso"
        at = latest.submitted_at
        to_do = False
    elif latest.decision.outcome == "returned":
        ask = "give_evidence_again"
        sent_from = latest.decision.by.name
        at = latest.decision.at
        to_do = True
    else:
        # It only informs them, so reading it is acting on it.
        ask = "evidence_verified"
        sent_from = latest.decision.by.name
        at = latest.decision.at
        to_do = (safety_file.pk, latest.id) not in seen

    return InboxItem(
        ask=ask,
        opens="member",
        slug=safety_file.slug,
        file_name=safety_file.name,
        mitigation_id=mitigation.id,
        title=mitigation.title,
        sent_from=sent_from,
        at=at,
        to_do=to_do,
    )


def _member_items(actor: Actor) -> list[InboxItem]:
    """One row for each mitigation delegated to the person, while the delegation is live."""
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
    seen = _seen_submissions(current.pk)
    found: list[InboxItem] = []

    for safety_file in candidates.order_by("name"):
        try:
            repository = safety_file.repository()
            with repository.snapshot():
                delegations = repository.delegations()
                held = member_mitigations(repository.team(), delegations, current)
                own = own_active_delegations(delegations, str(current.pk))
                record = repository.evidence()
                found.extend(
                    _member_item(
                        safety_file, mitigation, own[mitigation.id], record, str(current.pk), seen
                    )
                    for mitigation in repository.mitigations()
                    if mitigation.id in held
                )
        except SafetyFileError, OSError:
            # An unreadable file cannot establish a grant, as above.
            continue

    return found


def _cso_item(
    safety_file: SafetyFile, record: EvidenceRecord, submission: Submission, title: str
) -> InboxItem:
    """A CSO's row for one member's submission: to verify while it waits, then how it ended."""
    ask: Ask
    at = submission.submitted_at

    if submission.waiting:
        ask = "verify_evidence"
    elif submission.decision is not None:
        ask = (
            "evidence_returned"
            if submission.decision.outcome == "returned"
            else "evidence_verified"
        )
        at = submission.decision.at
    else:
        # Replaced by the member's later submission, which is its own row.
        ask = "evidence_replaced"
        at = next(
            (
                value.submitted_at
                for value in record.submissions
                if value.id == submission.replaced_by
            ),
            at,
        )

    return InboxItem(
        ask=ask,
        opens="mitigation",
        slug=safety_file.slug,
        file_name=safety_file.name,
        mitigation_id=submission.mitigation_id,
        title=title,
        sent_from=submission.person.name,
        at=at,
        to_do=submission.waiting,
    )


def _cso_items(actor: Actor) -> list[InboxItem]:
    """Every member's submission on a file whose team names the person as a CSO, decided or not."""
    current = current_actor(actor)
    if current is None:
        return []

    appointed = Membership.objects.filter(
        user=current, active=True, cso_appointment__isnull=False
    ).values("organisation_id")
    # Every submission is sent under a delegation, live or removed, so a
    # file with none indexed has no submissions to open it for.
    candidates = SafetyFile.objects.filter(
        team_managed=True,
        organisation_unit_id__in=appointed,
        indexed_delegations__isnull=False,
    ).distinct()
    found: list[InboxItem] = []

    for safety_file in candidates.order_by("name"):
        try:
            repository = safety_file.repository()
            with repository.snapshot():
                team = repository.team()
                if team is None or not can_give_mitigation(team, current):
                    continue

                titles = {value.id: value.title for value in repository.mitigations()}
                record = repository.evidence()
                found.extend(
                    _cso_item(safety_file, record, value, titles[value.mitigation_id])
                    for value in record.submissions
                    if value.mitigation_id in titles
                )
        except SafetyFileError, OSError:
            # An unreadable file cannot establish a grant, as above.
            continue

    return found


def inbox_items(actor: Actor) -> list[InboxItem]:
    """Everything the person has been asked, as one list, newest first.

    For a CSO, each member's submission on a file whose team names them,
    to verify while it waits and then how it ended. For a member, each
    mitigation delegated to them, whose ask follows their evidence on it.
    Each is confirmed against its file.

    Args:
        actor: The signed-in account, or an anonymous one.

    Returns:
        The rows, the latest event first. Empty for someone who is not a
        current, verified account.
    """
    current = current_actor(actor)
    if current is None:
        return []

    found = _cso_items(current) + _member_items(current)

    found.sort(key=lambda item: datetime.fromisoformat(item.at), reverse=True)

    return found

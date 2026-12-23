"""A member submits evidence for a delegated mitigation, and a CSO verifies or returns it (ADR 0018).

Each service takes ADR 0006's locks in order, opens the version the person
opened, checks their access inside the locks, and writes one commit with
an explicit author, so a delegation removed after the page was opened
refuses the send. Nothing here changes a hazard.
"""

from __future__ import annotations

from dataclasses import replace
from uuid import uuid4

from django.core.exceptions import PermissionDenied
from django.http import Http404
from django.utils import timezone

from app.accounts.models import User
from app.organisations.models import Membership
from app.safetyfiles.access import can_give_mitigation, locked_file, member_mitigations
from app.safetyfiles.inbox import record_rows
from app.safetyfiles.models import InboxRowKind, SafetyFile
from app.safetyfiles.services import author_for
from app.safetyfiles.submission_index import index_submissions
from app.safetyfiles.teams import actor_identity, now
from safety_file.delegation import Delegation, Delegations
from safety_file.errors import ValidationError
from safety_file.evidence import Decision, EvidenceRecord, Outcome, Submission
from safety_file.models import Mitigation
from safety_file.team import FileTeam


def evidence_text(submission: Submission) -> str:
    """The mitigation's evidence statement once a submission is verified.

    The member's statement, then their references, one a line, as plain
    text. A web address stays plain text wherever the evidence is shown.
    """
    if not submission.references:
        return submission.statement

    listed = "\n".join(f"- {value}" for value in submission.references)

    return f"{submission.statement.rstrip()}\n\nReferences:\n{listed}"


def _deciders(team: FileTeam) -> list[int]:
    """Each CSO named on the team who may decide a submission now."""
    named = {person.user_id for person in (team.accountable, *team.collaborators)}

    return [
        user.pk
        for user in User.objects.filter(pk__in=named, is_active=True)
        if can_give_mitigation(team, user)
    ]


def _live_delegation(
    team: FileTeam, delegations: Delegations, actor: User, mitigation_id: str
) -> Delegation | None:
    """The actor's active delegation of the mitigation, under their live membership and tenure."""
    if mitigation_id not in member_mitigations(team, delegations, actor):
        return None

    live = {
        (str(pk), str(tenure))
        for pk, tenure in Membership.objects.filter(
            organisation_id=team.organisation_id, user=actor, active=True
        ).values_list("pk", "tenure")
    }

    return next(
        (
            value
            for value in delegations.active
            if value.mitigation_id == mitigation_id
            and value.person.user_id == str(actor.pk)
            and (value.person.membership_id, value.person.tenure_id) in live
        ),
        None,
    )


def submit_evidence(
    safety_file: SafetyFile,
    actor: User,
    *,
    mitigation_id: str,
    statement: str,
    references: list[str],
    expected_head: str,
) -> tuple[Submission, EvidenceRecord, str]:
    """Record a member's evidence for a mitigation delegated to them (ADR 0018).

    The member must hold an active delegation of it, with a live membership
    and the same tenure, checked inside the locks. A waiting submission of
    theirs under the same delegation is kept and marked replaced by this
    one. The mitigation itself does not change.

    Args:
        safety_file: The file whose mitigation the evidence is for.
        actor: The member sending it.
        mitigation_id: The mitigation, such as `MIT-001`.
        statement: What they did, and what shows it is in place.
        references: One line each, possibly none.
        expected_head: The version the member opened.

    Returns:
        The new submission, every submission as recorded, and the new version.

    Raises:
        Http404: The actor holds no live delegation of the mitigation, so
            the file and the mitigation are not shown to exist.
        ValidationError: The opened version is missing, the evidence is
            malformed, or the file does not validate.
        StaleVersionError: The file changed since the member opened it.
    """
    if not isinstance(expected_head, str) or not expected_head:
        raise ValidationError("The version you opened is required before sending evidence.")
    if not isinstance(references, list) or not all(isinstance(value, str) for value in references):
        raise ValidationError("Each reference must be text.")

    with (
        locked_file(safety_file, actor=actor) as (_current, repository, _organisation),
        repository.edit(expected_head=expected_head),
    ):
        team = repository.team()
        delegations = repository.delegations()
        delegation = (
            None if team is None else _live_delegation(team, delegations, actor, mitigation_id)
        )
        if delegation is None:
            raise Http404

        record = repository.evidence()
        sent = Submission(
            id=str(uuid4()),
            delegation_id=delegation.id,
            mitigation_id=mitigation_id,
            person=delegation.person,
            statement=statement,
            references=tuple(value.strip() for value in references),
            based_on=repository.head_sha,
            submitted_at=now(),
        )
        recorded = EvidenceRecord(
            (
                *(
                    replace(value, replaced_by=sent.id)
                    if value.waiting and value.delegation_id == delegation.id
                    else value
                    for value in record.submissions
                ),
                sent,
            )
        )

        repository.save_evidence(
            recorded,
            author_for(actor),
            message=f"feat(evidence): submit evidence for {mitigation_id}",
        )
        # Git first. If indexing fails, the file still holds the evidence;
        # the inbox misses it until the index is rebuilt.
        recorded = repository.evidence()
        index_submissions(safety_file, recorded)
        # A row for each CSO who may decide it now, kept even if they
        # leave the team before reading it.
        record_rows(
            safety_file,
            InboxRowKind.SUBMISSION,
            mitigation_id,
            sent.person.user_id,
            _deciders(team),
        )

        return sent, recorded, repository.head_sha


def _decide(
    safety_file: SafetyFile,
    actor: User,
    *,
    mitigation_id: str,
    submission_id: str,
    outcome: Outcome,
    reason: str,
    expected_head: str,
) -> tuple[Submission, EvidenceRecord, str]:
    if not isinstance(expected_head, str) or not expected_head:
        raise ValidationError("The version you opened is required before deciding evidence.")

    with (
        locked_file(safety_file, actor=actor) as (_current, repository, _organisation),
        repository.edit(expected_head=expected_head),
    ):
        team = repository.team()
        if team is None or not can_give_mitigation(team, actor):
            raise PermissionDenied(
                "Only a CSO named on this file's clinical safety team may verify or return evidence."
            )

        record = repository.evidence()
        target = next(
            (
                value
                for value in record.submissions
                if value.id == str(submission_id) and value.mitigation_id == mitigation_id
            ),
            None,
        )
        if target is None:
            raise ValidationError(f"There is no such submission for {mitigation_id}.")
        if not target.waiting:
            raise ValidationError(
                "This submission was already decided or replaced, so it cannot be decided now."
            )

        decided = replace(
            target,
            decision=Decision(by=actor_identity(actor), at=now(), outcome=outcome, reason=reason),
        )
        mitigation = None
        if outcome == "verified":
            mitigation = _verified(repository.mitigation(mitigation_id), decided)

        repository.save_evidence(
            EvidenceRecord(
                tuple(decided if value is target else value for value in record.submissions)
            ),
            author_for(actor),
            message=(
                f"feat(evidence): verify the evidence for {mitigation_id}"
                if outcome == "verified"
                else f"feat(evidence): return the evidence for {mitigation_id}"
            ),
            mitigation=mitigation,
        )
        recorded = repository.evidence()
        index_submissions(safety_file, recorded)

        return decided, recorded, repository.head_sha


def _verified(mitigation: Mitigation, submission: Submission) -> Mitigation:
    """The mitigation once its evidence is verified: status and evidence, nothing else."""
    if mitigation.status == "withdrawn":
        raise ValidationError(
            f"{mitigation.id} is withdrawn, so its evidence cannot be verified. "
            "Return it, or change the mitigation first."
        )

    return replace(
        mitigation,
        status="verified",
        evidence=evidence_text(submission),
        updated=max(mitigation.updated, timezone.localdate()),
    )


def verify_evidence(
    safety_file: SafetyFile,
    actor: User,
    *,
    mitigation_id: str,
    submission_id: str,
    expected_head: str,
) -> tuple[Submission, EvidenceRecord, str]:
    """A CSO on the team verifies a member's waiting evidence (ADR 0018).

    In the same commit, the mitigation's status becomes `verified` and its
    evidence becomes the member's statement and references. No hazard
    changes. A withdrawn mitigation is refused.

    Args:
        safety_file: The file whose mitigation the evidence is for.
        actor: The CSO verifying it.
        mitigation_id: The mitigation, such as `MIT-001`.
        submission_id: The waiting submission.
        expected_head: The version the CSO opened.

    Returns:
        The decided submission, every submission as recorded, and the new
        version.

    Raises:
        PermissionDenied: The actor is not a CSO named on the team.
        ValidationError: The submission is unknown, not waiting, or the
            mitigation is withdrawn.
        StaleVersionError: The file changed since the CSO opened it.
    """
    return _decide(
        safety_file,
        actor,
        mitigation_id=mitigation_id,
        submission_id=submission_id,
        outcome="verified",
        reason="",
        expected_head=expected_head,
    )


def return_evidence(
    safety_file: SafetyFile,
    actor: User,
    *,
    mitigation_id: str,
    submission_id: str,
    reason: str,
    expected_head: str,
) -> tuple[Submission, EvidenceRecord, str]:
    """A CSO on the team returns a member's waiting evidence, with a reason (ADR 0018).

    The mitigation does not change. The member sees the reason beside their
    submission and can send another.

    Args:
        safety_file: The file whose mitigation the evidence is for.
        actor: The CSO returning it.
        mitigation_id: The mitigation, such as `MIT-001`.
        submission_id: The waiting submission.
        reason: Why it is returned. Required.
        expected_head: The version the CSO opened.

    Returns:
        The decided submission, every submission as recorded, and the new
        version.

    Raises:
        PermissionDenied: The actor is not a CSO named on the team.
        ValidationError: The submission is unknown or not waiting, or the
            reason is empty.
        StaleVersionError: The file changed since the CSO opened it.
    """
    return _decide(
        safety_file,
        actor,
        mitigation_id=mitigation_id,
        submission_id=submission_id,
        outcome="returned",
        reason=reason,
        expected_head=expected_head,
    )

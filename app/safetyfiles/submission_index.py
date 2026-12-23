"""The database index of each file's evidence submissions the inbox may show, rebuilt from Git (ADR 0018).

Git is the record. This index only lets the inbox find the files that may
hold evidence waiting for a CSO, or evidence returned to a member, without
opening every file, so it is replaced wholesale from the file each time,
never edited row by row.
"""

from __future__ import annotations

from django.db import transaction

from app.safetyfiles.models import IndexedSubmission, SafetyFile, SubmissionState
from safety_file.evidence import EvidenceRecord, Submission


def inbox_state(
    record: EvidenceRecord, index: int, submission: Submission
) -> SubmissionState | None:
    """Which inbox list a submission may belong on, or None for neither.

    The index and the inbox's check against the file both ask this, so they
    never disagree about what counts.

    Args:
        record: Every submission the file records.
        index: The submission's place in `record`.
        submission: The submission itself.

    Returns:
        Waiting, returned, or None.
    """
    if submission.waiting:
        return SubmissionState.WAITING

    if submission.decision is None or submission.decision.outcome != "returned":
        return None

    # A returned submission stays on its member's list until they send
    # again under the same delegation.
    sent_again = any(
        later.delegation_id == submission.delegation_id for later in record.submissions[index + 1 :]
    )

    return None if sent_again else SubmissionState.RETURNED


def index_submissions(safety_file: SafetyFile, record: EvidenceRecord) -> None:
    """Replace the file's indexed submissions with those the inbox may show.

    Args:
        safety_file: The file's index row.
        record: Every submission the file records.
    """
    rows: list[IndexedSubmission] = []

    for index, value in enumerate(record.submissions):
        state = inbox_state(record, index, value)
        if state is not None:
            rows.append(
                IndexedSubmission(
                    safety_file=safety_file,
                    submission_id=value.id,
                    delegation_id=value.delegation_id,
                    mitigation_id=value.mitigation_id,
                    user_id=value.person.user_id,
                    state=state,
                )
            )

    with transaction.atomic():
        IndexedSubmission.objects.filter(safety_file=safety_file).delete()
        IndexedSubmission.objects.bulk_create(rows)

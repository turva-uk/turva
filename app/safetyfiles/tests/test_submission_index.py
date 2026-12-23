"""The submission index holds the evidence waiting for a CSO, and evidence returned to its member (ADR 0018).

It is rebuilt from the file each time. The inbox's rows are tested in
`test_inbox.py`.
"""

from __future__ import annotations

from io import StringIO

import pytest
from django.core.management import call_command

from app.api.tests.test_organisations import team_context
from app.safetyfiles.models import IndexedSubmission, SubmissionState
from app.safetyfiles.tests.test_member_evidence import give_back, submit, verify
from app.safetyfiles.tests.test_mitigation_members import context, give

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]


def indexed(context) -> list[tuple[str, str]]:
    return sorted(
        (str(row.submission_id), row.state)
        for row in IndexedSubmission.objects.filter(safety_file=context["file"])
    )


def test_sent_evidence_is_indexed_as_waiting(context):
    give(context)

    sent, _record, _head = submit(context)

    assert indexed(context) == [(sent.id, SubmissionState.WAITING)]


def test_a_replaced_submission_leaves_the_index(context):
    give(context)
    first, _record, _head = submit(context)

    second, _record, _head = submit(context, statement="Fictional: a fuller statement.")

    assert first.id != second.id
    assert indexed(context) == [(second.id, SubmissionState.WAITING)]


def test_verified_evidence_leaves_the_index(context):
    give(context)
    sent, _record, _head = submit(context)

    verify(context, sent.id)

    assert indexed(context) == []


def test_returned_evidence_is_indexed_until_its_member_sends_again(context):
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)
    after_return = indexed(context)

    again, _record, _head = submit(context, statement="Fictional: with the test dates.")

    assert after_return == [(sent.id, SubmissionState.RETURNED)]
    assert indexed(context) == [(again.id, SubmissionState.WAITING)]


def test_rebuilding_the_index_restores_it_from_the_file(context):
    give(context)
    sent, _record, _head = submit(context)
    IndexedSubmission.objects.all().delete()

    call_command("reindex_safety_files", owner=context["admin"].email, stdout=StringIO())

    assert indexed(context) == [(sent.id, SubmissionState.WAITING)]

"""TH-006: the inbox lists evidence waiting for a CSO, and evidence returned to its member (ADR 0018).

The index only narrows which files to open. Each item is confirmed against
the file and the person's live appointment or delegation, so a stale row
never shows anything.
"""

from __future__ import annotations

import uuid
from io import StringIO

import pytest
from django.core.management import call_command

from app.api.tests.test_organisations import team_context
from app.safetyfiles.inbox import Actor, evidence_returned_to, evidence_to_decide
from app.safetyfiles.models import IndexedSubmission, SubmissionState
from app.safetyfiles.tests.test_member_evidence import give_back, submit, verify
from app.safetyfiles.tests.test_mitigation_members import context, give, take_back

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]


def indexed(context) -> list[tuple[str, str]]:
    return sorted(
        (str(row.submission_id), row.state)
        for row in IndexedSubmission.objects.filter(safety_file=context["file"])
    )


def to_decide(user: Actor) -> list[tuple[str, str]]:
    return [(item.mitigation_id, item.sent_by) for item in evidence_to_decide(user)]


def returned(user: Actor) -> list[str]:
    return [item.mitigation_id for item in evidence_returned_to(user)]


def test_returned_evidence_carries_the_csos_reason(context):
    give(context)
    sent, _record, _head = submit(context)
    decided, _record, _head = give_back(context, sent.id, reason="Fictional: add the dates.")

    [item] = evidence_returned_to(context["engineer"])

    assert item.reason == "Fictional: add the dates."
    assert item.returned_at == decided.decision.at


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


@pytest.mark.parametrize("who", ["owner", "colleague"])
def test_every_cso_on_the_team_is_shown_waiting_evidence(context, who):
    give(context)
    sent, _record, _head = submit(context)

    assert to_decide(context[who]) == [("MIT-001", sent.person.name)]


@pytest.mark.parametrize("who", ["unnamed", "admin", "engineer"])
def test_nobody_but_a_cso_on_the_team_is_shown_waiting_evidence(context, who):
    """A CSO of the organisation who is not on the file's team decides nothing."""
    give(context)
    submit(context)

    assert to_decide(context[who]) == []


def test_decided_evidence_leaves_the_csos_list(context):
    give(context)
    sent, _record, _head = submit(context)

    verify(context, sent.id)

    assert to_decide(context["owner"]) == []


def test_returned_evidence_is_shown_to_its_member_until_they_send_again(context):
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)
    before = returned(context["engineer"])

    submit(context, statement="Fictional: with the test dates.")

    assert before == ["MIT-001"]
    assert returned(context["engineer"]) == []
    assert len(to_decide(context["owner"])) == 1


def test_returned_evidence_leaves_the_list_when_access_is_removed(context):
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)

    take_back(context)

    assert returned(context["engineer"]) == []


def test_returned_evidence_under_an_old_delegation_stays_off_the_list(context):
    """Delegating again starts afresh: the old return is not the new delegation's."""
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)
    take_back(context)

    give(context)

    assert returned(context["engineer"]) == []


@pytest.mark.parametrize("who", ["owner", "colleague", "unnamed", "admin"])
def test_returned_evidence_is_shown_only_to_its_member(context, who):
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)

    assert returned(context[who]) == []


def test_a_stale_index_row_shows_nothing(context):
    """The index narrows which files to open; only the file grants."""
    give(context)
    for state in SubmissionState:
        IndexedSubmission.objects.create(
            safety_file=context["file"],
            submission_id=uuid.uuid4(),
            delegation_id=uuid.uuid4(),
            mitigation_id="MIT-001",
            user_id=context["engineer"].pk,
            state=state,
        )

    assert to_decide(context["owner"]) == []
    assert returned(context["engineer"]) == []

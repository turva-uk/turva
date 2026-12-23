"""TH-006: every inbox row is to do or done, and only the safety file says a task is done (ADRs 0016 and 0018).

A task is to do until the file records it done: evidence to give until its
member sends it, and evidence to verify until a CSO decides it or its
member replaces it. Opening a task changes nothing. "Evidence verified"
only informs its member, so it is to do until they open their page.
"""

from __future__ import annotations

import uuid
from io import StringIO

import pytest
from django.core.management import call_command

from app.api.tests.test_organisations import team_context
from app.api.tests.test_safety_files import make_user
from app.safetyfiles.inbox import Actor, inbox_items, mark_seen
from app.safetyfiles.models import DelegationSeen, IndexedDelegation, SubmissionSeen
from app.safetyfiles.tests.test_member_evidence import give_back, submit, verify
from app.safetyfiles.tests.test_mitigation_members import context, give, take_back

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]


def rows(user: Actor) -> list[tuple[str, str, bool]]:
    return [(item.mitigation_id, item.ask, item.to_do) for item in inbox_items(user)]


def cso_rows(user: Actor) -> list[tuple[str, str, bool]]:
    return [
        (item.mitigation_id, item.ask, item.to_do)
        for item in inbox_items(user)
        if item.opens == "mitigation"
    ]


def test_a_new_delegation_is_to_do_until_its_member_sends_evidence(context):
    give(context)
    engineer = context["engineer"]
    before = rows(engineer)

    marked = mark_seen(context["file"], engineer, "MIT-001")
    after_opening = rows(engineer)
    submit(context)

    assert before == [("MIT-001", "give_evidence", True)]
    assert marked is True
    assert after_opening == before
    assert rows(engineer) == [("MIT-001", "waiting_for_cso", False)]


def test_returned_evidence_is_to_do_until_its_member_sends_again(context):
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)
    mark_seen(context["file"], context["engineer"], "MIT-001")
    after_opening = rows(context["engineer"])

    submit(context, statement="Fictional: with the test dates.")

    assert after_opening == [("MIT-001", "give_evidence_again", True)]
    assert rows(context["engineer"]) == [("MIT-001", "waiting_for_cso", False)]


def test_verified_evidence_is_to_do_until_its_member_opens_their_page(context):
    give(context)
    sent, _record, _head = submit(context)
    verify(context, sent.id)
    before = rows(context["engineer"])

    mark_seen(context["file"], context["engineer"], "MIT-001")

    assert before == [("MIT-001", "evidence_verified", True)]
    assert rows(context["engineer"]) == [("MIT-001", "evidence_verified", False)]


def test_opening_marks_decisions_only_and_twice_keeps_one_mark(context):
    give(context)
    sent, _record, _head = submit(context)
    verify(context, sent.id)

    mark_seen(context["file"], context["engineer"], "MIT-001")
    mark_seen(context["file"], context["engineer"], "MIT-001")

    assert SubmissionSeen.objects.filter(user=context["engineer"]).count() == 1
    assert not DelegationSeen.objects.exists()


def test_a_removed_delegation_leaves_the_list(context):
    give(context)
    give(context, mitigation_id="MIT-002")

    take_back(context)
    take_back(context, mitigation_id="MIT-002")

    assert rows(context["engineer"]) == []


def test_delegating_again_after_removing_access_asks_for_evidence_afresh(context):
    """Delegating again starts afresh: the old outcome is not the new delegation's."""
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)
    take_back(context)

    give(context)

    assert rows(context["engineer"]) == [("MIT-001", "give_evidence", True)]


@pytest.mark.parametrize("who", ["owner", "colleague", "admin", "outsider"])
def test_only_the_mitigations_member_marks_it_opened(context, who):
    context["outsider"] = make_user("outsider@example.org")
    give(context)
    sent, _record, _head = submit(context)
    verify(context, sent.id)

    marked = mark_seen(context["file"], context[who], "MIT-001")

    assert marked is False
    assert not SubmissionSeen.objects.exists()
    assert rows(context["engineer"]) == [("MIT-001", "evidence_verified", True)]


def test_a_member_whose_access_was_removed_marks_nothing(context):
    give(context)
    take_back(context)

    assert mark_seen(context["file"], context["engineer"], "MIT-001") is False
    assert not SubmissionSeen.objects.exists()


def test_rebuilding_the_index_keeps_the_opened_marks(context):
    give(context)
    sent, _record, _head = submit(context)
    verify(context, sent.id)
    mark_seen(context["file"], context["engineer"], "MIT-001")

    call_command("reindex_safety_files", owner=context["admin"].email, stdout=StringIO())

    assert rows(context["engineer"]) == [("MIT-001", "evidence_verified", False)]


def test_a_stale_index_row_lists_nothing(context):
    """The index narrows which files to open; only the file grants."""
    IndexedDelegation.objects.create(
        safety_file=context["file"],
        delegation_id=uuid.uuid4(),
        mitigation_id="MIT-001",
        user_id=context["engineer"].pk,
        active=True,
    )

    assert rows(context["engineer"]) == []
    assert rows(context["owner"]) == []


@pytest.mark.parametrize("who", ["owner", "colleague"])
def test_every_cso_on_the_team_is_asked_to_verify_waiting_evidence(context, who):
    give(context)
    sent, _record, _head = submit(context)

    [item] = [item for item in inbox_items(context[who]) if item.opens == "mitigation"]

    assert (item.ask, item.to_do) == ("verify_evidence", True)
    assert item.sent_from == sent.person.name
    assert item.at == sent.submitted_at


@pytest.mark.parametrize("who", ["unnamed", "admin", "engineer"])
def test_nobody_but_a_cso_on_the_team_gets_a_row_for_evidence(context, who):
    """A CSO of the organisation who is not on the file's team decides nothing."""
    give(context)
    submit(context)

    assert cso_rows(context[who]) == []


@pytest.mark.parametrize("who", ["owner", "colleague"])
def test_verified_evidence_stays_in_every_csos_list_as_done(context, who):
    give(context)
    sent, _record, _head = submit(context)

    decided, _record, _head = verify(context, sent.id)

    [item] = [item for item in inbox_items(context[who]) if item.opens == "mitigation"]
    assert (item.ask, item.to_do) == ("evidence_verified", False)
    assert item.at == decided.decision.at


def test_returned_evidence_stays_in_the_csos_list_as_done(context):
    give(context)
    sent, _record, _head = submit(context)

    give_back(context, sent.id)

    assert cso_rows(context["colleague"]) == [("MIT-001", "evidence_returned", False)]


def test_replaced_evidence_stays_in_the_csos_list_beside_its_replacement(context):
    give(context)
    first, _record, _head = submit(context)

    second, _record, _head = submit(context, statement="Fictional: a fuller statement.")

    found = {item.ask: item for item in inbox_items(context["owner"]) if item.opens == "mitigation"}
    assert set(found) == {"verify_evidence", "evidence_replaced"}
    assert found["evidence_replaced"].to_do is False
    assert found["evidence_replaced"].at == second.submitted_at
    assert found["verify_evidence"].to_do is True
    assert first.id != second.id


def test_the_list_is_newest_first(context):
    give(context)
    give(context, mitigation_id="MIT-002")
    sent, _record, _head = submit(context)

    times = [item.at for item in inbox_items(context["owner"])]

    assert times == sorted(times, reverse=True)
    assert cso_rows(context["owner"]) == [("MIT-001", "verify_evidence", True)]
    assert sent.submitted_at in times

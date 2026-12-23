"""TH-006: every inbox row is to do or done, only the safety file says a task is done, and no row leaves (ADRs 0016 and 0018).

A task is to do until the file records it done: evidence to give until its
member sends it, and evidence to verify until a CSO decides it or its
member replaces it. Opening a task changes nothing. "Evidence verified"
only informs its member, so it is to do until they open their page. Once
a person's access ends, each row they were shown stays, as "Access
removed", never to do.
"""

from __future__ import annotations

import uuid
from io import StringIO

import pytest
from django.core.management import call_command
from django.db import DatabaseError

from app.api.tests.test_organisations import team_context, team_values
from app.api.tests.test_safety_files import make_user
from app.organisations.models import Membership
from app.safetyfiles.inbox import Actor, inbox_items, mark_seen
from app.safetyfiles.models import (
    DelegationSeen,
    InboxRow,
    IndexedDelegation,
    SafetyFile,
    SubmissionSeen,
)
from app.safetyfiles.teams import save_file_team
from app.safetyfiles.tests.test_member_evidence import give_back, submit, verify
from app.safetyfiles.tests.test_mitigation_members import context, give, take_back
from safety_file.errors import SafetyFileError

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


def take_colleague_off_the_team(context) -> None:
    owner = context["members"][0]
    save_file_team(
        context["file"],
        context["owner"],
        **team_values(
            context,
            collaborator_ids=[],
            expected_appointments={str(owner.pk): str(owner.cso_appointment)},
        ),
    )


def test_a_removed_delegation_stays_as_access_removed_never_to_do(context):
    give(context)
    give(context, mitigation_id="MIT-002")
    shown = rows(context["engineer"])

    take_back(context)
    take_back(context, mitigation_id="MIT-002")

    assert sorted(shown) == [
        ("MIT-001", "give_evidence", True),
        ("MIT-002", "give_evidence", True),
    ]
    assert sorted(rows(context["engineer"])) == [
        ("MIT-001", "access_removed", False),
        ("MIT-002", "access_removed", False),
    ]


def test_a_row_without_access_keeps_its_title_and_sender_as_the_file_now_reads(context):
    _, delegations, _ = give(context)
    (given,) = delegations.delegations
    [live] = inbox_items(context["engineer"])

    take_back(context)

    [item] = inbox_items(context["engineer"])
    assert (item.ask, item.to_do, item.opens) == ("access_removed", False, "member")
    assert item.title == live.title
    assert item.sent_from == given.delegated_by.name
    assert item.at == given.delegated_at


def test_a_delegation_taken_back_unread_still_leaves_its_member_a_row(context):
    """The row is recorded when the delegation is saved, not only when first shown."""
    give(context)

    take_back(context)

    assert rows(context["engineer"]) == [("MIT-001", "access_removed", False)]


def test_a_submission_whose_cso_leaves_the_team_unread_still_leaves_them_a_row(context):
    give(context)
    submit(context)

    take_colleague_off_the_team(context)

    assert cso_rows(context["colleague"]) == [("MIT-001", "access_removed", False)]


def test_saving_records_rows_without_a_commit_of_their_own(context):
    file = context["file"]
    before = len(file.repository().history(limit=None))

    give(context)
    sent, _record, _head = submit(context)

    # One commit for the delegation and one for the evidence, nothing more.
    assert len(file.repository().history(limit=None)) == before + 2
    assert InboxRow.objects.filter(user=context["engineer"], kind="delegation").count() == 1
    assert set(
        InboxRow.objects.filter(
            kind="submission", mitigation_id="MIT-001", member_id=sent.person.user_id
        ).values_list("user_id", flat=True)
    ) == {context["owner"].pk, context["colleague"].pk}


def test_a_row_that_cannot_be_recorded_never_fails_the_save(context, monkeypatch):
    def broken(*_args, **_kwargs):
        raise DatabaseError("Fictional database failure.")

    monkeypatch.setattr(InboxRow.objects, "bulk_create", broken)

    _team, delegations, _head = give(context)

    assert [value.mitigation_id for value in delegations.active] == ["MIT-001"]


def test_giving_a_mitigation_again_brings_its_one_row_back(context):
    """Each step shows against the same row: giving it again starts afresh, on that row."""
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)
    rows(context["engineer"])
    take_back(context)

    _team, delegations, _head = give(context)

    assert rows(context["engineer"]) == [("MIT-001", "give_evidence", True)]
    assert inbox_items(context["engineer"])[0].at == delegations.active[0].delegated_at
    assert InboxRow.objects.filter(user=context["engineer"]).count() == 1


def test_taking_it_back_again_leaves_the_one_row_as_access_removed(context):
    give(context)
    take_back(context)
    give(context)

    take_back(context)

    assert rows(context["engineer"]) == [("MIT-001", "access_removed", False)]
    assert InboxRow.objects.filter(user=context["engineer"]).count() == 1


def test_a_cso_taken_off_the_team_keeps_their_rows_without_access(context):
    give(context)
    submit(context)
    shown = cso_rows(context["colleague"])

    take_colleague_off_the_team(context)

    assert shown == [("MIT-001", "verify_evidence", True)]
    assert cso_rows(context["colleague"]) == [("MIT-001", "access_removed", False)]
    assert cso_rows(context["owner"]) == [("MIT-001", "verify_evidence", True)]


def test_a_cso_named_on_the_team_again_sees_their_rows_live_again(context):
    give(context)
    submit(context)
    cso_rows(context["colleague"])
    take_colleague_off_the_team(context)

    save_file_team(context["file"], context["owner"], **team_values(context))

    assert cso_rows(context["colleague"]) == [("MIT-001", "verify_evidence", True)]


def test_a_row_without_access_whose_file_cannot_be_read_keeps_what_was_recorded(
    context, monkeypatch
):
    """Nothing can be read from the file, so the row names only the mitigation's ID."""
    give(context)
    inbox_items(context["engineer"])
    take_back(context)

    def unreadable(_self):
        raise SafetyFileError("Fictional unreadable file.")

    monkeypatch.setattr(SafetyFile, "repository", unreadable)

    [item] = inbox_items(context["engineer"])
    assert (item.ask, item.to_do, item.mitigation_id) == ("access_removed", False, "MIT-001")
    assert (item.title, item.sent_from) == ("", "")
    assert item.file_name == context["file"].name


def test_each_row_is_recorded_once(context):
    give(context)
    submit(context)

    for _ in range(3):
        inbox_items(context["owner"])
        inbox_items(context["engineer"])

    assert InboxRow.objects.filter(user=context["owner"]).count() == 1
    assert InboxRow.objects.filter(user=context["engineer"]).count() == 1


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


def test_evidence_sent_again_updates_the_csos_one_row(context):
    give(context)
    first, _record, _head = submit(context)

    second, _record, _head = submit(context, statement="Fictional: a fuller statement.")

    found = [item for item in inbox_items(context["owner"]) if item.opens == "mitigation"]
    assert [(item.ask, item.to_do) for item in found] == [("verify_evidence", True)]
    assert found[0].at == second.submitted_at
    assert first.id != second.id


def test_evidence_sent_again_after_a_return_is_the_same_row_to_do_again(context):
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)
    assert cso_rows(context["owner"]) == [("MIT-001", "evidence_returned", False)]

    again, _record, _head = submit(context, statement="Fictional: with the test dates.")

    assert cso_rows(context["owner"]) == [("MIT-001", "verify_evidence", True)]
    assert inbox_items(context["owner"])[0].at == again.submitted_at
    assert InboxRow.objects.filter(user=context["owner"], kind="submission").count() == 1


def test_two_members_holding_one_mitigation_are_two_rows_for_a_cso(context):
    second = make_user("second@supplier.example.com", first="Fictional", last="Tester")
    membership = Membership.objects.create(organisation=context["organisation"], user=second)
    give(context)
    give(context, membership=membership)
    submit(context)
    submit(context, actor=second)

    found = [item for item in inbox_items(context["owner"]) if item.opens == "mitigation"]

    assert [(item.mitigation_id, item.ask) for item in found] == [
        ("MIT-001", "verify_evidence"),
        ("MIT-001", "verify_evidence"),
    ]
    assert {item.sent_from for item in found} == {
        context["engineer"].get_full_name(),
        second.get_full_name(),
    }


def test_the_list_is_newest_first(context):
    give(context)
    give(context, mitigation_id="MIT-002")
    sent, _record, _head = submit(context)

    times = [item.at for item in inbox_items(context["owner"])]

    assert times == sorted(times, reverse=True)
    assert cso_rows(context["owner"]) == [("MIT-001", "verify_evidence", True)]
    assert sent.submitted_at in times

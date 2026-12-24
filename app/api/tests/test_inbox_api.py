"""TH-006: the envelope counts the rows to do, and the one inbox list keeps every row, through the API (ADRs 0016 and 0018)."""

from __future__ import annotations

import pytest
from django.test import Client
from django.urls import reverse

from app.api.tests.test_organisations import team_context
from app.api.tests.test_safety_files import make_user
from app.safetyfiles import teams
from app.safetyfiles.models import SafetyFile, SubmissionSeen
from app.safetyfiles.tests.test_member_evidence import give_back, submit, verify
from app.safetyfiles.tests.test_mitigation_members import context, give, take_back

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]


def seen_url(file: SafetyFile, mitigation_id: str = "MIT-001") -> str:
    return reverse(
        "v1:member-mitigation-seen", kwargs={"slug": file.slug, "mitigation_id": mitigation_id}
    )


def test_the_envelope_counts_a_delegation_until_its_member_sends_evidence(client, context):
    give(context)
    client.force_login(context["engineer"])
    before = client.get(reverse("v1:inbox"))

    opened = client.post(seen_url(context["file"]))
    after_opening = client.get(reverse("v1:inbox"))
    submit(context)

    assert before.status_code == 200
    assert before.json() == {
        "total": 1,
        "sources": [{"source": "evidence_to_give", "kind": "task", "count": 1}],
    }
    assert before["Cache-Control"] == "private, no-store"
    assert opened.status_code == 204
    assert after_opening.json() == before.json()
    assert client.get(reverse("v1:inbox")).json() == {"total": 0, "sources": []}


def test_the_envelope_counts_nothing_for_somebody_with_no_delegations(client, context):
    give(context)
    client.force_login(context["colleague"])

    assert client.get(reverse("v1:inbox")).json() == {"total": 0, "sources": []}


def test_the_envelope_needs_a_verified_account(context):
    assert Client().get(reverse("v1:inbox")).status_code in {401, 403}


def test_a_removed_delegation_leaves_the_envelope_at_once(client, context):
    give(context)
    take_back(context)
    client.force_login(context["engineer"])

    assert client.get(reverse("v1:inbox")).json() == {"total": 0, "sources": []}


@pytest.mark.parametrize("who", ["owner", "colleague", "admin", "outsider"])
def test_only_the_mitigations_member_may_mark_it_seen(client, context, who):
    context["outsider"] = make_user("outsider@example.org")
    give(context)
    client.force_login(context[who])

    response = client.post(seen_url(context["file"]))

    assert response.status_code == 404
    assert not SubmissionSeen.objects.exists()


def test_a_member_whose_access_was_removed_is_told_nothing(client, context):
    give(context)
    take_back(context)
    client.force_login(context["engineer"])

    assert client.post(seen_url(context["file"])).status_code == 404


def test_marking_seen_needs_the_csrf_token(context):
    give(context)
    sent, _record, _head = submit(context)
    verify(context, sent.id)
    client = Client(enforce_csrf_checks=True)
    client.force_login(context["engineer"])

    response = client.post(seen_url(context["file"]))

    assert response.status_code == 403
    assert not SubmissionSeen.objects.exists()


def test_reading_the_mitigation_marks_nothing(client, context):
    """Only the POST marks it: a read never changes anything."""
    give(context)
    sent, _record, _head = submit(context)
    verify(context, sent.id)
    client.force_login(context["engineer"])

    client.get(
        reverse(
            "v1:member-mitigation",
            kwargs={"slug": context["file"].slug, "mitigation_id": "MIT-001"},
        )
    )

    assert not SubmissionSeen.objects.exists()


def items(client, user) -> list[dict]:
    client.force_login(user)
    response = client.get(reverse("v1:inbox-items"))
    assert response.status_code == 200
    assert response["Cache-Control"] == "private, no-store"

    return response.json()["items"]


def rows(client, user) -> list[tuple[str, str, bool]]:
    return [(value["ask"], value["mitigation_id"], value["to_do"]) for value in items(client, user)]


def test_the_inbox_lists_the_newest_first_to_do_or_done(client, context, monkeypatch):
    monkeypatch.setattr(teams, "now", lambda: "2026-12-01T09:00:00+00:00")
    give(context)
    monkeypatch.setattr(teams, "now", lambda: "2026-12-02T09:00:00+00:00")
    give(context, mitigation_id="MIT-002")
    submit(context)

    assert rows(client, context["engineer"]) == [
        ("waiting_for_cso", "MIT-001", False),
        ("give_evidence", "MIT-002", True),
    ]


def test_the_envelope_counts_evidence_waiting_for_a_cso_on_the_team(client, context):
    give(context)
    sent, _record, _head = submit(context)
    client.force_login(context["owner"])

    counted = client.get(reverse("v1:inbox"))
    [item] = items(client, context["owner"])

    assert counted.json() == {
        "total": 1,
        "sources": [{"source": "evidence_to_decide", "kind": "task", "count": 1}],
    }
    assert item == {
        "ask": "verify_evidence",
        "opens": "mitigation",
        "slug": context["file"].slug,
        "file_name": context["file"].name,
        "mitigation_id": "MIT-001",
        "title": item["title"],
        "sent_from": sent.person.name,
        "at": sent.submitted_at,
        "to_do": True,
    }


def test_the_envelope_counts_one_row_for_a_mitigation_given_again_and_sent_again(client, context):
    give(context)
    take_back(context)
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)
    submit(context, statement="Fictional: with the test dates.")

    client.force_login(context["owner"])
    for_cso = client.get(reverse("v1:inbox")).json()
    client.force_login(context["engineer"])
    for_member = client.get(reverse("v1:inbox")).json()

    assert for_cso["total"] == 1
    assert rows(client, context["owner"]) == [("verify_evidence", "MIT-001", True)]
    assert for_member["total"] == 0
    assert rows(client, context["engineer"]) == [("waiting_for_cso", "MIT-001", False)]


def test_a_members_row_follows_their_evidence_and_names_no_reason(client, context):
    _, delegations, _ = give(context)
    (given,) = delegations.delegations
    sent, _record, _head = submit(context)

    waiting = items(client, context["engineer"])
    returned, _record, _head = give_back(context, sent.id, actor=context["colleague"])
    given_back = items(client, context["engineer"])
    again, _record, _head = submit(context)
    verified, _record, _head = verify(context, again.id)
    done = items(client, context["engineer"])

    assert [(value["ask"], value["sent_from"], value["at"]) for value in waiting] == [
        ("waiting_for_cso", given.delegated_by.name, sent.submitted_at)
    ]
    assert [(value["ask"], value["sent_from"], value["at"]) for value in given_back] == [
        ("give_evidence_again", returned.decision.by.name, returned.decision.at)
    ]
    assert "reason" not in given_back[0]
    assert returned.decision.reason not in str(given_back)
    assert [(value["ask"], value["sent_from"]) for value in done] == [
        ("evidence_verified", verified.decision.by.name)
    ]


def test_the_envelope_counts_returned_evidence_for_its_member(client, context):
    give(context)
    sent, _record, _head = submit(context)
    give_back(context, sent.id)
    client.force_login(context["engineer"])
    client.post(seen_url(context["file"]))

    counted = client.get(reverse("v1:inbox"))

    assert counted.json() == {
        "total": 1,
        "sources": [{"source": "evidence_returned", "kind": "task", "count": 1}],
    }
    # Opened, but still to do until they send again.
    assert rows(client, context["engineer"]) == [("give_evidence_again", "MIT-001", True)]


def test_a_decision_is_to_do_until_its_member_opens_their_page(client, context):
    give(context)
    sent, _record, _head = submit(context)
    client.force_login(context["engineer"])
    verify(context, sent.id)

    before = rows(client, context["engineer"])
    client.post(seen_url(context["file"]))
    after = rows(client, context["engineer"])

    assert before == [("evidence_verified", "MIT-001", True)]
    assert after == [("evidence_verified", "MIT-001", False)]


def test_a_decided_submission_stays_in_every_csos_list_with_its_outcome(client, context):
    give(context)
    sent, _record, _head = submit(context)

    give_back(context, sent.id)

    for who in ("owner", "colleague"):
        [item] = items(client, context[who])
        assert (item["ask"], item["opens"], item["to_do"]) == (
            "evidence_returned",
            "mitigation",
            False,
        )
    assert client.get(reverse("v1:inbox")).json() == {"total": 0, "sources": []}


def test_the_csos_route_to_mark_evidence_opened_is_gone(client, context):
    """Opening a task means nothing, so nothing can mark one opened."""
    give(context)
    submit(context)
    client.force_login(context["owner"])
    evidence = reverse(
        "v1:mitigation-evidence",
        kwargs={"slug": context["file"].slug, "mitigation_id": "MIT-001"},
    )

    response = client.post(f"{evidence}seen/")

    assert response.status_code == 404
    assert not SubmissionSeen.objects.exists()
    assert rows(client, context["owner"]) == [("verify_evidence", "MIT-001", True)]


def test_a_row_without_access_stays_uncounted_and_sends_only_its_row(client, context):
    give(context)
    [shown] = items(client, context["engineer"])

    take_back(context)

    [kept] = items(client, context["engineer"])
    assert kept == {**shown, "ask": "access_removed", "to_do": False}
    assert client.get(reverse("v1:inbox")).json() == {"total": 0, "sources": []}


def test_the_inbox_list_needs_a_verified_account(context):
    assert Client().get(reverse("v1:inbox-items")).status_code in {401, 403}

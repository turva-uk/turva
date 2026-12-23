"""TH-006: the envelope's count, marking a delegation seen and the evidence lists, through the API (ADRs 0016 and 0018)."""

from __future__ import annotations

import pytest
from django.test import Client
from django.urls import reverse

from app.api.tests.test_organisations import team_context
from app.api.tests.test_safety_files import make_user
from app.safetyfiles.models import DelegationSeen, SafetyFile
from app.safetyfiles.tests.test_member_evidence import give_back, submit
from app.safetyfiles.tests.test_mitigation_members import context, give, take_back

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]


def seen_url(file: SafetyFile, mitigation_id: str = "MIT-001") -> str:
    return reverse(
        "v1:member-mitigation-seen", kwargs={"slug": file.slug, "mitigation_id": mitigation_id}
    )


def test_the_envelope_counts_a_delegation_until_its_member_opens_it(client, context):
    give(context)
    client.force_login(context["engineer"])
    before = client.get(reverse("v1:inbox"))

    opened = client.post(seen_url(context["file"]))
    after = client.get(reverse("v1:inbox"))

    assert before.status_code == 200
    assert before.json() == {
        "total": 1,
        "sources": [{"source": "delegation_notice", "kind": "notice", "count": 1}],
    }
    assert before["Cache-Control"] == "private, no-store"
    assert opened.status_code == 204
    assert after.json() == {"total": 0, "sources": []}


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
    assert not DelegationSeen.objects.exists()


def test_a_member_whose_access_was_removed_is_told_nothing(client, context):
    give(context)
    take_back(context)
    client.force_login(context["engineer"])

    assert client.post(seen_url(context["file"])).status_code == 404


def test_marking_seen_needs_the_csrf_token(context):
    give(context)
    client = Client(enforce_csrf_checks=True)
    client.force_login(context["engineer"])

    response = client.post(seen_url(context["file"]))

    assert response.status_code == 403
    assert not DelegationSeen.objects.exists()


def test_reading_the_mitigation_marks_nothing(client, context):
    """Only the POST marks it: a read never changes anything."""
    give(context)
    client.force_login(context["engineer"])

    client.get(
        reverse(
            "v1:member-mitigation",
            kwargs={"slug": context["file"].slug, "mitigation_id": "MIT-001"},
        )
    )

    assert not DelegationSeen.objects.exists()


def test_the_inbox_lists_new_delegations_first(client, context):
    give(context)
    give(context, mitigation_id="MIT-002")
    client.force_login(context["engineer"])
    client.post(seen_url(context["file"]))

    mitigations = client.get(reverse("v1:mitigations-given-to-me")).json()["mitigations"]

    assert [(value["mitigation_id"], value["new"]) for value in mitigations] == [
        ("MIT-002", True),
        ("MIT-001", False),
    ]


def evidence_url() -> str:
    return reverse("v1:inbox-evidence")


def test_the_envelope_counts_evidence_waiting_for_a_cso_on_the_team(client, context):
    give(context)
    sent, _record, _head = submit(context)
    client.force_login(context["owner"])

    counted = client.get(reverse("v1:inbox"))
    listed = client.get(evidence_url())

    assert counted.json() == {
        "total": 1,
        "sources": [{"source": "evidence_to_decide", "kind": "task", "count": 1}],
    }
    assert listed.status_code == 200
    assert listed["Cache-Control"] == "private, no-store"
    assert listed.json()["returned"] == []
    [item] = listed.json()["to_decide"]
    assert item == {
        "slug": context["file"].slug,
        "file_name": context["file"].name,
        "mitigation_id": "MIT-001",
        "title": item["title"],
        "sent_by": sent.person.name,
        "sent_at": sent.submitted_at,
    }


def test_the_envelope_counts_returned_evidence_for_its_member(client, context):
    give(context)
    sent, _record, _head = submit(context)
    decided, _record, _head = give_back(context, sent.id)
    client.force_login(context["engineer"])
    client.post(seen_url(context["file"]))

    counted = client.get(reverse("v1:inbox"))
    listed = client.get(evidence_url())

    assert counted.json() == {
        "total": 1,
        "sources": [{"source": "evidence_returned", "kind": "task", "count": 1}],
    }
    assert listed.json()["to_decide"] == []
    [item] = listed.json()["returned"]
    assert item["mitigation_id"] == "MIT-001"
    assert item["returned_at"] == decided.decision.at
    assert item["reason"] == decided.decision.reason


def test_the_inbox_evidence_needs_a_verified_account(context):
    assert Client().get(evidence_url()).status_code in {401, 403}

"""TH-006: the envelope's count, and marking a delegation seen, through the API (ADR 0016)."""

from __future__ import annotations

import pytest
from django.test import Client
from django.urls import reverse

from app.api.tests.test_organisations import team_context
from app.api.tests.test_safety_files import make_user
from app.safetyfiles.models import DelegationSeen, SafetyFile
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

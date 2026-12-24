"""TH-006: each mitigation member route makes its own decision (ADR 0015)."""

from __future__ import annotations

import pytest
from django.test import Client
from django.urls import reverse

from app.api.tests.test_hazard_writes import VALUES as HAZARD
from app.api.tests.test_mitigation_writes import VALUES as MITIGATION
from app.api.tests.test_organisations import team_context, team_values
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.organisations.models import Membership
from app.safetyfiles.services import save_hazard, save_mitigation
from app.safetyfiles.teams import give_mitigation, save_file_team
from app.safetyfiles.tests.test_mitigation_members import REASON, context, give, take_back

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]


def give_url(context, mitigation_id="MIT-001"):
    return reverse(
        "v1:mitigation-members",
        kwargs={"slug": context["file"].slug, "mitigation_id": mitigation_id},
    )


def take_back_url(context, membership, mitigation_id="MIT-001"):
    return reverse(
        "v1:mitigation-member-take-back",
        kwargs={
            "slug": context["file"].slug,
            "mitigation_id": mitigation_id,
            "membership_id": membership.pk,
        },
    )


def member_url(file, mitigation_id="MIT-001"):
    return reverse(
        "v1:member-mitigation", kwargs={"slug": file.slug, "mitigation_id": mitigation_id}
    )


def detail_url(context, mitigation_id="MIT-001"):
    return reverse(
        "v1:mitigation-detail",
        kwargs={"slug": context["file"].slug, "mitigation_id": mitigation_id},
    )


def post_give(client, context, user, membership=None, mitigation_id="MIT-001"):
    client.force_login(user)

    return client.post(
        give_url(context, mitigation_id),
        {
            "membership_id": str((membership or context["engineer_membership"]).pk),
            "reason": REASON,
            "expected_head": context["file"].repository().head_sha,
        },
        content_type="application/json",
    )


def post_take_back(client, context, user, membership=None):
    client.force_login(user)

    return client.post(
        take_back_url(context, membership or context["engineer_membership"]),
        {"reason": REASON, "expected_head": context["file"].repository().head_sha},
        content_type="application/json",
    )


def test_a_cso_on_the_team_gives_a_mitigation_through_the_api(client, context):
    response = post_give(client, context, context["owner"])

    assert response.status_code == 200, response.content
    (given,) = response.json()["delegations"]
    assert set(response.json()) == {"delegations", "head_sha"}
    assert {key: value for key, value in given.items() if key != "id"} == {
        "membership_id": str(context["engineer_membership"].pk),
        "name": context["engineer"].get_full_name() or context["engineer"].email,
        "email": context["engineer"].email,
        "ask": REASON,
        "access": "active",
    }
    assert response["Cache-Control"] == "private, no-store"


@pytest.mark.parametrize(
    ("who", "status"),
    [("admin", 403), ("engineer", 404), ("outsider", 404)],
)
def test_only_a_cso_on_the_team_may_give_a_mitigation(client, context, who, status):
    context["outsider"] = make_user("outsider@example.org")
    head = context["file"].repository().head_sha

    response = post_give(client, context, context[who])

    assert response.status_code == status
    assert context["file"].repository().head_sha == head


def test_giving_refuses_a_stale_version_and_an_unknown_member(client, context):
    client.force_login(context["owner"])

    stale = client.post(
        give_url(context),
        {
            "membership_id": str(context["engineer_membership"].pk),
            "reason": REASON,
            "expected_head": "a" * 40,
        },
        content_type="application/json",
    )
    unknown = post_give(
        client, context, context["owner"], membership=Membership(pk=context["file"].pk)
    )

    assert stale.status_code == 409
    assert unknown.status_code == 400
    assert context["file"].repository().team().members == ()


def test_an_administrator_takes_a_mitigation_back_and_learns_nothing_of_it(client, context):
    give(context)

    response = post_take_back(client, context, context["admin"])

    assert response.status_code == 200, response.content
    assert set(response.json()) == {"head_sha"}
    assert context["file"].repository().delegations().active == ()


@pytest.mark.parametrize(("who", "status"), [("engineer", 404), ("outsider", 404)])
def test_a_member_or_outsider_cannot_take_a_mitigation_back(client, context, who, status):
    context["outsider"] = make_user("outsider@example.org")
    give(context)

    response = post_take_back(client, context, context[who])

    assert response.status_code == status
    assert len(context["file"].repository().delegations().active) == 1


def test_a_member_reads_only_the_mitigation_they_were_given(client, context):
    give(context)
    client.force_login(context["engineer"])

    response = client.get(member_url(context["file"]))

    assert response.status_code == 200, response.content
    body = response.json()
    # The submissions on it are its members' evidence (ADR 0018), nothing else of the file.
    assert set(body) == {"safety_file", "mitigation", "ask", "submissions", "head_sha"}
    assert body["safety_file"] == {"name": context["file"].name, "slug": context["file"].slug}
    assert body["mitigation"]["id"] == "MIT-001"
    assert body["ask"] == REASON
    assert response["Cache-Control"] == "private, no-store"
    assert client.get(member_url(context["file"], "MIT-002")).status_code == 404
    assert client.get(detail_url(context)).status_code == 404


def test_a_member_read_is_refused_after_taking_back(client, context):
    give(context)
    client.force_login(context["engineer"])
    assert client.get(member_url(context["file"])).status_code == 200

    post_take_back(client, context, context["owner"])
    client.force_login(context["engineer"])

    assert client.get(member_url(context["file"])).status_code == 404


def give_with_ask(context, ask, membership=None):
    file = context["file"]

    return give_mitigation(
        file,
        context["owner"],
        membership_id=str((membership or context["engineer_membership"]).pk),
        mitigation_id="MIT-001",
        ask=ask,
        expected_head=file.repository().head_sha,
    )


def test_a_member_delegated_again_reads_only_the_new_ask(client, context):
    """Nothing from a removed delegation is read out once access is given again."""
    give_with_ask(context, "Fictional: check last week's readings.")
    take_back(context)
    give_with_ask(context, "Fictional: check this week's readings.")
    client.force_login(context["engineer"])

    response = client.get(member_url(context["file"]))

    assert response.status_code == 200, response.content
    assert response.json()["ask"] == "Fictional: check this week's readings."


def test_two_members_of_one_mitigation_each_read_only_their_own_ask(client, context):
    second = make_user("second-engineer@supplier.example.com")
    membership = Membership.objects.create(organisation=context["organisation"], user=second)
    give_with_ask(context, "Fictional: check the alert wording.")
    give_with_ask(context, "Fictional: check the alert timing.", membership=membership)

    client.force_login(context["engineer"])
    first = client.get(member_url(context["file"])).json()
    client.force_login(second)
    other = client.get(member_url(context["file"])).json()

    assert first["ask"] == "Fictional: check the alert wording."
    assert other["ask"] == "Fictional: check the alert timing."


def test_a_member_read_is_refused_across_files(client, context):
    owner = context["owner"]
    other = a_safety_file(owner)
    # A file with no team may name only its owner (#330).
    named = {"owner": owner.email}
    save_hazard(other, owner, {**HAZARD, **named}, expected_head=other.repository().head_sha)
    save_mitigation(
        other, owner, {**MITIGATION, **named}, expected_head=other.repository().head_sha
    )
    save_file_team(other, owner, **team_values(context, expected_head=other.repository().head_sha))
    give(context)
    client.force_login(context["engineer"])

    assert client.get(member_url(other)).status_code == 404


def test_the_inbox_lists_only_the_mitigations_given_to_me(client, context):
    _, delegations, _ = give(context)
    (given,) = delegations.delegations
    url = reverse("v1:inbox-items")

    client.force_login(context["engineer"])
    mine = client.get(url).json()["items"]
    client.force_login(context["colleague"])
    a_cso = client.get(url).json()["items"]

    assert mine == [
        {
            "ask": "give_evidence",
            "opens": "member",
            "slug": context["file"].slug,
            "file_name": context["file"].name,
            "mitigation_id": "MIT-001",
            "title": MITIGATION["title"],
            "sent_from": given.delegated_by.name,
            "at": given.delegated_at,
            "to_do": True,
        }
    ]
    assert a_cso == []


def test_the_inbox_needs_a_verified_account(context):
    assert Client().get(reverse("v1:inbox-items")).status_code in {401, 403}


def test_the_mitigation_page_offers_members_only_to_a_cso_who_can_give(client, context):
    give(context)
    client.force_login(context["owner"])

    body = client.get(detail_url(context)).json()

    assert body["can_give"] is True
    assert [value["membership_id"] for value in body["delegations"]] == [
        str(context["engineer_membership"].pk)
    ]
    offered = {choice["membership_id"] for choice in body["member_choices"]}
    csos = {str(member.pk) for member in context["members"][:2]}
    assert str(context["engineer_membership"].pk) not in offered
    assert str(context["members"][2].pk) in offered
    assert not offered & csos


def test_the_mitigation_page_marks_a_member_who_has_left(client, context):
    give(context)
    membership = context["engineer_membership"]
    membership.active = False
    membership.save(update_fields=["active"])
    client.force_login(context["owner"])

    body = client.get(detail_url(context)).json()

    assert [value["access"] for value in body["delegations"]] == ["left"]


def test_the_mitigation_page_lists_every_delegation_newest_first(client, context):
    """ADR 0016: who has or had access, with each delegation ask, for governance."""
    second = context["members"][2]
    post_give(client, context, context["owner"])
    post_take_back(client, context, context["owner"])
    post_give(client, context, context["owner"], membership=second)
    client.force_login(context["owner"])

    body = client.get(detail_url(context)).json()

    assert [
        (value["membership_id"], value["ask"], value["access"]) for value in body["delegations"]
    ] == [
        (str(second.pk), REASON, "active"),
        (str(context["engineer_membership"].pk), REASON, "removed"),
    ]
    offered = {choice["membership_id"] for choice in body["member_choices"]}
    assert str(context["engineer_membership"].pk) in offered


def test_the_mitigation_page_shows_only_each_persons_latest_delegation(client, context):
    """Removed, then delegated again: one row, the newest. The file keeps both."""
    post_give(client, context, context["owner"])
    post_take_back(client, context, context["owner"])
    post_give(client, context, context["owner"])
    client.force_login(context["owner"])

    body = client.get(detail_url(context)).json()

    recorded = context["file"].repository().delegations().delegations
    assert [value.active for value in recorded] == [False, True]
    assert [(value["id"], value["access"]) for value in body["delegations"]] == [
        (str(recorded[1].id), "active")
    ]


def test_the_team_page_lists_members_and_who_may_take_one_back(client, context):
    give(context)
    url = reverse("v1:safety-file-team", kwargs={"slug": context["file"].slug})

    client.force_login(context["admin"])
    as_admin = client.get(url).json()
    membership = context["engineer_membership"]
    membership.active = False
    membership.save(update_fields=["active"])
    client.force_login(context["owner"])
    as_owner = client.get(url).json()

    assert as_admin["can_take_back"] is True
    assert as_admin["members"] == [
        {
            "membership_id": str(membership.pk),
            "name": context["engineer"].get_full_name() or context["engineer"].email,
            "email": context["engineer"].email,
            "mitigations": ["MIT-001"],
            "current": True,
        }
    ]
    assert as_owner["members"][0]["current"] is False

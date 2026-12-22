"""TH-006: each member evidence route makes its own decision (ADR 0018)."""

from __future__ import annotations

import pytest
from django.urls import reverse

from app.api.tests.test_mitigation_member_api import detail_url, member_url
from app.api.tests.test_mitigation_writes import VALUES as MITIGATION
from app.api.tests.test_organisations import team_context, team_values
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.organisations.models import Membership
from app.safetyfiles.services import save_hazard, save_mitigation
from app.safetyfiles.teams import save_file_team
from app.safetyfiles.tests.test_member_evidence import REFERENCES, STATEMENT, submit
from app.safetyfiles.tests.test_mitigation_members import HAZARD, context, give, take_back

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]


def evidence_url(file, mitigation_id="MIT-001"):
    return reverse(
        "v1:mitigation-evidence", kwargs={"slug": file.slug, "mitigation_id": mitigation_id}
    )


def decision_url(file, submission_id, outcome="verify", mitigation_id="MIT-001"):
    return reverse(
        f"v1:mitigation-evidence-{outcome}",
        kwargs={"slug": file.slug, "mitigation_id": mitigation_id, "submission_id": submission_id},
    )


def post_evidence(client, context, user, file=None, head=None, mitigation_id="MIT-001", **body):
    file = file or context["file"]
    client.force_login(user)

    return client.post(
        evidence_url(file, mitigation_id),
        {
            "statement": STATEMENT,
            "references": list(REFERENCES),
            "expected_head": head or file.repository().head_sha,
            **body,
        },
        content_type="application/json",
    )


def post_decision(client, context, user, submission_id, outcome="verify", head=None):
    file = context["file"]
    client.force_login(user)
    body = {"expected_head": head or file.repository().head_sha}
    if outcome == "return":
        body["reason"] = "Fictional: name the test dates."

    return client.post(
        decision_url(file, submission_id, outcome), body, content_type="application/json"
    )


def test_a_member_submits_evidence_and_sees_it_on_their_read(client, context):
    give(context)

    response = post_evidence(client, context, context["engineer"])

    assert response.status_code == 201, response.content
    (shown,) = response.json()["submissions"]
    assert shown["standing"] == "waiting"
    assert shown["references"] == REFERENCES
    assert shown["can_decide"] is False
    read = client.get(member_url(context["file"])).json()
    assert [value["id"] for value in read["submissions"]] == [response.json()["id"]]
    assert read["submissions"][0]["email"] == context["engineer"].email


@pytest.mark.parametrize("who", ["admin", "owner", "unnamed", "stranger"])
def test_only_a_member_with_a_delegation_can_submit_and_others_are_told_nothing(
    client, context, who
):
    give(context)
    context["stranger"] = make_user("stranger@elsewhere.example.com")
    before = context["file"].repository().head_sha

    response = post_evidence(client, context, context[who])

    assert response.status_code == 404
    assert context["file"].repository().head_sha == before


def test_a_member_whose_access_was_removed_is_refused(client, context):
    give(context)
    take_back(context)

    assert post_evidence(client, context, context["engineer"]).status_code == 404


def test_a_refusal_comes_before_the_body_is_read(client, context):
    """A malformed body from someone without a delegation is still 404, never 400."""
    give(context)
    client.force_login(context["unnamed"])

    response = client.post(
        evidence_url(context["file"]), {"statement": 7}, content_type="application/json"
    )

    assert response.status_code == 404


def test_a_member_cannot_submit_for_another_mitigation_or_another_file(client, context):
    owner = context["owner"]
    other = a_safety_file(owner)
    named = {"owner": owner.email}
    save_hazard(other, owner, {**HAZARD, **named}, expected_head=other.repository().head_sha)
    save_mitigation(
        other, owner, {**MITIGATION, **named}, expected_head=other.repository().head_sha
    )
    save_file_team(other, owner, **team_values(context, expected_head=other.repository().head_sha))
    give(context)

    assert (
        post_evidence(client, context, context["engineer"], mitigation_id="MIT-002").status_code
        == 404
    )
    assert post_evidence(client, context, context["engineer"], file=other).status_code == 404


def test_a_stale_version_answers_409_and_writes_nothing(client, context):
    give(context)
    opened = context["file"].repository().head_sha
    submit(context)
    before = context["file"].repository().head_sha

    response = post_evidence(client, context, context["engineer"], head=opened)

    assert response.status_code == 409
    assert context["file"].repository().head_sha == before


def test_a_blank_statement_or_reference_is_refused_with_a_reason(client, context):
    give(context)

    blank = post_evidence(client, context, context["engineer"], statement="   ")
    reference = post_evidence(client, context, context["engineer"], references=[" "])

    assert blank.status_code == 400
    assert "evidence statement" in blank.json()["non_field_errors"][0]
    assert reference.status_code == 400
    assert context["file"].repository().evidence().submissions == ()


def test_a_cso_on_the_team_sees_submissions_and_verifies_one(client, context):
    give(context)
    sent, _, _ = submit(context)
    client.force_login(context["owner"])

    shown = client.get(detail_url(context)).json()["submissions"]
    assert [(value["id"], value["can_decide"]) for value in shown] == [(sent.id, True)]
    assert shown[0]["sender_has_access"] is True

    response = post_decision(client, context, context["owner"], sent.id)

    assert response.status_code == 200, response.content
    assert response.json()["submissions"][0]["standing"] == "verified"
    assert response.json()["submissions"][0]["can_decide"] is False
    assert client.get(detail_url(context)).json()["mitigation"]["status"] == "verified"


def test_a_cso_returns_a_submission_and_the_member_sees_the_reason(client, context):
    give(context)
    sent, _, _ = submit(context)

    response = post_decision(client, context, context["owner"], sent.id, outcome="return")

    assert response.status_code == 200, response.content
    client.force_login(context["engineer"])
    (shown,) = client.get(member_url(context["file"])).json()["submissions"]
    assert shown["standing"] == "returned"
    assert shown["reason"] == "Fictional: name the test dates."
    assert shown["decided_by"]


@pytest.mark.parametrize("who", ["engineer", "admin", "stranger"])
def test_only_a_cso_on_the_team_can_decide(client, context, who):
    give(context)
    sent, _, _ = submit(context)
    context["stranger"] = make_user("stranger@elsewhere.example.com")
    before = context["file"].repository().head_sha

    for outcome in ("verify", "return"):
        response = post_decision(client, context, context[who], sent.id, outcome=outcome)
        assert response.status_code == 404, (outcome, response.content)

    assert context["file"].repository().head_sha == before


def test_a_cso_taken_off_the_team_is_told_nothing(client, context):
    """Once off the team they cannot read the file, so the route answers as for any stranger."""
    give(context)
    sent, _, _ = submit(context)
    save_file_team(
        context["file"],
        context["owner"],
        **team_values(
            context,
            collaborator_ids=[],
            expected_appointments={
                str(context["members"][0].pk): str(context["members"][0].cso_appointment)
            },
        ),
    )

    response = post_decision(client, context, context["colleague"], sent.id)

    assert response.status_code == 404


def test_a_stale_decision_answers_409(client, context):
    give(context)
    sent, _, _ = submit(context)
    opened = context["file"].repository().head_sha
    give(
        context,
        membership=Membership.objects.create(
            organisation=context["organisation"], user=make_user("manager@riverbank.example.nhs.uk")
        ),
    )

    response = post_decision(client, context, context["owner"], sent.id, head=opened)

    assert response.status_code == 409
    assert context["file"].repository().evidence().waiting == (sent,)


def test_a_decision_on_a_submission_already_decided_is_refused_with_a_reason(client, context):
    give(context)
    sent, _, _ = submit(context)
    post_decision(client, context, context["owner"], sent.id, outcome="return")

    response = post_decision(client, context, context["owner"], sent.id)

    assert response.status_code == 400
    assert "already decided" in response.json()["non_field_errors"][0]


def test_members_sharing_a_mitigation_see_each_others_submissions(client, context):
    manager = make_user("manager@riverbank.example.nhs.uk")
    membership = Membership.objects.create(organisation=context["organisation"], user=manager)
    give(context)
    give(context, membership=membership)
    submit(context)
    submit(context, actor=manager, statement="Fictional: the manager checked the report.")

    client.force_login(context["engineer"])
    shown = client.get(member_url(context["file"])).json()["submissions"]

    assert [value["email"] for value in shown] == [manager.email, context["engineer"].email]


def test_a_member_of_another_mitigation_sees_none_of_its_submissions(client, context):
    manager = make_user("manager@riverbank.example.nhs.uk")
    membership = Membership.objects.create(organisation=context["organisation"], user=manager)
    give(context)
    give(context, membership=membership, mitigation_id="MIT-002")
    submit(context)

    client.force_login(manager)
    assert client.get(member_url(context["file"])).status_code == 404
    assert client.get(member_url(context["file"], "MIT-002")).json()["submissions"] == []


def test_a_waiting_submission_from_someone_who_lost_access_says_so_and_stays_decidable(
    client, context
):
    give(context)
    sent, _, _ = submit(context)
    take_back(context)
    client.force_login(context["owner"])

    (shown,) = client.get(detail_url(context)).json()["submissions"]

    assert shown["sender_has_access"] is False
    assert shown["can_decide"] is True

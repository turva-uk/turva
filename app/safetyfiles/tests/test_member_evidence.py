"""TH-006, TH-008: a member submits evidence only for their own delegation, and a CSO decides it (ADR 0018)."""

from __future__ import annotations

from pathlib import Path

import pytest
from django.core.exceptions import PermissionDenied
from django.http import Http404

from app.api.tests.test_mitigation_writes import VALUES as MITIGATION
from app.api.tests.test_organisations import accept, appoint, invite, team_context, team_values
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.organisations.models import Membership
from app.safetyfiles.evidence import (
    evidence_text,
    return_evidence,
    submit_evidence,
    verify_evidence,
)
from app.safetyfiles.services import save_hazard, save_mitigation
from app.safetyfiles.teams import save_file_team
from app.safetyfiles.tests.test_mitigation_members import HAZARD, context, give, take_back
from safety_file.errors import StaleVersionError, ValidationError

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]

STATEMENT = "Fictional: the daily report reached the practice manager on three days."
REFERENCES = ["Fictional test log TL-42", "https://example.com/fictional/runs/42"]


def submit(context, actor=None, mitigation_id="MIT-001", statement=STATEMENT, file=None):
    file = file or context["file"]

    return submit_evidence(
        file,
        actor or context["engineer"],
        mitigation_id=mitigation_id,
        statement=statement,
        references=list(REFERENCES),
        expected_head=file.repository().head_sha,
    )


def verify(context, submission_id, actor=None):
    file = context["file"]

    return verify_evidence(
        file,
        actor or context["owner"],
        mitigation_id="MIT-001",
        submission_id=submission_id,
        expected_head=file.repository().head_sha,
    )


def give_back(context, submission_id, actor=None, reason="Fictional: name the test dates."):
    file = context["file"]

    return return_evidence(
        file,
        actor or context["owner"],
        mitigation_id="MIT-001",
        submission_id=submission_id,
        reason=reason,
        expected_head=file.repository().head_sha,
    )


def hazards_on_disk(context) -> dict[str, bytes]:
    root = Path(context["file"].repository().root)

    return {
        path.name: path.read_bytes()
        for path in sorted((root / "docs" / "hazards").glob("HAZ-*.md"))
    }


def test_a_member_submits_evidence_as_one_commit_of_their_own(context):
    give(context)
    file, engineer = context["file"], context["engineer"]
    mitigation_before = file.repository().mitigation("MIT-001")
    opened = file.repository().head_sha

    sent, record, head = submit(context)

    commit = file.repository().history(limit=1)[0]
    assert commit.sha == head
    assert commit.author_email == engineer.email
    assert commit.subject == "feat(evidence): submit evidence for MIT-001"
    assert record.submissions == (sent,)
    assert sent.waiting
    assert sent.based_on == opened
    assert sent.person.user_id == str(engineer.pk)
    assert sent.references == tuple(REFERENCES)
    assert file.repository().mitigation("MIT-001") == mitigation_before


def _left(context):
    appoint(
        context["organisation"],
        context["admin"],
        context["engineer_membership"],
        active=False,
        is_cso=False,
    )


@pytest.mark.parametrize(
    "case",
    ["no delegation", "access removed", "left", "another mitigation", "administrator", "cso"],
)
def test_only_a_member_with_a_live_delegation_can_submit_and_nothing_is_written(context, case):
    """The control that matters most for TH-006: the member's one write reaches only their mitigation."""
    actor, mitigation_id = context["engineer"], "MIT-001"
    if case != "no delegation":
        give(context)
    if case == "access removed":
        take_back(context)
    if case == "left":
        _left(context)
    if case == "another mitigation":
        mitigation_id = "MIT-002"
    if case == "administrator":
        actor = context["admin"]
    if case == "cso":
        actor = context["unnamed"]
    before = context["file"].repository().head_sha

    with pytest.raises(Http404):
        submit(context, actor=actor, mitigation_id=mitigation_id)

    assert context["file"].repository().head_sha == before
    assert context["file"].repository().evidence().submissions == ()


def test_a_member_who_left_and_rejoined_cannot_submit_under_the_old_delegation(client, context):
    give(context)
    _left(context)
    invitation, token = invite(client, context, context["engineer"].email)
    client.force_login(context["engineer"])
    assert accept(client, invitation, token).status_code == 200

    with pytest.raises(Http404):
        submit(context)


def test_a_member_cannot_submit_for_the_same_mitigation_on_another_file(context):
    owner = context["owner"]
    other = a_safety_file(owner)
    named = {"owner": owner.email}
    save_hazard(other, owner, {**HAZARD, **named}, expected_head=other.repository().head_sha)
    save_mitigation(
        other, owner, {**MITIGATION, **named}, expected_head=other.repository().head_sha
    )
    save_file_team(other, owner, **team_values(context, expected_head=other.repository().head_sha))
    give(context)

    with pytest.raises(Http404):
        submit(context, file=other)

    assert other.repository().evidence().submissions == ()


def test_a_newer_submission_replaces_the_waiting_one_and_only_the_latest_can_be_decided(context):
    give(context)
    first, _, _ = submit(context)

    second, record, _ = submit(context, statement="Fictional: corrected dates.")

    assert [value.id for value in record.submissions] == [first.id, second.id]
    assert record.submissions[0].replaced_by == second.id
    assert record.waiting == (second,)
    with pytest.raises(ValidationError, match="already decided or replaced"):
        verify(context, first.id)


def test_a_stale_version_is_refused_and_nothing_is_written(context):
    give(context)
    file = context["file"]
    opened = file.repository().head_sha
    sent, _, _ = submit(context)

    with pytest.raises(StaleVersionError):
        submit_evidence(
            file,
            context["engineer"],
            mitigation_id="MIT-001",
            statement=STATEMENT,
            references=[],
            expected_head=opened,
        )
    with pytest.raises(StaleVersionError):
        verify_evidence(
            file,
            context["owner"],
            mitigation_id="MIT-001",
            submission_id=sent.id,
            expected_head=opened,
        )

    assert file.repository().evidence().submissions == (sent,)


def test_verifying_sets_the_mitigation_and_never_changes_a_hazard(context):
    """TH-008: no submission or decision changes a hazard's assessment."""
    give(context)
    sent, _, _ = submit(context)
    hazards_before = hazards_on_disk(context)
    file, owner = context["file"], context["owner"]

    decided, record, head = verify(context, sent.id)

    commit = file.repository().history(limit=1)[0]
    assert commit.sha == head
    assert commit.author_email == owner.email
    assert commit.subject == "feat(evidence): verify the evidence for MIT-001"
    assert decided.decision is not None
    assert decided.decision.outcome == "verified"
    assert record.waiting == ()
    mitigation = file.repository().mitigation("MIT-001")
    assert mitigation.status == "verified"
    assert mitigation.evidence == evidence_text(sent)
    assert mitigation.evidence.endswith(
        "References:\n- Fictional test log TL-42\n- https://example.com/fictional/runs/42"
    )
    assert hazards_on_disk(context) == hazards_before
    with pytest.raises(ValidationError, match="already decided or replaced"):
        verify(context, sent.id)


def test_returning_needs_a_reason_and_leaves_the_mitigation_alone(context):
    give(context)
    sent, _, _ = submit(context)
    before = context["file"].repository().mitigation("MIT-001")

    with pytest.raises(ValidationError, match="return reason"):
        give_back(context, sent.id, reason="  ")
    decided, _, _ = give_back(context, sent.id)

    assert decided.decision is not None
    assert decided.decision.outcome == "returned"
    assert decided.decision.reason == "Fictional: name the test dates."
    assert context["file"].repository().mitigation("MIT-001") == before


def test_a_cso_collaborator_can_verify(context):
    give(context)
    sent, _, _ = submit(context)

    decided, _, _ = verify(context, sent.id, actor=context["colleague"])

    assert decided.decision.by.email == context["colleague"].email


@pytest.mark.parametrize("who", ["admin", "engineer", "unnamed"])
def test_only_a_cso_on_the_team_can_verify_or_return(context, who):
    give(context)
    sent, _, _ = submit(context)
    before = context["file"].repository().head_sha

    with pytest.raises(PermissionDenied):
        verify(context, sent.id, actor=context[who])
    with pytest.raises(PermissionDenied):
        give_back(context, sent.id, actor=context[who])

    assert context["file"].repository().head_sha == before


def test_a_withdrawn_mitigation_cannot_be_verified(context):
    give(context)
    sent, _, _ = submit(context)
    file, owner = context["file"], context["owner"]
    save_mitigation(
        file,
        owner,
        {**MITIGATION, "owner": owner.email, "status": "withdrawn"},
        mitigation_id="MIT-001",
        expected_head=file.repository().head_sha,
    )

    with pytest.raises(ValidationError, match="withdrawn"):
        verify(context, sent.id)

    assert file.repository().mitigation("MIT-001").status == "withdrawn"


def test_two_members_sharing_a_mitigation_submit_separately(context):
    second = make_user("manager@riverbank.example.nhs.uk")
    membership = Membership.objects.create(organisation=context["organisation"], user=second)
    give(context)
    give(context, membership=membership)

    mine, _, _ = submit(context)
    theirs, record, _ = submit(context, actor=second)

    assert mine.delegation_id != theirs.delegation_id
    assert record.waiting == (mine, theirs)


def test_a_waiting_submission_can_still_be_decided_after_access_is_removed(context):
    give(context)
    sent, _, _ = submit(context)
    take_back(context)

    decided, _, _ = give_back(context, sent.id)

    assert decided.decision.outcome == "returned"

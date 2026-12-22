"""TH-006: a mitigation member reaches only the mitigations delegated to them (ADRs 0015, 0016)."""

from __future__ import annotations

import pytest
from django.core.exceptions import PermissionDenied
from django.http import Http404
from django.urls import reverse

from app.api.member_lists import member_choices
from app.api.tests.test_hazard_writes import VALUES as HAZARD
from app.api.tests.test_mitigation_writes import VALUES as MITIGATION
from app.api.tests.test_organisations import (
    accept,
    adopt,
    appoint,
    invite,
    team_context,
    team_values,
)
from app.api.tests.test_organisations import builds as builds
from app.api.tests.test_pdf_download import download
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.organisations.models import Membership
from app.safetyfiles.access import (
    can_edit,
    can_manage_team,
    can_read,
    can_set_confidentiality,
    edit_evidence,
    member_mitigations,
    read_evidence,
    visible_to,
)
from app.safetyfiles.services import save_hazard, save_mitigation
from app.safetyfiles.teams import give_mitigation, save_file_team, take_back_mitigation
from safety_file.errors import ValidationError

pytestmark = pytest.mark.django_db

__all__ = ["builds", "team_context"]

REASON = "Fictional: the practice manager checks the daily report."


@pytest.fixture
def context(team_context):
    """An adopted file with two mitigations and an ordinary member of its organisation."""
    adopt(team_context)
    file = team_context["file"]
    save_mitigation(
        file,
        team_context["owner"],
        # A team file may name only a CSO on its team (#330).
        {**MITIGATION, "title": "Fictional second control", "owner": team_context["owner"].email},
        expected_head=file.repository().head_sha,
    )
    engineer = make_user("engineer@supplier.example.com")
    team_context["engineer"] = engineer
    team_context["engineer_membership"] = Membership.objects.create(
        organisation=team_context["organisation"], user=engineer
    )

    return team_context


def give(context, actor=None, membership=None, mitigation_id="MIT-001"):
    file = context["file"]

    return give_mitigation(
        file,
        actor or context["owner"],
        membership_id=str((membership or context["engineer_membership"]).pk),
        mitigation_id=mitigation_id,
        ask=REASON,
        expected_head=file.repository().head_sha,
    )


def take_back(context, actor=None, membership=None, mitigation_id="MIT-001"):
    file = context["file"]

    return take_back_mitigation(
        file,
        actor or context["owner"],
        membership_id=str((membership or context["engineer_membership"]).pk),
        mitigation_id=mitigation_id,
        reason=REASON,
        expected_head=file.repository().head_sha,
    )


def held(context, user):
    repository = context["file"].repository()
    return member_mitigations(repository.team(), repository.delegations(), user)


def test_a_mitigation_member_fails_every_whole_file_check(client, context, builds):
    """The control that matters most for TH-006: a member never gets the whole file."""
    give(context)
    file, engineer = context["file"], context["engineer"]
    repository = file.repository()
    client.force_login(engineer)

    assert held(context, engineer) == {"MIT-001"}
    assert not can_read(file, engineer, repository)
    assert not can_edit(file, engineer, repository)
    assert not can_manage_team(file, engineer, repository)
    assert not can_set_confidentiality(file, engineer, repository)
    assert file not in visible_to(engineer)
    with pytest.raises(Http404), read_evidence(file, engineer):
        pass
    with pytest.raises(PermissionDenied), edit_evidence(file, engineer, repository.head_sha):
        pass
    for name, extra in [
        ("safety-file-detail", {}),
        ("safety-document", {"key": "overview"}),
        ("hazard-detail", {"hazard_id": "HAZ-001"}),
        ("mitigation-detail", {"mitigation_id": "MIT-002"}),
        ("safety-file-team", {}),
    ]:
        url = reverse(f"v1:{name}", kwargs={"slug": file.slug, **extra})
        assert client.get(url).status_code in {403, 404}, name
    assert download(client, file).status_code == 404
    assert builds == []


def test_giving_and_taking_back_a_mitigation_member_commits_as_the_acting_cso(context):
    engineer, owner = context["engineer"], context["owner"]
    reason = context["file"].repository().team().reason
    team, delegations, head = give(context)

    commit = context["file"].repository().history(limit=1)[0]
    assert commit.sha == head
    assert commit.author_email == owner.email
    assert commit.subject == "feat(delegation): delegate MIT-001 to a member"
    assert [member.user_id for member in team.members] == [str(engineer.pk)]
    (given,) = delegations.active
    assert (given.mitigation_id, given.ask) == ("MIT-001", REASON)
    assert given.person.user_id == str(engineer.pk)
    assert given.delegated_by.email == owner.email
    assert held(context, engineer) == {"MIT-001"}

    team, delegations, _ = take_back(context)

    commit = context["file"].repository().history(limit=1)[0]
    assert commit.subject == "feat(delegation): remove a member's access to MIT-001"
    assert [member.user_id for member in team.members] == [str(engineer.pk)]
    assert delegations.active == ()
    (kept,) = delegations.delegations
    assert kept.id == given.id
    assert kept.removed is not None
    assert (kept.removed.reason, kept.removed.by.email) == (REASON, owner.email)
    assert held(context, engineer) == frozenset()
    assert context["file"].repository().team().reason == reason


def test_delegating_again_after_removing_access_adds_a_new_delegation(context):
    """ADR 0016: removed access stays in the record, so the history shows who had it."""
    give(context)
    take_back(context)

    _, delegations, _ = give(context)

    first, second = delegations.delegations
    assert not first.active
    assert second.active
    assert first.id != second.id
    assert held(context, context["engineer"]) == {"MIT-001"}


def test_a_mitigation_member_whose_membership_ends_loses_access(context):
    give(context)

    appoint(
        context["organisation"],
        context["admin"],
        context["engineer_membership"],
        active=False,
        is_cso=False,
    )

    assert held(context, context["engineer"]) == frozenset()


def test_a_mitigation_member_who_leaves_and_rejoins_does_not_get_the_old_grant_back(
    client, context
):
    give(context)
    appoint(
        context["organisation"],
        context["admin"],
        context["engineer_membership"],
        active=False,
        is_cso=False,
    )

    invitation, token = invite(client, context, context["engineer"].email)
    client.force_login(context["engineer"])
    assert accept(client, invitation, token).status_code == 200

    membership = context["engineer_membership"]
    membership.refresh_from_db()
    assert membership.active
    assert held(context, context["engineer"]) == frozenset()

    team, _, _ = give(context, mitigation_id="MIT-002")
    assert [member.tenure_id for member in team.members] == [str(membership.tenure)]
    assert held(context, context["engineer"]) == {"MIT-002"}

    # Leaving closed the delegation from before, so MIT-001 is delegated anew.
    _, delegations, _ = give(context)
    old = next(value for value in delegations.delegations if value.removed is not None)
    assert old.mitigation_id == "MIT-001"
    assert old.removed.reason == "Left the organisation."
    assert held(context, context["engineer"]) == {"MIT-001", "MIT-002"}


def test_a_mitigation_member_cannot_reach_another_files_mitigation(context):
    """A grant names its own file's team record, so the same ID elsewhere is refused."""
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

    assert held(context, context["engineer"]) == {"MIT-001"}
    assert (
        member_mitigations(
            other.repository().team(), other.repository().delegations(), context["engineer"]
        )
        == frozenset()
    )
    assert not can_read(other, context["engineer"], other.repository())


def test_a_mitigation_member_holds_only_the_mitigation_given(context):
    give(context)

    assert "MIT-002" not in held(context, context["engineer"])


def test_an_administrator_not_on_the_team_cannot_give_a_mitigation(context):
    with pytest.raises(PermissionDenied):
        give(context, actor=context["admin"])

    assert context["file"].repository().team().members == ()


def test_an_administrator_can_take_a_mitigation_back(context):
    give(context)

    _, delegations, _ = take_back(context, actor=context["admin"])

    assert delegations.active == ()
    assert delegations.delegations[0].removed.by.email == context["admin"].email


def test_a_cso_collaborator_gives_a_mitigation_but_still_cannot_change_the_csos(context):
    owner, colleague, _ = context["members"]
    team, _, _ = give(context, actor=context["colleague"])
    assert held(context, context["engineer"]) == {"MIT-001"}

    with pytest.raises(PermissionDenied):
        save_file_team(
            context["file"],
            context["colleague"],
            **team_values(
                context,
                collaborator_ids=[],
                expected_appointments={str(owner.pk): str(owner.cso_appointment)},
            ),
        )
    assert context["file"].repository().team().members == team.members


def test_an_ordinary_member_cannot_give_or_take_back_a_mitigation(context):
    give(context)

    with pytest.raises(PermissionDenied):
        give(context, actor=context["engineer"], mitigation_id="MIT-002")
    with pytest.raises(PermissionDenied):
        take_back(context, actor=context["engineer"])


def test_two_members_share_a_mitigation_and_taking_it_back_from_one_leaves_the_other(context):
    second = make_user("second-engineer@supplier.example.com")
    membership = Membership.objects.create(organisation=context["organisation"], user=second)
    give(context)
    give(context, membership=membership)

    take_back(context)

    assert held(context, context["engineer"]) == frozenset()
    assert held(context, second) == {"MIT-001"}


def test_an_organisation_cso_not_on_the_team_reaches_only_the_mitigation_given(context):
    unnamed = context["members"][2]
    give(context, membership=unnamed)
    file, person = context["file"], context["unnamed"]

    assert held(context, person) == {"MIT-001"}
    assert not can_read(file, person, file.repository())
    assert file not in visible_to(person)


def test_a_member_appointed_cso_still_reaches_only_their_mitigation_until_named(context):
    give(context)
    engineer = context["engineer"]
    engineer.professional_regulator = "GMC"
    engineer.registration_number = "1234567"
    engineer.declare_cso(declared=True)
    engineer.save()
    membership = appoint(context["organisation"], context["admin"], context["engineer_membership"])
    assert membership.eligible_cso

    file = context["file"]
    assert held(context, engineer) == {"MIT-001"}
    assert not can_read(file, engineer, file.repository())


def test_a_collaborator_whose_appointment_ends_loses_the_whole_file_and_is_not_a_member(context):
    colleague = context["members"][1]
    appoint(context["organisation"], context["admin"], colleague, is_cso=False)
    file = context["file"]

    assert not can_read(file, context["colleague"], file.repository())
    assert held(context, context["colleague"]) == frozenset()


def test_giving_refuses_what_it_cannot_record(context):
    owner = context["members"][0]
    outsider = make_user("outsider@example.org")

    with pytest.raises(ValidationError, match="CSO on this file"):
        give(context, membership=owner)
    with pytest.raises(ValidationError, match="not found"):
        give(context, mitigation_id="MIT-009")
    with pytest.raises(ValidationError, match="active member"):
        give_mitigation(
            context["file"],
            context["owner"],
            membership_id=str(outsider.pk),
            mitigation_id="MIT-001",
            ask=REASON,
            expected_head=context["file"].repository().head_sha,
        )
    give(context)
    with pytest.raises(ValidationError, match="already holds"):
        give(context)
    with pytest.raises(ValidationError, match="does not hold"):
        take_back(context, mitigation_id="MIT-002")


def test_a_member_whose_email_is_not_verified_is_neither_offered_nor_delegated(context):
    """Turva refuses an unverified account access, so a delegation to one would give nothing."""
    unverified = make_user("unverified@supplier.example.com", verified=False)
    membership = Membership.objects.create(organisation=context["organisation"], user=unverified)
    repository = context["file"].repository()
    before = repository.head_sha

    offered = {
        choice["membership_id"]
        for choice in member_choices(repository.team(), repository.delegations(), "MIT-001")
    }
    assert str(membership.pk) not in offered
    assert str(context["engineer_membership"].pk) in offered
    with pytest.raises(ValidationError, match="verified"):
        give(context, membership=membership)

    assert context["file"].repository().head_sha == before
    assert context["file"].repository().delegations().delegations == ()

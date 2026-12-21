"""A hazard or mitigation names a responsible person from the file's team (#330).

The check runs inside the repository lock, after the opened version is
checked, so the team it reads is the one the save commits against. An owner
left unchanged is kept, even after they have left the team.
"""

from __future__ import annotations

import pytest
from django.test import Client
from django.urls import reverse

from app.api.tests.test_hazard_writes import VALUES as HAZARD
from app.api.tests.test_mitigation_writes import VALUES as MITIGATION
from app.api.tests.test_organisations import adopt, appoint, team_values
from app.api.tests.test_organisations import team_context as team_context
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.safetyfiles.access import RESPONSIBLE_REFUSED
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.teams import save_file_team

pytestmark = pytest.mark.django_db

REFUSED = {"owner": [RESPONSIBLE_REFUSED]}


def hazard_url(file: SafetyFile, identifier: str | None = None) -> str:
    if identifier:
        return reverse("v1:hazard-detail", kwargs={"slug": file.slug, "hazard_id": identifier})

    return reverse("v1:hazard-list", kwargs={"slug": file.slug})


def mitigation_url(file: SafetyFile, identifier: str | None = None) -> str:
    if identifier:
        return reverse(
            "v1:mitigation-detail", kwargs={"slug": file.slug, "mitigation_id": identifier}
        )

    return reverse("v1:mitigation-list", kwargs={"slug": file.slug})


def create_hazard(client: Client, file: SafetyFile, owner: str, expected_head: str | None = None):
    return client.post(
        hazard_url(file),
        {**HAZARD, "owner": owner, "expected_head": expected_head or file.repository().head_sha},
        content_type="application/json",
    )


def edit_hazard(client: Client, file: SafetyFile, **values):
    return client.patch(
        hazard_url(file, "HAZ-001"),
        {"expected_head": file.repository().head_sha, **values},
        content_type="application/json",
    )


def create_mitigation(client: Client, file: SafetyFile, owner: str):
    return client.post(
        mitigation_url(file),
        {**MITIGATION, "owner": owner, "expected_head": file.repository().head_sha},
        content_type="application/json",
    )


def edit_mitigation(client: Client, file: SafetyFile, **values):
    return client.patch(
        mitigation_url(file, "MIT-001"),
        {"expected_head": file.repository().head_sha, **values},
        content_type="application/json",
    )


@pytest.fixture
def team(team_context, client):
    """The file adopted with its owner accountable and `colleague` collaborating."""
    adopt(team_context)
    client.force_login(team_context["owner"])

    return team_context


def remove_colleague(context) -> None:
    values = team_values(
        context,
        collaborator_ids=[],
        expected_appointments={
            str(context["members"][0].pk): str(context["members"][0].cso_appointment)
        },
        reason="The fictional collaborator has moved to another service.",
    )
    save_file_team(context["file"], context["owner"], **values)


class TestHazards:
    def test_a_team_member_is_accepted_and_stored_as_their_account_address(self, client, team):
        file, colleague = team["file"], team["colleague"]

        response = create_hazard(client, file, colleague.email.upper())

        assert response.status_code == 201, response.content
        assert file.repository().hazard("HAZ-002").owner == colleague.email

    def test_an_appointed_cso_who_is_not_on_this_file_is_refused(self, client, team):
        file = team["file"]
        before = file.repository().head_sha

        response = create_hazard(client, file, team["unnamed"].email)

        assert response.status_code == 400
        assert response.json() == REFUSED
        assert file.repository().head_sha == before

    def test_a_misspelt_team_address_gets_the_same_refusal(self, client, team):
        file = team["file"]
        before = file.repository().head_sha

        response = create_hazard(client, file, "colaborator@riverbank.example.nhs.uk")

        assert response.status_code == 400
        assert response.json() == REFUSED
        assert file.repository().head_sha == before

    def test_an_owner_who_left_the_team_is_kept_while_left_unchanged(self, client, team):
        file, colleague = team["file"], team["colleague"]
        assert edit_hazard(client, file, owner=colleague.email).status_code == 200
        remove_colleague(team)
        team["file"].refresh_from_db()

        full_form = {**HAZARD, "owner": colleague.email, "title": "Fictional reading missed"}
        response = edit_hazard(client, file, **full_form)

        assert response.status_code == 200, response.content
        hazard = file.repository().hazard("HAZ-001")
        assert hazard.owner == colleague.email
        assert hazard.title == "Fictional reading missed"

    def test_an_edit_that_leaves_the_owner_out_is_not_checked(self, client, team):
        file, colleague = team["file"], team["colleague"]
        assert edit_hazard(client, file, owner=colleague.email).status_code == 200
        remove_colleague(team)

        response = edit_hazard(client, file, title="Fictional reading missed")

        assert response.status_code == 200, response.content
        assert file.repository().hazard("HAZ-001").owner == colleague.email

    def test_a_kept_owner_cannot_be_changed_to_another_address_off_the_team(self, client, team):
        file, colleague = team["file"], team["colleague"]
        assert edit_hazard(client, file, owner=colleague.email).status_code == 200
        remove_colleague(team)
        before = file.repository().head_sha

        response = edit_hazard(client, file, owner=team["unnamed"].email)

        assert response.status_code == 400
        assert response.json() == REFUSED
        assert file.repository().head_sha == before
        assert file.repository().hazard("HAZ-001").owner == colleague.email

    def test_the_team_is_read_at_save_not_when_the_form_was_opened(self, client, team):
        """Ending an appointment changes no Git version, so only the locked check sees it."""
        file, colleague = team["file"], team["colleague"]
        opened = file.repository().head_sha
        appoint(team["organisation"], team["admin"], team["members"][1], is_cso=False)

        response = create_hazard(client, file, colleague.email, expected_head=opened)

        assert response.status_code == 400
        assert response.json() == REFUSED
        assert file.repository().head_sha == opened


class TestALegacyFile:
    def test_its_owner_is_the_only_person_it_may_name(self, client):
        owner = make_user("owner@riverbank.example.nhs.uk")
        other = make_user("other@riverbank.example.nhs.uk")
        file = a_safety_file(owner)
        client.force_login(owner)

        refused = create_hazard(client, file, other.email)
        accepted = create_hazard(client, file, owner.email)

        assert refused.status_code == 400
        assert refused.json() == REFUSED
        assert accepted.status_code == 201, accepted.content


class TestMitigations:
    def test_a_team_member_is_accepted(self, client, team):
        file, colleague = team["file"], team["colleague"]

        response = create_mitigation(client, file, colleague.email)

        assert response.status_code == 201, response.content
        assert file.repository().mitigation("MIT-002").owner == colleague.email

    def test_an_address_off_the_team_is_refused_and_nothing_is_written(self, client, team):
        file = team["file"]
        before = file.repository().head_sha

        response = create_mitigation(client, file, "colaborator@riverbank.example.nhs.uk")

        assert response.status_code == 400
        assert response.json() == REFUSED
        assert file.repository().head_sha == before

    def test_an_owner_who_left_the_team_is_kept_but_not_chosen_again(self, client, team):
        file, colleague = team["file"], team["colleague"]
        assert edit_mitigation(client, file, owner=colleague.email).status_code == 200
        remove_colleague(team)

        kept = edit_mitigation(
            client, file, **{**MITIGATION, "owner": colleague.email, "title": "Renamed"}
        )
        changed = edit_mitigation(client, file, owner=team["unnamed"].email)

        assert kept.status_code == 200, kept.content
        assert changed.status_code == 400
        assert changed.json() == REFUSED
        mitigation = file.repository().mitigation("MIT-001")
        assert (mitigation.owner, mitigation.title) == (colleague.email, "Renamed")

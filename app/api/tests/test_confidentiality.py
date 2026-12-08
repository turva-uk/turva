"""ADR 0011: the NDA setting, changed only by a CSO named on the file's team.

While it is on, the file is private whatever its visibility says, and its PDF
says it is not to be shared.
"""

from __future__ import annotations

import pytest
from django.test import Client
from django.urls import reverse

from app.api.tests.test_organisations import adopt, appoint
from app.api.tests.test_organisations import team_context as team_context
from app.safetyfiles.models import Visibility

pytestmark = pytest.mark.django_db


def url(name, context):
    return reverse(f"v1:{name}", kwargs={"slug": context["file"].slug})


def head(context):
    return context["file"].repository().head_sha


def set_nda(client, context, under_nda, reason="", expected_head=None):
    return client.post(
        url("safety-file-confidentiality", context),
        {
            "expected_head": expected_head or head(context),
            "under_nda": under_nda,
            "reason": reason,
        },
        content_type="application/json",
    )


def signed_in(user):
    client = Client()
    client.force_login(user)
    return client


@pytest.fixture
def adopted(team_context):
    adopt(team_context)
    return team_context


@pytest.fixture
def owner_client(adopted):
    return signed_in(adopted["owner"])


class TestChangingTheSetting:
    def test_a_named_cso_turns_it_on_then_off_with_a_reason(self, adopted, owner_client):
        response = set_nda(owner_client, adopted, True)

        assert response.status_code == 200, response.content
        assert response.json() == {"under_nda": True, "head_sha": head(adopted)}
        repository = adopted["file"].repository()
        assert repository.under_nda
        assert repository.history()[0].author_email == adopted["owner"].email

        refused = set_nda(owner_client, adopted, False)
        assert refused.status_code == 400
        assert "Say why" in refused.json()["non_field_errors"][0]

        response = set_nda(owner_client, adopted, False, "The supplier agreed to publication.")
        assert response.status_code == 200, response.content
        assert not adopted["file"].repository().under_nda

    def test_the_opened_version_is_checked(self, adopted, owner_client):
        opened = head(adopted)
        set_nda(owner_client, adopted, True)

        response = set_nda(owner_client, adopted, False, "Agreed.", expected_head=opened)

        assert response.status_code == 409
        assert adopted["file"].repository().under_nda

    def test_the_file_says_whether_it_is_under_an_nda(self, adopted, owner_client):
        detail = reverse("v1:safety-file-detail", kwargs={"slug": adopted["file"].slug})
        assert owner_client.get(detail).json()["safety_file"]["under_nda"] is False

        set_nda(owner_client, adopted, True)

        assert owner_client.get(detail).json()["safety_file"]["under_nda"] is True

    def test_the_settings_page_says_who_may_change_it(self, adopted, owner_client):
        settings = url("safety-file-confidentiality", adopted)
        set_nda(owner_client, adopted, True)

        mine = owner_client.get(settings).json()
        administrator = signed_in(adopted["admin"]).get(settings).json()

        assert mine == {
            "file_name": adopted["file"].name,
            "slug": adopted["file"].slug,
            "has_team": True,
            "under_nda": True,
            "can_set_nda": True,
            "head_sha": head(adopted),
        }
        # An administrator may manage the team, but not the NDA setting.
        assert (administrator["under_nda"], administrator["can_set_nda"]) == (True, False)

    def test_someone_who_cannot_read_the_file_is_not_told(self, adopted):
        response = signed_in(adopted["unnamed"]).get(url("safety-file-confidentiality", adopted))

        assert response.status_code == 404

    def test_a_file_without_a_team_has_no_setting_to_change(self, team_context):
        response = signed_in(team_context["owner"]).get(
            url("safety-file-confidentiality", team_context)
        )

        assert response.json()["has_team"] is False
        assert response.json()["can_set_nda"] is False

    def test_the_team_page_no_longer_carries_the_setting(self, adopted, owner_client):
        team = reverse("v1:safety-file-team", kwargs={"slug": adopted["file"].slug})

        detail = owner_client.get(team).json()

        assert "under_nda" not in detail
        assert "can_set_nda" not in detail

    @pytest.mark.parametrize("who", ["admin", "unnamed", "ended"])
    def test_rejected_case_4_no_one_else_may_change_it(self, adopted, who):
        if who == "ended":
            appoint(adopted["organisation"], adopted["admin"], adopted["members"][1], is_cso=False)
            user = adopted["colleague"]
        else:
            user = adopted[who]
        before = head(adopted)

        response = set_nda(signed_in(user), adopted, True)

        assert response.status_code in {403, 404}
        assert head(adopted) == before
        assert not adopted["file"].repository().under_nda

    def test_a_file_without_a_team_cannot_be_marked(self, team_context):
        before = head(team_context)

        response = set_nda(signed_in(team_context["owner"]), team_context, True)

        assert response.status_code == 403
        assert head(team_context) == before


class TestNeverPublic:
    @pytest.fixture
    def public(self, adopted):
        adopted["file"].visibility = Visibility.PUBLIC
        adopted["file"].save(update_fields=["visibility"])
        return adopted

    def test_a_public_file_under_an_nda_is_private(self, public, owner_client):
        detail = reverse("v1:safety-file-detail", kwargs={"slug": public["file"].slug})
        listing = reverse("v1:safety-file-list")
        outsider = signed_in(public["unnamed"])
        anonymous = Client()
        assert outsider.get(detail).status_code == 200
        assert anonymous.get(listing).status_code in {200, 401, 403}

        set_nda(owner_client, public, True)

        assert outsider.get(detail).status_code == 404
        assert public["file"].slug not in str(outsider.get(listing).content)
        assert public["file"].slug not in str(anonymous.get(listing).content)
        # The file's own team still reads it.
        assert owner_client.get(detail).status_code == 200

    def test_turning_it_off_makes_a_public_file_public_again(self, public, owner_client):
        detail = reverse("v1:safety-file-detail", kwargs={"slug": public["file"].slug})
        set_nda(owner_client, public, True)
        set_nda(owner_client, public, False, "The supplier agreed to publication.")

        assert signed_in(public["unnamed"]).get(detail).status_code == 200

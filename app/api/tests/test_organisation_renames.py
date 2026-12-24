"""Renaming an organisation: the operator only, and only before it is activated.

TH-005: until an organisation is activated it has no members and so no safety
files, so a rename touches no evidence. Once it is activated nobody renames it.
"""

from __future__ import annotations

import pytest
from django.test import Client
from django.urls import reverse

from app.accounts.models import User
from app.api.tests.test_operator_organisations import NAME, add, an_operator
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.organisations.models import Membership, Organisation
from app.organisations.testing import ORGANISATION, appointed_organisation
from app.safetyfiles.models import SafetyFile

pytestmark = pytest.mark.django_db

NEW_NAME = "Riverside Fictional Health Federation"


def name_url(organisation: Organisation) -> str:
    return reverse("v1:organisation-name", kwargs={"organisation_id": organisation.pk})


def file_url(safety_file: SafetyFile) -> str:
    return reverse("v1:safety-file-detail", kwargs={"slug": safety_file.slug})


def rename(client: Client, organisation: Organisation, name: str, expected: str | None = None):
    return client.put(
        name_url(organisation),
        {"expected": organisation.name if expected is None else expected, "name": name},
        content_type="application/json",
    )


@pytest.fixture
def cso() -> User:
    """An administrator of the fictional organisation who is also its CSO."""
    user = make_user("a.patel@riverbank.example.nhs.uk")
    organisation = appointed_organisation(user)
    Membership.objects.filter(organisation=organisation, user=user).update(is_administrator=True)

    return user


@pytest.fixture
def safety_file(cso: User) -> SafetyFile:
    return a_safety_file(cso)


class TestTheRenameEndpoint:
    def test_the_operator_renames_one_not_activated(self, client: Client) -> None:
        client.force_login(an_operator())
        added = Organisation.objects.get(pk=add(client).json()["id"])

        response = rename(client, added, NEW_NAME)

        assert response.status_code == 200
        assert response.json() == {"id": str(added.pk), "name": NEW_NAME}
        assert Organisation.objects.get(pk=added.pk).name == NEW_NAME

    @pytest.mark.parametrize("who", ["operator", "administrator"])
    def test_nobody_renames_an_activated_organisation(
        self, client: Client, cso: User, who: str
    ) -> None:
        organisation = Organisation.objects.get(name=ORGANISATION)
        client.force_login(an_operator() if who == "operator" else cso)

        response = rename(client, organisation, NEW_NAME)

        assert response.status_code == 403
        assert response.json()["detail"] == (
            "An organisation cannot be renamed once it is activated."
        )
        assert Organisation.objects.get(pk=organisation.pk).name == ORGANISATION

    def test_a_member_who_is_not_an_administrator_is_refused_before_the_form_is_read(
        self, client: Client, cso: User
    ) -> None:
        organisation = Organisation.objects.get(name=ORGANISATION)
        member = make_user("j.okafor@riverbank.example.nhs.uk")
        Membership.objects.create(organisation=organisation, user=member)
        client.force_login(member)

        response = client.put(name_url(organisation), {}, content_type="application/json")

        assert response.status_code == 403

    def test_a_stale_name_is_refused_with_nothing_changed(self, client: Client) -> None:
        client.force_login(an_operator())
        added = Organisation.objects.get(pk=add(client).json()["id"])

        response = rename(client, added, NEW_NAME, expected="Something older")

        assert response.status_code == 409
        assert "renamed after you opened it" in response.json()["detail"]
        assert Organisation.objects.get(pk=added.pk).name == NAME

    def test_a_refused_name_is_reported_on_its_field(self, client: Client, cso: User) -> None:
        client.force_login(an_operator())
        added = Organisation.objects.get(pk=add(client).json()["id"])

        response = rename(client, added, ORGANISATION.lower())

        assert response.status_code == 400
        assert response.json() == {
            "name": [f"Another organisation is already called {ORGANISATION}."]
        }


def test_a_safety_file_shows_its_organisation_live_name(
    client: Client, cso: User, safety_file: SafetyFile
) -> None:
    """The pages read the organisation's row, never only the indexed text."""
    Organisation.objects.filter(name=ORGANISATION).update(name=NEW_NAME)
    client.force_login(cso)

    detail = client.get(file_url(safety_file)).json()

    assert detail["safety_file"]["organisation"] == NEW_NAME
    listed = client.get(reverse("v1:safety-file-list")).json()
    assert [row["organisation"] for row in listed] == [NEW_NAME]
    assert "earlier_organisation_names" not in detail

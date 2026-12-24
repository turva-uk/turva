"""The operator's API: adding organisations and looking after them until activated.

TH-005: only the operator adds an organisation or sees one not activated,
and an activated organisation is its administrators' alone.
"""

from __future__ import annotations

import re
from datetime import timedelta
from io import StringIO

import pytest
from django.core import mail
from django.core.management import call_command
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from app.accounts.models import User
from app.api.tests.test_safety_files import make_user
from app.organisations.models import Invitation, Organisation
from app.organisations.services import accept_invitation, provision_organisation
from app.organisations.testing import appointed_organisation

pytestmark = pytest.mark.django_db

OPERATOR_EMAIL = "operator@turva.example.org"
ADMIN_EMAIL = "s.okafor@meadowlane.example.nhs.uk"
NAME = "Meadow Lane Fictional Surgery"
LIST = reverse("v1:organisation-list")


def an_operator() -> User:
    user = make_user(OPERATOR_EMAIL, first="Olu", last="Adeyemi")
    call_command("set_operator", email=OPERATOR_EMAIL, stdout=StringIO())
    return User.objects.get(pk=user.pk)


def add(client: Client, **values: object):
    return client.post(
        LIST,
        {"name": NAME, "administrator_email": ADMIN_EMAIL, **values},
        content_type="application/json",
    )


def detail(organisation_id: object) -> str:
    return reverse("v1:organisation-detail", kwargs={"organisation_id": organisation_id})


def send_again(organisation_id: object) -> str:
    return reverse(
        "v1:organisation-administrator-invitation", kwargs={"organisation_id": organisation_id}
    )


def withdraw(organisation_id: object) -> str:
    return reverse(
        "v1:organisation-administrator-invitation-withdraw",
        kwargs={"organisation_id": organisation_id},
    )


@pytest.fixture
def operator_client(client: Client) -> Client:
    client.force_login(an_operator())
    return client


@pytest.fixture
def added(operator_client: Client) -> Organisation:
    mail.outbox.clear()
    response = add(operator_client)
    assert response.status_code == 201, response.json()
    return Organisation.objects.get(pk=response.json()["id"])


def accept_latest() -> None:
    found = re.search(r"/organisations/invitations/([0-9a-f-]+)#([\w-]+)", mail.outbox[-1].body)
    assert found
    accept_invitation(found.group(1), make_user(ADMIN_EMAIL), found.group(2))


class TestAdding:
    def test_the_operator_adds_one_and_its_invitation_is_sent(
        self, operator_client: Client
    ) -> None:
        response = add(operator_client, administrator_email="S.Okafor@MeadowLane.example.nhs.uk")

        assert response.status_code == 201
        assert response.json()["name"] == NAME
        assert response.json()["administrator_email"] == ADMIN_EMAIL
        assert response.json()["invitation_sent"] is True
        assert mail.outbox[-1].to == [ADMIN_EMAIL]

    @pytest.mark.parametrize("who", ["member", "administrator", "cso"])
    def test_anyone_else_is_refused_and_nothing_is_added(self, client: Client, who: str) -> None:
        user = make_user("someone@riverbank.example.nhs.uk")
        if who == "administrator":
            provision_organisation("Riverbank Health Federation", user)
        elif who == "cso":
            appointed_organisation(user)
        client.force_login(user)

        response = add(client, administrator_email="not an address")

        assert response.status_code == 403
        assert response.json()["detail"] == "Only the operator can add organisations."
        assert not Organisation.objects.filter(name=NAME).exists()

    def test_a_refused_name_is_reported_on_its_field(self, operator_client: Client, added) -> None:
        response = add(operator_client, name="meadow lane  fictional surgery")

        assert response.status_code == 400
        assert response.json()["name"] == [f"Another organisation is already called {NAME}."]

    def test_a_refused_email_is_reported_on_its_field(self, operator_client: Client) -> None:
        response = add(operator_client, administrator_email="not an address")

        assert response.status_code == 400
        assert "administrator_email" in response.json()
        assert not Organisation.objects.exists()


class TestTheOperatorsList:
    def test_holds_their_memberships_and_every_organisation_not_activated(
        self, operator_client: Client, added: Organisation
    ) -> None:
        operator = User.objects.get(email=OPERATOR_EMAIL)
        provision_organisation("Riverbank Health Federation", operator)
        provision_organisation("Hillside Fictional Practice", make_user("h@example.org"))

        rows = operator_client.get(LIST).json()

        assert [(row["name"], row["activated"]) for row in rows] == [
            (NAME, False),
            ("Riverbank Health Federation", True),
        ]
        assert rows[0]["membership"] is None
        assert rows[0]["administrator_invitation"]["state"] == "outstanding"

    def test_an_activated_organisation_leaves_it(self, operator_client: Client, added) -> None:
        accept_latest()

        assert operator_client.get(LIST).json() == []

    def test_nobody_else_sees_an_organisation_not_activated(self, client: Client, added) -> None:
        user = make_user("someone@riverbank.example.nhs.uk")
        provision_organisation("Riverbank Health Federation", user)
        client.force_login(user)

        rows = client.get(LIST).json()

        assert [(row["name"], row["activated"]) for row in rows] == [
            ("Riverbank Health Federation", True)
        ]


class TestTheOperatorsDetail:
    def test_shows_the_invitation_and_nothing_more(self, operator_client: Client, added) -> None:
        body = operator_client.get(detail(added.pk)).json()

        assert set(body) == {"id", "name", "activated", "membership", "administrator_invitation"}
        assert body["activated"] is False and body["membership"] is None
        assert body["administrator_invitation"]["email"] == ADMIN_EMAIL

    @pytest.mark.parametrize("state", ["expired", "withdrawn"])
    def test_says_when_the_invitation_stopped_working(
        self, operator_client: Client, added, state: str
    ) -> None:
        if state == "expired":
            Invitation.objects.filter(organisation=added).update(
                expires_at=timezone.now() - timedelta(seconds=1)
            )
        else:
            assert operator_client.post(withdraw(added.pk)).status_code == 200

        body = operator_client.get(detail(added.pk)).json()

        assert body["administrator_invitation"]["state"] == state

    def test_is_not_found_once_activated(self, operator_client: Client, added) -> None:
        accept_latest()

        assert operator_client.get(detail(added.pk)).status_code == 404

    def test_is_not_found_to_anyone_else(self, client: Client, added) -> None:
        client.force_login(make_user("someone@riverbank.example.nhs.uk"))

        assert client.get(detail(added.pk)).status_code == 404


class TestSendingAgainAndWithdrawing:
    def test_sends_again_to_a_different_email(self, operator_client: Client, added) -> None:
        response = operator_client.post(
            send_again(added.pk),
            {"email": "other@meadowlane.example.nhs.uk"},
            content_type="application/json",
        )

        assert response.status_code == 201
        assert response.json()["administrator_invitation"]["email"] == (
            "other@meadowlane.example.nhs.uk"
        )
        assert response.json()["email_sent"] is True

    def test_sending_again_to_the_same_email_waits_for_the_cooldown(
        self, operator_client: Client, added
    ) -> None:
        response = operator_client.post(
            send_again(added.pk), {"email": ADMIN_EMAIL}, content_type="application/json"
        )

        assert response.status_code == 409

    def test_withdraws_the_outstanding_invitation(self, operator_client: Client, added) -> None:
        response = operator_client.post(withdraw(added.pk))

        assert response.status_code == 200
        assert response.json()["administrator_invitation"]["state"] == "withdrawn"

    def test_an_activated_organisation_refuses_both(self, operator_client: Client, added) -> None:
        accept_latest()

        assert (
            operator_client.post(
                send_again(added.pk), {"email": "x@example.org"}, content_type="application/json"
            ).status_code
            == 409
        )
        assert operator_client.post(withdraw(added.pk)).status_code == 409

    def test_anyone_else_is_refused(self, client: Client, added) -> None:
        client.force_login(make_user("someone@riverbank.example.nhs.uk"))

        assert (
            client.post(
                send_again(added.pk), {"email": "x@example.org"}, content_type="application/json"
            ).status_code
            == 403
        )
        assert client.post(withdraw(added.pk)).status_code == 403

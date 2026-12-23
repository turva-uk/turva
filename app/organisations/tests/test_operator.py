"""The operator, who adds organisations, and the checks every name passes.

TH-005: only the operator adds an organisation, and being the operator is
granted on the server alone, never by staff status or in the interface.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from io import StringIO
from threading import Event

import pytest
from django.contrib.auth.models import Permission
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import DatabaseError, close_old_connections, connection, transaction
from django.test import Client
from django.urls import reverse

from app.accounts.models import User
from app.api.tests.test_safety_files import make_user
from app.organisations.models import Membership, Organisation, OrganisationEvent
from app.organisations.services import (
    checked_organisation_name,
    is_operator,
    lock_organisation_names,
    provision_organisation,
)

pytestmark = pytest.mark.django_db

OPERATOR_EMAIL = "operator@turva.example.org"


def fresh(user: User) -> User:
    """The account read again, so Django's cached permissions are not reused."""
    return User.objects.get(pk=user.pk)


def an_operator(email: str = OPERATOR_EMAIL) -> User:
    user = make_user(email, first="Olu", last="Adeyemi")
    call_command("set_operator", email=email, stdout=StringIO())
    return fresh(user)


class TestSetOperator:
    def test_grants_and_removes_the_permission(self) -> None:
        user = make_user(OPERATOR_EMAIL)
        out = StringIO()

        call_command("set_operator", email=OPERATOR_EMAIL.upper(), stdout=out)

        assert is_operator(fresh(user))
        assert "is now an operator" in out.getvalue()
        assert "no membership, CSO appointment or access to a safety file" in out.getvalue()

        call_command("set_operator", email=OPERATOR_EMAIL, remove=True, stdout=out)

        assert not is_operator(fresh(user))
        assert "is no longer an operator" in out.getvalue()

    def test_refuses_an_unknown_account(self) -> None:
        with pytest.raises(CommandError, match="No account uses"):
            call_command("set_operator", email="nobody@turva.example.org", stdout=StringIO())

    def test_refuses_an_unverified_account(self) -> None:
        user = make_user(OPERATOR_EMAIL, verified=False)

        with pytest.raises(CommandError, match="confirmed email address"):
            call_command("set_operator", email=OPERATOR_EMAIL, stdout=StringIO())

        assert not fresh(user).user_permissions.exists()

    def test_refuses_an_inactive_account(self) -> None:
        user = make_user(OPERATOR_EMAIL)
        user.is_active = False
        user.save(update_fields=["is_active"])

        with pytest.raises(CommandError, match="confirmed email address"):
            call_command("set_operator", email=OPERATOR_EMAIL, stdout=StringIO())

        assert not fresh(user).user_permissions.exists()


class TestIsOperator:
    def test_a_staff_account_without_the_permission_is_not_one(self) -> None:
        user = make_user(OPERATOR_EMAIL)
        user.is_staff = True
        user.save(update_fields=["is_staff"])

        assert not is_operator(fresh(user))

    def test_a_superuser_is_one(self) -> None:
        user = make_user(OPERATOR_EMAIL)
        user.is_superuser = True
        user.save(update_fields=["is_superuser"])

        assert is_operator(fresh(user))

    def test_an_unverified_account_holding_the_permission_is_not_one(self) -> None:
        user = make_user(OPERATOR_EMAIL, verified=False)
        user.user_permissions.add(
            Permission.objects.get(
                content_type__app_label="organisations", codename="add_organisation"
            )
        )

        assert not is_operator(fresh(user))

    def test_an_inactive_operator_is_not_one(self) -> None:
        user = an_operator()
        user.is_active = False
        user.save(update_fields=["is_active"])

        assert not is_operator(fresh(user))

    def test_nobody_signed_out_is_one(self) -> None:
        assert not is_operator(None)


class TestCheckedOrganisationName:
    @pytest.mark.parametrize(
        ("name", "message"),
        [
            ("", "Give the organisation a name."),
            ("   ", "Give the organisation a name."),
            ("x" * 201, "at most 200 characters"),
            ("Meadow Lane\nSurgery", "a line break"),
            ("Meadow\u200bLane Surgery", "zero-width space"),
        ],
    )
    def test_refuses_a_name_that_cannot_be_stored(self, name: str, message: str) -> None:
        with pytest.raises(ValidationError, match=message):
            checked_organisation_name(name)

    @pytest.mark.parametrize(
        "name",
        [
            "riverbank health federation",
            "Riverbank  Health   Federation",
            " RIVERBANK HEALTH FEDERATION ",
        ],
    )
    def test_refuses_a_name_another_organisation_has(self, name: str) -> None:
        Organisation.objects.create(name="Riverbank Health Federation")

        with pytest.raises(
            ValidationError,
            match="Another organisation is already called Riverbank Health Federation.",
        ):
            checked_organisation_name(name)

    @pytest.mark.parametrize(
        ("existing", "given"),
        [
            ("Rive\u0301rbank Health Federation", "Riv\u00e9rbank Health Federation"),
            ("Riverbank Health Federation", "\uff32iverbank Health Federation"),
            ("Riverbank Health Federation", "Riverbank\u00a0Health Federation"),
        ],
    )
    def test_refuses_a_name_that_only_looks_different_in_its_characters(
        self, existing: str, given: str
    ) -> None:
        Organisation.objects.create(name=existing)

        with pytest.raises(ValidationError, match="Another organisation is already called"):
            checked_organisation_name(given)

    def test_an_organisation_may_keep_its_own_name(self) -> None:
        organisation = Organisation.objects.create(name="Riverbank Health Federation")

        assert (
            checked_organisation_name("riverbank health federation", excluding=organisation)
            == "riverbank health federation"
        )

    def test_returns_the_name_without_the_spaces_around_it(self) -> None:
        assert checked_organisation_name("  Meadow Lane Surgery ") == "Meadow Lane Surgery"

    def test_the_names_lock_can_be_taken_in_a_transaction(self) -> None:
        lock_organisation_names()

        assert checked_organisation_name("Meadow Lane Surgery") == "Meadow Lane Surgery"


class TestProvisionCommand:
    def test_still_makes_an_existing_account_administrator_at_once(self) -> None:
        user = make_user("a.patel@riverbank.example.nhs.uk")
        out = StringIO()

        call_command(
            "provision_organisation",
            name="Meadow Lane Fictional Surgery",
            administrator=user.email,
            stdout=out,
        )

        organisation = Organisation.objects.get(name="Meadow Lane Fictional Surgery")
        member = Membership.objects.get(organisation=organisation, user=user)
        event = OrganisationEvent.objects.get(organisation=organisation)

        assert member.is_administrator and not member.cso_appointment
        assert event.action == "organisation.provisioned"
        assert event.detail["via"] == "command"

    def test_refuses_a_name_another_organisation_has(self) -> None:
        user = make_user("a.patel@riverbank.example.nhs.uk")
        provision_organisation("Meadow Lane Fictional Surgery", user)

        with pytest.raises(CommandError, match="Another organisation is already called"):
            call_command(
                "provision_organisation",
                name="meadow lane  fictional surgery",
                administrator=user.email,
                stdout=StringIO(),
            )

        assert Organisation.objects.count() == 1

    def test_refuses_an_unknown_administrator(self) -> None:
        with pytest.raises(CommandError, match="No account uses"):
            call_command(
                "provision_organisation",
                name="Meadow Lane Fictional Surgery",
                administrator="nobody@turva.example.org",
                stdout=StringIO(),
            )


@pytest.mark.django_db(transaction=True)
def test_a_name_check_waits_while_another_name_is_being_saved() -> None:
    """Real PostgreSQL advisory locks, so two saves at once cannot both pass."""
    user = make_user("a.patel@riverbank.example.nhs.uk")
    entered, release = Event(), Event()

    def hold_the_names_lock() -> None:
        close_old_connections()
        try:
            with transaction.atomic():
                lock_organisation_names()
                entered.set()
                assert release.wait(timeout=10), "Test did not release the lock"
        finally:
            close_old_connections()

    with ThreadPoolExecutor(max_workers=1) as executor:
        holder = executor.submit(hold_the_names_lock)
        try:
            assert entered.wait(timeout=10)
            with pytest.raises(DatabaseError), transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET LOCAL lock_timeout = '100ms'")
                provision_organisation("Meadow Lane Fictional Surgery", user)
        finally:
            release.set()
        holder.result(timeout=10)

    assert not Organisation.objects.filter(name="Meadow Lane Fictional Surgery").exists()


def test_the_session_says_whether_the_person_is_the_operator(client: Client) -> None:
    user = make_user(OPERATOR_EMAIL)
    client.force_login(user)
    session = reverse("v1:session")

    assert client.get(session).json()["user"]["can_add_organisations"] is False

    call_command("set_operator", email=OPERATOR_EMAIL, stdout=StringIO())
    assert client.get(session).json()["user"]["can_add_organisations"] is True

    call_command("set_operator", email=OPERATOR_EMAIL, remove=True, stdout=StringIO())
    assert client.get(session).json()["user"]["can_add_organisations"] is False

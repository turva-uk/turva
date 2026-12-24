"""The operator, who adds organisations, and the checks every name passes.

TH-005: only the operator adds an organisation, and being the operator is
granted on the server alone, never by staff status or in the interface.
"""

from __future__ import annotations

import importlib
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from io import StringIO
from threading import Event

import pytest
from django.apps import apps as django_apps
from django.contrib.auth.models import Permission
from django.core import mail
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import DatabaseError, close_old_connections, connection, transaction
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from app.accounts.models import User
from app.api.tests.test_safety_files import make_user
from app.organisations.models import Invitation, Membership, Organisation, OrganisationEvent
from app.organisations.services import (
    OrganisationConflict,
    accept_invitation,
    accept_waiting_invitation,
    add_organisation,
    checked_organisation_name,
    invite_administrator,
    is_operator,
    lock_organisation_names,
    preview_invitation,
    provision_organisation,
    rename_organisation,
    waiting_invitations,
    withdraw_administrator_invitation,
)
from app.organisations.testing import appointed_organisation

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


# Adding an organisation invites its first administrator ---------------------

ADMIN_EMAIL = "s.okafor@meadowlane.example.nhs.uk"
NAME = "Meadow Lane Fictional Surgery"


def token_from(message: mail.EmailMessage) -> tuple[str, str]:
    """The invitation's id and token, from the link in its email."""
    found = re.search(r"/organisations/invitations/([0-9a-f-]+)#([\w-]+)", message.body)
    assert found, message.body
    return found.group(1), found.group(2)


@pytest.fixture
def added() -> dict[str, object]:
    operator = an_operator()
    mail.outbox.clear()
    organisation, sent = add_organisation(operator, NAME, ADMIN_EMAIL)
    invitation_id, token = token_from(mail.outbox[-1])

    return {
        "operator": operator,
        "organisation": organisation,
        "sent": sent,
        "invitation": Invitation.objects.get(pk=invitation_id),
        "token": token,
    }


class TestAddOrganisation:
    def test_adds_it_not_activated_with_nobody_in_it(self, added: dict) -> None:
        organisation = added["organisation"]

        assert added["sent"] is True
        assert not organisation.activated
        assert not Membership.objects.filter(organisation=organisation).exists()

    def test_records_the_operator_as_the_one_who_added_it(self, added: dict) -> None:
        event = OrganisationEvent.objects.get(
            organisation=added["organisation"], action="organisation.added"
        )

        assert event.actor == added["operator"]
        assert event.detail == {"via": "interface"}

    def test_sends_an_administrator_invitation_naming_the_operator(self, added: dict) -> None:
        invitation = added["invitation"]
        message = mail.outbox[-1]

        assert invitation.as_administrator and invitation.operator == added["operator"]
        assert invitation.issuer is None
        assert message.to == [ADMIN_EMAIL]
        assert message.subject == (
            f"Olu Adeyemi invited you to be the administrator of {NAME} on Turva"
        )

    @pytest.mark.parametrize("who", ["nobody", "administrator", "cso", "staff"])
    def test_only_the_operator_may(self, who: str) -> None:
        user = make_user("someone@riverbank.example.nhs.uk")
        if who == "administrator":
            provision_organisation("Riverbank Health Federation", user)
        elif who == "cso":
            appointed_organisation(user)
        elif who == "staff":
            user.is_staff = True
            user.save(update_fields=["is_staff"])

        with pytest.raises(PermissionDenied, match="Only the operator can add organisations."):
            add_organisation(fresh(user), NAME, ADMIN_EMAIL)

        assert not Organisation.objects.filter(name=NAME).exists()

    def test_someone_else_is_refused_before_their_entries_are_checked(self) -> None:
        someone = make_user("someone@riverbank.example.nhs.uk")

        with pytest.raises(PermissionDenied):
            add_organisation(someone, "", "not an address")

    @pytest.mark.parametrize("email", ["", "not an address", None])
    def test_refuses_an_email_that_is_not_an_address(self, email: object) -> None:
        with pytest.raises(ValidationError):
            add_organisation(an_operator(), NAME, email)

        assert not Organisation.objects.exists()

    def test_refuses_a_repeated_name(self, added: dict) -> None:
        with pytest.raises(ValidationError, match="Another organisation is already called"):
            add_organisation(added["operator"], NAME.upper(), "x@meadowlane.example.nhs.uk")

        assert Organisation.objects.count() == 1


class TestAcceptingAnAdministratorInvitation:
    def test_makes_them_administrator_with_no_cso_appointment_and_activates_it(
        self, added: dict
    ) -> None:
        person = make_user(ADMIN_EMAIL, first="Sade", last="Okafor")

        member = accept_invitation(added["invitation"].pk, person, added["token"])

        organisation = Organisation.objects.get(pk=added["organisation"].pk)
        assert member.active and member.is_administrator and not member.cso_appointment
        assert organisation.activated
        assert set(organisation.events.values_list("action", flat=True)) >= {
            "invitation.accepted",
            "organisation.activated",
        }

    def test_the_operator_gains_no_membership(self, added: dict) -> None:
        accept_invitation(added["invitation"].pk, make_user(ADMIN_EMAIL), added["token"])

        assert not Membership.objects.filter(user=added["operator"]).exists()

    def test_the_preview_names_the_operator_and_says_administrator(self, added: dict) -> None:
        shown = preview_invitation(added["invitation"].pk, added["token"])

        assert shown["inviter_name"] == "Olu Adeyemi"
        assert shown["organisation_name"] == NAME
        assert shown["as_administrator"] is True

    @pytest.mark.parametrize(
        "failure",
        ["wrong-account", "expired", "withdrawn", "used", "operator-removed", "operator-inactive"],
    )
    def test_is_refused_when_it_no_longer_works(self, added: dict, failure: str) -> None:
        invitation, token = added["invitation"], added["token"]
        person = make_user(ADMIN_EMAIL)
        if failure == "wrong-account":
            person = make_user("someone-else@meadowlane.example.nhs.uk")
        elif failure == "expired":
            invitation.expires_at = timezone.now() - timedelta(seconds=1)
            invitation.save(update_fields=["expires_at"])
        elif failure == "withdrawn":
            withdraw_administrator_invitation(added["organisation"], added["operator"])
        elif failure == "used":
            accept_invitation(invitation.pk, person, token)
            person = make_user("second@meadowlane.example.nhs.uk")
        elif failure == "operator-removed":
            call_command("set_operator", email=OPERATOR_EMAIL, remove=True, stdout=StringIO())
        elif failure == "operator-inactive":
            User.objects.filter(pk=added["operator"].pk).update(is_active=False)

        with pytest.raises(ValidationError):
            accept_invitation(invitation.pk, person, token)

        assert not Membership.objects.filter(
            organisation=added["organisation"], user=person
        ).exists()

    def test_is_never_among_the_invitations_waiting_for_a_confirmed_email(
        self, added: dict
    ) -> None:
        person = make_user(ADMIN_EMAIL)

        assert waiting_invitations(person) == []

    def test_cannot_be_accepted_by_confirmed_email_without_its_link(self, added: dict) -> None:
        person = make_user(ADMIN_EMAIL)

        with pytest.raises(ValidationError):
            accept_waiting_invitation(added["invitation"].pk, person)

        assert not Organisation.objects.get(pk=added["organisation"].pk).activated
        assert not Membership.objects.filter(user=person).exists()


class TestTheOperatorLooksAfterItUntilActivated:
    def test_sending_again_withdraws_the_earlier_invitation(self, added: dict) -> None:
        mail.outbox.clear()
        invitation, sent = invite_administrator(
            added["organisation"], added["operator"], "other@meadowlane.example.nhs.uk"
        )

        added["invitation"].refresh_from_db()
        assert sent and invitation.email == "other@meadowlane.example.nhs.uk"
        assert added["invitation"].revoked_at is not None
        with pytest.raises(ValidationError):
            preview_invitation(added["invitation"].pk, added["token"])

    def test_sending_again_to_the_same_address_waits_for_the_cooldown(self, added: dict) -> None:
        with pytest.raises(OrganisationConflict, match="Wait ten minutes"):
            invite_administrator(added["organisation"], added["operator"], ADMIN_EMAIL)

        Invitation.objects.filter(pk=added["invitation"].pk).update(
            created_at=timezone.now() - timedelta(minutes=11)
        )
        invitation, _ = invite_administrator(added["organisation"], added["operator"], ADMIN_EMAIL)

        assert invitation.email == ADMIN_EMAIL

    def test_withdrawing_keeps_the_organisation(self, added: dict) -> None:
        withdraw_administrator_invitation(added["organisation"], added["operator"])

        added["invitation"].refresh_from_db()
        assert added["invitation"].revoked_at is not None
        assert Organisation.objects.filter(pk=added["organisation"].pk).exists()

    def test_an_activated_organisation_is_no_longer_the_operators(self, added: dict) -> None:
        accept_invitation(added["invitation"].pk, make_user(ADMIN_EMAIL), added["token"])

        with pytest.raises(OrganisationConflict, match="its administrators invite people now"):
            invite_administrator(added["organisation"], added["operator"], "x@example.org")
        with pytest.raises(OrganisationConflict, match="its administrators invite people now"):
            withdraw_administrator_invitation(added["organisation"], added["operator"])

    def test_only_the_operator_may_send_or_withdraw(self, added: dict) -> None:
        someone = make_user("someone@riverbank.example.nhs.uk")

        with pytest.raises(PermissionDenied):
            invite_administrator(added["organisation"], someone, "x@example.org")
        with pytest.raises(PermissionDenied):
            invite_administrator(added["organisation"], someone, "not an address")
        with pytest.raises(PermissionDenied):
            withdraw_administrator_invitation(added["organisation"], someone)


def test_the_server_command_activates_what_it_provisions() -> None:
    organisation = provision_organisation(NAME, make_user(ADMIN_EMAIL))

    assert organisation.activated


def test_the_migration_marks_every_existing_organisation_activated() -> None:
    migration = importlib.import_module(
        "app.organisations.migrations.0004_administrator_invitations"
    )
    older = Organisation.objects.create(name=NAME)

    migration.activate_existing(django_apps, None)

    older.refresh_from_db()
    assert older.activated_at == older.created_at


NEW_NAME = "Meadow Lane Fictional Practice"


def activated(added: dict) -> Organisation:
    """The added organisation once its administrator has joined."""
    accept_invitation(added["invitation"].pk, make_user(ADMIN_EMAIL), added["token"])
    return Organisation.objects.get(pk=added["organisation"].pk)


def renames(organisation: Organisation) -> list[dict]:
    return list(
        organisation.events.filter(action="organisation.renamed").values_list("detail", flat=True)
    )


class TestRenaming:
    def test_the_operator_renames_one_not_activated(self, added: dict) -> None:
        organisation = added["organisation"]

        renamed = rename_organisation(organisation, added["operator"], expected=NAME, name=NEW_NAME)

        assert renamed.name == NEW_NAME
        assert renames(organisation) == [{"earlier": NAME, "name": NEW_NAME}]

    @pytest.mark.parametrize("who", ["operator", "administrator"])
    def test_nobody_renames_it_once_it_is_activated(self, added: dict, who: str) -> None:
        organisation = activated(added)
        person = added["operator"] if who == "operator" else User.objects.get(email=ADMIN_EMAIL)

        with pytest.raises(PermissionDenied, match="cannot be renamed once it is activated"):
            rename_organisation(organisation, person, expected=NAME, name=NEW_NAME)

        assert Organisation.objects.get(pk=organisation.pk).name == NAME
        assert renames(organisation) == []

    def test_an_administrator_of_another_is_refused_before_activation(self, added: dict) -> None:
        other = make_user("h.admin@hillside.example.nhs.uk")
        provision_organisation("Hillside Fictional Practice", other)

        with pytest.raises(PermissionDenied, match="Only the operator"):
            rename_organisation(added["organisation"], other, expected=NAME, name=NEW_NAME)

    @pytest.mark.parametrize("who", ["member", "cso"])
    def test_a_member_or_cso_who_is_not_an_administrator_is_refused(
        self, added: dict, who: str
    ) -> None:
        organisation = activated(added)
        person = make_user(f"{who}@meadowlane.example.nhs.uk")
        if who == "cso":
            appointed_organisation(person, NAME)
        else:
            Membership.objects.create(organisation=organisation, user=person)

        with pytest.raises(PermissionDenied):
            rename_organisation(organisation, person, expected=NAME, name=NEW_NAME)

        assert renames(organisation) == []

    def test_a_name_changed_since_the_form_opened_is_never_overwritten(self, added: dict) -> None:
        operator, organisation = added["operator"], added["organisation"]
        rename_organisation(organisation, operator, expected=NAME, name=NEW_NAME)

        with pytest.raises(OrganisationConflict, match="renamed after you opened it"):
            rename_organisation(organisation, operator, expected=NAME, name="Somewhere Else")

        assert Organisation.objects.get(pk=organisation.pk).name == NEW_NAME

    @pytest.mark.parametrize(
        "name",
        ["Riverbank Health Federation", "RIVERBANK  health federation", "Two\nlines", ""],
    )
    def test_a_refused_name_changes_nothing(self, added: dict, name: str) -> None:
        provision_organisation("Riverbank Health Federation", make_user("r@example.org"))

        with pytest.raises(ValidationError):
            rename_organisation(added["organisation"], added["operator"], expected=NAME, name=name)

        assert Organisation.objects.get(pk=added["organisation"].pk).name == NAME
        assert renames(added["organisation"]) == []

    def test_its_own_name_in_another_case_is_no_clash(self, added: dict) -> None:
        rename_organisation(
            added["organisation"], added["operator"], expected=NAME, name=NAME.upper()
        )

        assert Organisation.objects.get(pk=added["organisation"].pk).name == NAME.upper()

    def test_the_same_name_changes_and_records_nothing(self, added: dict) -> None:
        rename_organisation(
            added["organisation"], added["operator"], expected=NAME, name=f"  {NAME} "
        )

        assert renames(added["organisation"]) == []

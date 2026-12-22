"""The standards an organisation works to: a setting, changed by an administrator."""

from __future__ import annotations

import pytest
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.test import Client
from django.urls import reverse

from app.api.tests.test_safety_files import make_user
from app.organisations.models import Membership, Organisation
from app.organisations.services import (
    OrganisationConflict,
    provision_organisation,
    update_standards,
)

pytestmark = pytest.mark.django_db

EVERY = ["DCB0160", "DCB0129"]


@pytest.fixture
def standards_context():
    admin = make_user("standards-admin@riverbank.example.nhs.uk")
    organisation = provision_organisation("Fictional Riverbank Standards Group", admin)
    member = make_user("standards-member@riverbank.example.nhs.uk")
    Membership.objects.create(organisation=organisation, user=member)

    return {"admin": admin, "member": member, "organisation": organisation}


def standards_url(context) -> str:
    return reverse(
        "v1:organisation-standards", kwargs={"organisation_id": context["organisation"].pk}
    )


def put(client, context, payload):
    return client.put(standards_url(context), payload, content_type="application/json")


def test_a_new_organisation_uses_every_standard(standards_context):
    assert standards_context["organisation"].standards == EVERY


def test_any_member_reads_the_standards_with_the_organisation(standards_context):
    client = Client()
    client.force_login(standards_context["member"])

    detail = client.get(
        reverse(
            "v1:organisation-detail",
            kwargs={"organisation_id": standards_context["organisation"].pk},
        )
    ).json()
    listed = client.get(reverse("v1:organisation-list")).json()

    assert detail["standards"] == EVERY
    assert [value["standards"] for value in listed] == [EVERY]


def test_an_administrator_changes_them_and_the_change_is_recorded(standards_context):
    client = Client()
    client.force_login(standards_context["admin"])

    response = put(
        client, standards_context, {"expected_standards": EVERY, "standards": ["DCB0160"]}
    )

    assert response.status_code == 200, response.content
    assert response.json() == {"standards": ["DCB0160"]}
    organisation = Organisation.objects.get(pk=standards_context["organisation"].pk)
    assert organisation.standards == ["DCB0160"]
    event = organisation.events.get(action="organisation.standards_changed")
    assert event.actor == standards_context["admin"]
    assert event.detail == {"standards": ["DCB0160"], "previous": EVERY}


def test_they_are_saved_in_turvas_order_whatever_order_they_are_sent_in(standards_context):
    organisation = update_standards(
        standards_context["organisation"],
        standards_context["admin"],
        expected=EVERY,
        standards=["DCB0129", "DCB0160"],
    )

    assert organisation.standards == EVERY


def test_saving_the_same_standards_records_nothing(standards_context):
    update_standards(
        standards_context["organisation"],
        standards_context["admin"],
        expected=EVERY,
        standards=["DCB0129", "DCB0160"],
    )

    assert (
        not standards_context["organisation"]
        .events.filter(action="organisation.standards_changed")
        .exists()
    )


def test_a_member_who_is_not_an_administrator_cannot_change_them(standards_context):
    client = Client()
    client.force_login(standards_context["member"])

    response = put(
        client, standards_context, {"expected_standards": EVERY, "standards": ["DCB0160"]}
    )

    assert response.status_code == 403
    with pytest.raises(PermissionDenied):
        update_standards(
            standards_context["organisation"],
            standards_context["member"],
            expected=EVERY,
            standards=["DCB0160"],
        )
    standards_context["organisation"].refresh_from_db()
    assert standards_context["organisation"].standards == EVERY


def test_someone_outside_the_organisation_cannot_change_them(standards_context):
    client = Client()
    client.force_login(make_user("standards-outsider@example.org"))

    response = put(
        client, standards_context, {"expected_standards": EVERY, "standards": ["DCB0160"]}
    )

    assert response.status_code == 403


@pytest.mark.parametrize(
    "standards",
    [[], ["ISO27001"], ["DCB0160", "DCB0160"], "DCB0160"],
    ids=["none", "unknown", "repeated", "not-a-list"],
)
def test_the_route_refuses_a_list_it_cannot_save(standards_context, standards):
    client = Client()
    client.force_login(standards_context["admin"])

    response = put(client, standards_context, {"expected_standards": EVERY, "standards": standards})

    assert response.status_code == 400
    assert "standards" in response.json()
    standards_context["organisation"].refresh_from_db()
    assert standards_context["organisation"].standards == EVERY


@pytest.mark.parametrize(
    ("standards", "message"),
    [
        ([], "Choose at least one standard."),
        (["ISO27001"], "Turva does not know the standard ISO27001."),
        (["DCB0160", "DCB0160"], "Choose each standard once."),
    ],
    ids=["none", "unknown", "repeated"],
)
def test_the_service_refuses_a_list_it_cannot_save(standards_context, standards, message):
    with pytest.raises(DjangoValidationError) as refused:
        update_standards(
            standards_context["organisation"],
            standards_context["admin"],
            expected=EVERY,
            standards=standards,
        )

    assert refused.value.messages == [message]


def test_a_form_opened_before_another_change_is_refused(standards_context):
    update_standards(
        standards_context["organisation"],
        standards_context["admin"],
        expected=EVERY,
        standards=["DCB0129"],
    )
    client = Client()
    client.force_login(standards_context["admin"])

    response = put(
        client, standards_context, {"expected_standards": EVERY, "standards": ["DCB0160"]}
    )

    assert response.status_code == 409
    with pytest.raises(OrganisationConflict):
        update_standards(
            standards_context["organisation"],
            standards_context["admin"],
            expected=EVERY,
            standards=["DCB0160"],
        )
    standards_context["organisation"].refresh_from_db()
    assert standards_context["organisation"].standards == ["DCB0129"]


def test_unknown_fields_and_a_missing_csrf_token_are_refused(standards_context):
    client = Client(enforce_csrf_checks=True)
    client.force_login(standards_context["admin"])
    payload = {"expected_standards": EVERY, "standards": ["DCB0160"]}

    assert put(client, standards_context, payload).status_code == 403

    client.get(reverse("v1:session"))
    csrf = {"X-CSRFToken": client.cookies["csrftoken"].value}
    response = client.put(
        standards_url(standards_context),
        {**payload, "organisation": "Somewhere else"},
        content_type="application/json",
        headers=csrf,
    )

    assert response.status_code == 400
    standards_context["organisation"].refresh_from_db()
    assert standards_context["organisation"].standards == EVERY

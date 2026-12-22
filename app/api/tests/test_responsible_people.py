"""Who a hazard or mitigation may name as responsible (#330, ADR 0006).

The list is the file's clinical safety team, kept only while each person
holds the appointment the team named. It is shown only to somebody who may
edit the file, so the route never says who holds an account.
"""

from __future__ import annotations

import pytest
from django.test import Client
from django.urls import reverse

from app.api.tests.test_organisations import adopt, appoint, team_values
from app.api.tests.test_organisations import team_context as team_context
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.safetyfiles.access import ResponsiblePerson, responsible_people
from app.safetyfiles.models import SafetyFile, Visibility
from app.safetyfiles.teams import save_file_team

pytestmark = pytest.mark.django_db


def people_url(file: SafetyFile) -> str:
    return reverse("v1:responsible-people", kwargs={"slug": file.slug})


def listed(client: Client, file: SafetyFile) -> list[dict[str, str]]:
    response = client.get(people_url(file))
    assert response.status_code == 200, response.content

    return response.json()["people"]


def test_the_accountable_cso_comes_first_then_collaborators_by_name(client, team_context):
    context = team_context
    owner, colleague, unnamed = context["owner"], context["colleague"], context["unnamed"]
    owner.first_name, owner.last_name = "Zara", "Young"
    owner.save(update_fields=["first_name", "last_name"])
    colleague.first_name, colleague.last_name = "Sam", "Whitlock"
    colleague.save(update_fields=["first_name", "last_name"])
    unnamed.first_name, unnamed.last_name = "Joseph", "Okafor"
    unnamed.save(update_fields=["first_name", "last_name"])
    owner_member, colleague_member, unnamed_member = context["members"]
    values = team_values(
        context,
        collaborator_ids=[str(colleague_member.pk), str(unnamed_member.pk)],
        expected_appointments={
            str(member.pk): str(member.cso_appointment)
            for member in (owner_member, colleague_member, unnamed_member)
        },
    )
    save_file_team(context["file"], owner, **values)
    client.force_login(owner)

    people = listed(client, context["file"])

    assert people == [
        {"name": "Zara Young", "email": owner.email},
        {"name": "Joseph Okafor", "email": unnamed.email},
        {"name": "Sam Whitlock", "email": colleague.email},
    ]


def test_a_collaborator_drops_off_when_their_appointment_ends(client, team_context):
    """Reappointment alone does not bring them back, as for editing (ADR 0006)."""
    context = team_context
    adopt(context)
    owner, colleague = context["owner"], context["colleague"]
    client.force_login(owner)
    assert [person["email"] for person in listed(client, context["file"])] == [
        owner.email,
        colleague.email,
    ]

    appoint(context["organisation"], context["admin"], context["members"][1], is_cso=False)
    assert [person["email"] for person in listed(client, context["file"])] == [owner.email]

    context["members"][1] = appoint(
        context["organisation"], context["admin"], context["members"][1]
    )
    assert [person["email"] for person in listed(client, context["file"])] == [owner.email]


def test_a_deactivated_collaborator_is_left_out(client, team_context):
    context = team_context
    adopt(context)
    colleague = context["colleague"]
    colleague.is_active = False
    colleague.save(update_fields=["is_active"])
    client.force_login(context["owner"])

    people = listed(client, context["file"])

    assert [person["email"] for person in people] == [context["owner"].email]


def test_a_file_with_no_team_offers_only_its_legacy_owner(client):
    owner = make_user("owner@riverbank.example.nhs.uk", first="Anita", last="Patel")
    make_user("someone.else@riverbank.example.nhs.uk")
    file = a_safety_file(owner)
    client.force_login(owner)

    people = listed(client, file)

    assert people == [{"name": "Anita Patel", "email": owner.email}]


def test_a_legacy_owner_who_is_no_longer_verified_offers_nobody():
    owner = make_user("owner@riverbank.example.nhs.uk")
    file = a_safety_file(owner)
    owner.is_verified = False
    owner.save(update_fields=["is_verified"])

    with file.repository().snapshot():
        people = responsible_people(file, file.repository())

    assert people == []


def test_an_account_with_no_name_is_listed_by_address_alone():
    owner = make_user("owner@riverbank.example.nhs.uk", first="", last="")
    file = a_safety_file(owner)

    repository = file.repository()
    with repository.snapshot():
        people = responsible_people(file, repository)

    assert people == [ResponsiblePerson(name="", email=owner.email)]


def test_a_reader_of_a_public_file_is_not_given_the_list(client):
    owner = make_user("owner@riverbank.example.nhs.uk")
    file = a_safety_file(owner)
    file.visibility = Visibility.PUBLIC
    file.save()
    client.force_login(make_user("reader@riverbank.example.nhs.uk"))

    response = client.get(people_url(file))

    assert response.status_code == 404
    assert b"owner@riverbank" not in response.content


def test_a_signed_out_visitor_is_refused(client):
    owner = make_user("owner@riverbank.example.nhs.uk")
    file = a_safety_file(owner)
    file.visibility = Visibility.PUBLIC
    file.save()

    response = client.get(people_url(file))

    assert response.status_code == 403
    assert b"owner@riverbank" not in response.content


def test_an_organisation_administrator_with_no_grant_is_not_given_the_list(client, team_context):
    context = team_context
    adopt(context)
    client.force_login(context["admin"])

    response = client.get(people_url(context["file"]))

    assert response.status_code == 404
    assert context["owner"].email.encode() not in response.content


def test_the_list_holds_only_the_team(client, team_context):
    """`unnamed` is an appointed CSO in the same organisation, but not on this file."""
    context = team_context
    adopt(context)
    client.force_login(context["colleague"])

    response = client.get(people_url(context["file"]))

    assert response.status_code == 200
    assert set(response.json()) == {"people", "head_sha"}
    assert response.json()["head_sha"] == context["file"].repository().head_sha
    assert context["unnamed"].email.encode() not in response.content
    assert context["admin"].email.encode() not in response.content

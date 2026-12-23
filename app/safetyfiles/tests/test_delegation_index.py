"""ADR 0016: the database index of delegations is rebuilt from Git and grants nothing."""

from __future__ import annotations

from io import StringIO

import pytest
from django.core.management import call_command
from django.urls import reverse

from app.api.tests.test_organisations import team_context as team_context
from app.api.tests.test_organisations import team_values
from app.safetyfiles.models import IndexedDelegation
from app.safetyfiles.teams import save_file_team
from app.safetyfiles.tests.test_mitigation_members import context as context
from app.safetyfiles.tests.test_mitigation_members import give, take_back

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]


def indexed(context) -> list[tuple[str, str, bool]]:
    return [
        (row.mitigation_id, str(row.user_id), row.active)
        for row in IndexedDelegation.objects.filter(safety_file=context["file"]).order_by("pk")
    ]


def inbox(client, user) -> list[str]:
    """The mitigations the person's inbox offers to open: rows kept without access are left out."""
    client.force_login(user)
    body = client.get(reverse("v1:inbox-items")).json()

    return [value["mitigation_id"] for value in body["items"] if value["ask"] != "access_removed"]


def test_delegating_and_removing_access_keep_the_index_level_with_the_file(context):
    engineer = str(context["engineer"].pk)

    _, delegations, _ = give(context)
    assert indexed(context) == [("MIT-001", engineer, True)]
    (given,) = delegations.delegations
    assert IndexedDelegation.objects.get().delegation_id.hex == given.id.replace("-", "")

    take_back(context)
    assert indexed(context) == [("MIT-001", engineer, False)]


def test_naming_a_member_as_a_cso_marks_their_indexed_delegations_removed(context):
    owner, colleague, unnamed = context["members"]
    give(context, membership=unnamed)

    save_file_team(
        context["file"],
        context["owner"],
        **team_values(
            context,
            collaborator_ids=[str(colleague.pk), str(unnamed.pk)],
            expected_appointments={
                str(owner.pk): str(owner.cso_appointment),
                str(colleague.pk): str(colleague.cso_appointment),
                str(unnamed.pk): str(unnamed.cso_appointment),
            },
        ),
    )

    assert indexed(context) == [("MIT-001", str(unnamed.user_id), False)]


def test_the_reindex_rebuilds_the_delegation_index_from_the_file(context):
    give(context)
    give(context, mitigation_id="MIT-002")
    take_back(context, mitigation_id="MIT-002")
    expected = indexed(context)
    IndexedDelegation.objects.all().delete()

    call_command("reindex_safety_files", owner=context["admin"].email, stdout=StringIO())

    assert sorted(indexed(context)) == sorted(expected)


def test_a_stale_index_row_grants_nothing(client, context):
    """The file decides: a row left active after access was removed lists nothing."""
    give(context)
    take_back(context)
    IndexedDelegation.objects.update(active=True)

    assert inbox(client, context["engineer"]) == []


def test_the_inbox_lists_a_delegation_only_once_the_index_has_it(client, context):
    """A missing row fails closed: the delegation is left out, never someone else's shown."""
    give(context)
    assert inbox(client, context["engineer"]) == ["MIT-001"]

    IndexedDelegation.objects.all().delete()
    assert inbox(client, context["engineer"]) == []

    call_command("reindex_safety_files", owner=context["admin"].email, stdout=StringIO())
    assert inbox(client, context["engineer"]) == ["MIT-001"]

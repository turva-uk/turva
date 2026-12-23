"""ADR 0018: the accountable CSO records when a workshop was held; anyone who may read the file sees it."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from app.api.tests.test_organisations import adopt, appoint, team_context
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.safetyfiles.access import accountable_person, can_record_workshop

pytestmark = pytest.mark.django_db

__all__ = ["team_context"]


def url(safety_file) -> str:
    return reverse("v1:safety-file-workshops", kwargs={"slug": safety_file.slug})


def post(client, safety_file, **values):
    body = {"expected_head": safety_file.repository().head_sha, **values}
    return client.post(url(safety_file), body, content_type="application/json")


@pytest.fixture
def adopted(team_context):
    adopt(team_context)
    return team_context


def yesterday() -> str:
    return (timezone.localdate() - timedelta(days=1)).isoformat()


class TestReading:
    def test_the_accountable_cso_sees_none_recorded_and_may_record(self, client, adopted) -> None:
        client.force_login(adopted["owner"])

        body = client.get(url(adopted["file"])).json()

        assert body["latest"] is None
        assert body["workshops"] == []
        assert body["can_record"] is True

    def test_a_collaborator_sees_them_but_may_not_record(self, client, adopted) -> None:
        client.force_login(adopted["colleague"])

        response = client.get(url(adopted["file"]))

        assert response.status_code == 200
        assert response.json()["can_record"] is False

    def test_someone_who_cannot_read_the_file_is_told_nothing(self, client, adopted) -> None:
        client.force_login(make_user("outsider@example.org"))

        assert client.get(url(adopted["file"])).status_code == 404


class TestRecording:
    def test_the_accountable_cso_records_one_in_an_attributed_commit(self, client, adopted) -> None:
        client.force_login(adopted["owner"])
        due_by = (timezone.localdate() + timedelta(days=180)).isoformat()

        response = post(client, adopted["file"], held_on=yesterday(), next_due_by=due_by)

        assert response.status_code == 200
        latest = response.json()["latest"]
        assert latest["held_on"] == yesterday()
        assert latest["next_due_by"] == due_by
        assert latest["recorded_by_name"] == adopted["owner"].get_full_name()
        repository = adopted["file"].repository()
        assert repository.history()[0].author_email == adopted["owner"].email
        assert response.json()["head_sha"] == repository.head_sha

    def test_the_due_date_may_be_left_out(self, client, adopted) -> None:
        client.force_login(adopted["owner"])

        response = post(client, adopted["file"], held_on=yesterday())

        assert response.status_code == 200
        assert response.json()["latest"]["next_due_by"] is None

    def test_a_version_1_files_owner_records_one(self, client, db) -> None:
        owner = make_user("owner@riverbank.example.nhs.uk")
        safety_file = a_safety_file(owner)
        client.force_login(owner)

        assert post(client, safety_file, held_on=yesterday()).status_code == 200

    def test_a_collaborator_is_refused(self, client, adopted) -> None:
        client.force_login(adopted["colleague"])
        head = adopted["file"].repository().head_sha

        response = post(client, adopted["file"], held_on=yesterday())

        assert response.status_code == 403
        assert adopted["file"].repository().head_sha == head

    def test_an_administrator_is_told_nothing(self, client, adopted) -> None:
        client.force_login(adopted["admin"])

        assert post(client, adopted["file"], held_on=yesterday()).status_code == 404

    def test_a_workshop_not_yet_held_is_refused(self, client, adopted) -> None:
        client.force_login(adopted["owner"])
        tomorrow = (timezone.localdate() + timedelta(days=1)).isoformat()

        response = post(client, adopted["file"], held_on=tomorrow)

        assert response.status_code == 400
        assert "held_on" in response.json()

    def test_a_due_date_on_or_before_the_date_held_is_refused(self, client, adopted) -> None:
        client.force_login(adopted["owner"])

        response = post(client, adopted["file"], held_on=yesterday(), next_due_by=yesterday())

        assert response.status_code == 400
        assert "next_due_by" in response.json()

    def test_a_stale_version_records_nothing(self, client, adopted) -> None:
        client.force_login(adopted["owner"])
        opened = adopted["file"].repository().head_sha
        post(client, adopted["file"], held_on=yesterday())

        response = client.post(
            url(adopted["file"]),
            {"expected_head": opened, "held_on": date(2026, 1, 5).isoformat()},
            content_type="application/json",
        )

        assert response.status_code == 409
        assert len(adopted["file"].repository().workshops().workshops) == 1

    def test_a_field_the_record_does_not_hold_is_refused(self, client, adopted) -> None:
        client.force_login(adopted["owner"])

        response = post(client, adopted["file"], held_on=yesterday(), attendees=["A person"])

        assert response.status_code == 400
        assert "attendees" in response.json()


class TestWhoMayRecord:
    """Only the person reminders go to may record, and a check that cannot find them denies."""

    def decide(self, context) -> tuple[object, bool]:
        safety_file = context["file"]
        safety_file.refresh_from_db()
        repository = safety_file.repository()
        owner = type(context["owner"]).objects.get(pk=context["owner"].pk)

        return (
            accountable_person(safety_file, repository),
            can_record_workshop(safety_file, owner, repository),
        )

    def test_the_accountable_cso_may_record(self, adopted) -> None:
        person, may_record = self.decide(adopted)

        assert person == adopted["owner"]
        assert may_record is True

    def test_nobody_may_once_their_appointment_ended(self, adopted) -> None:
        appoint(adopted["organisation"], adopted["admin"], adopted["members"][0], is_cso=False)

        assert self.decide(adopted) == (None, False)

    def test_nobody_may_once_they_left_the_organisation(self, adopted) -> None:
        appoint(
            adopted["organisation"],
            adopted["admin"],
            adopted["members"][0],
            active=False,
            is_cso=False,
        )

        assert self.decide(adopted) == (None, False)

    @pytest.mark.parametrize("field", ["is_active", "is_verified"])
    def test_nobody_may_with_an_inactive_or_unverified_account(self, adopted, field) -> None:
        type(adopted["owner"]).objects.filter(pk=adopted["owner"].pk).update(**{field: False})

        assert self.decide(adopted) == (None, False)

    def test_a_deactivated_version_1_owner_may_not(self, db) -> None:
        owner = make_user("owner@riverbank.example.nhs.uk")
        safety_file = a_safety_file(owner)
        type(owner).objects.filter(pk=owner.pk).update(is_active=False)
        owner.refresh_from_db()
        repository = safety_file.repository()

        assert accountable_person(safety_file, repository) is None
        assert can_record_workshop(safety_file, owner, repository) is False

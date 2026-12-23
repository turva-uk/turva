"""ADR 0019: the accountable CSO records a workshop; its minutes are written by anyone who may edit the file."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from django.urls import reverse
from django.utils import timezone

from app.api.tests.parts import kept, written
from app.api.tests.test_organisations import adopt, appoint, team_context
from app.api.tests.test_safety_files import a_safety_file, an_older_file, make_user
from app.safetyfiles.access import accountable_person, can_record_workshop
from app.safetyfiles.models import Visibility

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

    def test_a_due_date_exactly_2_years_on_is_recorded(self, client, adopted) -> None:
        client.force_login(adopted["owner"])

        response = post(client, adopted["file"], held_on="2026-01-05", next_due_by="2028-01-05")

        assert response.status_code == 200
        assert response.json()["latest"]["next_due_by"] == "2028-01-05"

    def test_a_due_date_more_than_2_years_on_is_refused_and_nothing_committed(
        self, client, adopted
    ) -> None:
        client.force_login(adopted["owner"])
        head = adopted["file"].repository().head_sha

        response = post(client, adopted["file"], held_on="2026-01-05", next_due_by="2028-01-06")

        assert response.status_code == 400
        assert response.json()["next_due_by"] == [
            "The next workshop must be due within 2 years of the date this one was held."
        ]
        assert adopted["file"].repository().head_sha == head

    def test_a_workshop_held_on_29_february_is_due_by_28_february_at_the_latest(
        self, client, adopted
    ) -> None:
        client.force_login(adopted["owner"])

        refused = post(client, adopted["file"], held_on="2024-02-29", next_due_by="2026-03-01")
        recorded = post(client, adopted["file"], held_on="2024-02-29", next_due_by="2026-02-28")

        assert refused.status_code == 400
        assert "next_due_by" in refused.json()
        assert recorded.status_code == 200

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

        response = post(client, adopted["file"], held_on=yesterday(), recording="meeting.mp4")

        assert response.status_code == 400
        assert "recording" in response.json()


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


def minutes_url(safety_file, number: int) -> str:
    return reverse(
        "v1:safety-file-workshop-minutes", kwargs={"slug": safety_file.slug, "number": number}
    )


def put_minutes(client, safety_file, number: int, entries: list, expected_head: str | None = None):
    body = {"expected_head": expected_head or safety_file.repository().head_sha, "entries": entries}
    return client.put(minutes_url(safety_file, number), body, content_type="application/json")


@pytest.fixture
def recorded(client, adopted):
    """A team file with one workshop, recorded by its accountable CSO."""
    client.force_login(adopted["owner"])
    post(client, adopted["file"], held_on=yesterday())
    client.logout()
    return adopted


class TestTheDetails:
    def test_the_accountable_cso_records_a_title_reason_and_attendees(
        self, client, adopted
    ) -> None:
        client.force_login(adopted["owner"])

        response = post(
            client,
            adopted["file"],
            held_on=yesterday(),
            title="Go-live hazard workshop",
            reason="other",
            reason_other="New ward opening",
            attendees=["Fictional Anita Patel", "Fictional Visitor"],
        )

        assert response.status_code == 200
        latest = response.json()["latest"]
        assert latest["number"] == 1
        assert latest["title"] == "Go-live hazard workshop"
        assert latest["reason"] == "other"
        assert latest["reason_other"] == "New ward opening"
        assert latest["attendees"] == ["Fictional Anita Patel", "Fictional Visitor"]
        assert latest["has_minutes"] is False
        assert adopted["file"].repository().workshops().latest.title == "Go-live hazard workshop"

    def test_with_the_day_alone_the_details_are_empty(self, client, adopted) -> None:
        client.force_login(adopted["owner"])

        latest = post(client, adopted["file"], held_on=yesterday()).json()["latest"]

        assert (latest["title"], latest["reason"], latest["reason_other"], latest["attendees"]) == (
            None,
            None,
            None,
            [],
        )

    @pytest.mark.parametrize(
        ("details", "field"),
        [
            ({"title": "x" * 121}, "title"),
            ({"reason": "because"}, "reason"),
            ({"reason": "other"}, "reason_other"),
            ({"reason": "regular_review", "reason_other": "Annual"}, "reason_other"),
            ({"attendees": ["x" * 201]}, "attendees"),
            ({"attendees": [f"Person {n}" for n in range(51)]}, "attendees"),
            ({"attendees": ["Sam", "Sam"]}, "attendees"),
        ],
    )
    def test_a_detail_over_its_limit_or_unknown_is_refused(
        self, client, adopted, details, field
    ) -> None:
        client.force_login(adopted["owner"])
        head = adopted["file"].repository().head_sha

        response = post(client, adopted["file"], held_on=yesterday(), **details)

        assert response.status_code == 400
        assert field in response.json()
        assert adopted["file"].repository().head_sha == head

    def test_a_collaborator_still_may_not_record(self, client, adopted) -> None:
        client.force_login(adopted["colleague"])

        response = post(client, adopted["file"], held_on=yesterday(), title="Theirs")

        assert response.status_code == 403

    def test_the_person_who_records_is_offered_the_members_names(self, client, adopted) -> None:
        client.force_login(adopted["owner"])

        names = client.get(url(adopted["file"])).json()["attendee_names"]

        # Every member in the fixture is called Anita Patel, so one name.
        assert names == [adopted["owner"].get_full_name()]

    def test_a_reader_is_offered_no_names(self, client, adopted) -> None:
        client.force_login(adopted["colleague"])

        assert client.get(url(adopted["file"])).json()["attendee_names"] == []

    def test_the_person_who_records_is_given_empty_minutes_to_write_and_a_reader_none(
        self, client, adopted
    ) -> None:
        client.force_login(adopted["owner"])
        assert client.get(url(adopted["file"])).json()["new_minutes"]["blocks"] == []

        client.force_login(adopted["colleague"])
        assert client.get(url(adopted["file"])).json()["new_minutes"] is None

    def test_minutes_given_with_the_workshop_are_written_in_the_same_commit(
        self, client, adopted
    ) -> None:
        client.force_login(adopted["owner"])
        before = len(adopted["file"].repository().history())

        response = post(
            client,
            adopted["file"],
            held_on=yesterday(),
            minutes=[written("# Minutes\n"), written("Two hazards found.\n")],
        )

        assert response.status_code == 200, response.content
        assert response.json()["latest"]["has_minutes"] is True
        repository = adopted["file"].repository()
        assert len(repository.history()) == before + 1
        assert repository.workshop_minutes(1) == "# Minutes\n\nTwo hazards found.\n"

    def test_no_parts_writes_no_minutes(self, client, adopted) -> None:
        client.force_login(adopted["owner"])

        response = post(client, adopted["file"], held_on=yesterday(), minutes=[])

        assert response.status_code == 200, response.content
        assert response.json()["latest"]["has_minutes"] is False
        assert adopted["file"].repository().workshop_minutes(1) is None

    def test_minutes_that_cannot_be_proven_record_nothing(self, client, adopted) -> None:
        client.force_login(adopted["owner"])
        head = adopted["file"].repository().head_sha

        response = post(
            client, adopted["file"], held_on=yesterday(), minutes=[{"kept": 0, "hash": "0" * 64}]
        )

        assert response.status_code == 422
        assert response.json()["detail"].startswith("Nothing was saved")
        assert adopted["file"].repository().head_sha == head
        assert adopted["file"].repository().workshops().workshops == ()

    def test_a_file_without_an_organisation_offers_no_names(self, client, db) -> None:
        owner = make_user("owner@riverbank.example.nhs.uk")
        safety_file = an_older_file(owner)
        client.force_login(owner)

        assert client.get(url(safety_file)).json()["can_record"] is True

        assert client.get(url(safety_file)).json()["attendee_names"] == []


class TestTheMinutes:
    def test_a_workshop_has_none_until_written_and_an_editor_opens_them_empty(
        self, client, recorded
    ) -> None:
        client.force_login(recorded["owner"])

        body = client.get(minutes_url(recorded["file"], 1)).json()

        assert body["reading"] is None
        assert body["safety_file"] == {
            "name": recorded["file"].name,
            "slug": recorded["file"].slug,
        }
        assert body["workshop"]["number"] == 1
        assert body["can_edit"] is True
        assert body["editing"]["blocks"] == []

    def test_a_collaborator_writes_them_in_an_attributed_commit(self, client, recorded) -> None:
        client.force_login(recorded["colleague"])

        response = put_minutes(
            client, recorded["file"], 1, [written("# Minutes\n"), written("Two hazards found.\n")]
        )

        assert response.status_code == 200, response.content
        body = response.json()
        assert body["reading"]["available"] is True
        assert body["workshop"]["has_minutes"] is True
        repository = recorded["file"].repository()
        assert repository.workshop_minutes(1) == "# Minutes\n\nTwo hazards found.\n"
        assert repository.history()[0].author_email == recorded["colleague"].email
        assert body["head_sha"] == repository.head_sha
        listed = client.get(url(recorded["file"])).json()["workshops"]
        assert listed[0]["has_minutes"] is True

    def test_a_part_left_alone_is_kept_from_git_and_another_changed(self, client, recorded) -> None:
        client.force_login(recorded["owner"])
        put_minutes(
            client, recorded["file"], 1, [written("# Minutes\n"), written("First draft.\n")]
        )
        first, _ = client.get(minutes_url(recorded["file"], 1)).json()["editing"]["blocks"]

        response = put_minutes(client, recorded["file"], 1, [kept(first), written("Corrected.\n")])

        assert response.status_code == 200, response.content
        assert recorded["file"].repository().workshop_minutes(1) == "# Minutes\n\nCorrected.\n"

    def test_somebody_saving_first_is_a_conflict(self, client, recorded) -> None:
        client.force_login(recorded["owner"])
        opened = recorded["file"].repository().head_sha
        put_minutes(client, recorded["file"], 1, [written("First.\n")])

        response = put_minutes(
            client, recorded["file"], 1, [written("Second.\n")], expected_head=opened
        )

        assert response.status_code == 409
        assert recorded["file"].repository().workshop_minutes(1) == "First.\n"

    def test_a_kept_part_that_does_not_match_git_saves_nothing(self, client, recorded) -> None:
        client.force_login(recorded["owner"])
        put_minutes(client, recorded["file"], 1, [written("First.\n")])
        before = recorded["file"].repository().head_sha

        response = put_minutes(client, recorded["file"], 1, [{"kept": 0, "hash": "0" * 64}])

        assert response.status_code == 422
        assert response.json()["detail"].startswith("Nothing was saved")
        assert recorded["file"].repository().head_sha == before

    def test_a_reader_who_may_not_edit_sees_them_but_is_refused(self, client, recorded) -> None:
        client.force_login(recorded["owner"])
        put_minutes(client, recorded["file"], 1, [written("Minutes.\n")])
        recorded["file"].visibility = Visibility.PUBLIC
        recorded["file"].save(update_fields=["visibility"])
        client.force_login(recorded["unnamed"])
        head = recorded["file"].repository().head_sha

        body = client.get(minutes_url(recorded["file"], 1)).json()

        assert body["can_edit"] is False
        assert body["editing"] is None
        assert body["reading"]["available"] is True
        assert (
            put_minutes(client, recorded["file"], 1, [written("Not theirs.\n")]).status_code == 403
        )
        assert recorded["file"].repository().head_sha == head

    def test_someone_outside_the_file_is_told_nothing(self, client, recorded) -> None:
        client.force_login(make_user("outsider@example.org"))

        assert client.get(minutes_url(recorded["file"], 1)).status_code == 404
        assert put_minutes(client, recorded["file"], 1, [written("Nope.\n")]).status_code == 404

    @pytest.mark.parametrize("number", [0, 2])
    def test_a_workshop_that_is_not_recorded_is_not_found(self, client, recorded, number) -> None:
        client.force_login(recorded["owner"])

        assert client.get(minutes_url(recorded["file"], number)).status_code == 404
        response = put_minutes(client, recorded["file"], number, [written("Minutes.\n")])
        assert response.status_code == 404

    def test_empty_minutes_are_refused(self, client, recorded) -> None:
        client.force_login(recorded["owner"])

        response = put_minutes(client, recorded["file"], 1, [])

        assert response.status_code == 400
        assert recorded["file"].repository().workshop_minutes(1) is None

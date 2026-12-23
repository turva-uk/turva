"""ADR 0018: a safety file records when workshops were held, and only that."""

from __future__ import annotations

from datetime import date
from uuid import uuid4

import pytest
import yaml

from safety_file import Author, SafetyFileRepository, git
from safety_file.delegation import Actor
from safety_file.errors import StaleVersionError, ValidationError
from safety_file.repository import WORKSHOPS_PATH
from safety_file.tests.test_confidentiality import team
from safety_file.workshops import Workshop, Workshops

RECORDER = Actor(
    user_id=str(uuid4()), name="Fictional Anita Patel", email="anita@riverbank.example.nhs.uk"
)


def workshop(held_on: date, next_due_by: date | None = None) -> Workshop:
    return Workshop(
        held_on=held_on,
        next_due_by=next_due_by,
        recorded_by=RECORDER,
        recorded_at="2026-12-23T10:00:00+00:00",
    )


class TestTheRecord:
    def test_a_file_that_has_never_recorded_one_has_none(self, repo: SafetyFileRepository) -> None:
        assert repo.workshops() == Workshops()
        assert repo.workshops().latest is None

    def test_recording_one_is_one_attributed_commit(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        before = repo.head_sha

        repo.record_workshop(workshop(date(2026, 12, 21), date(2027, 6, 1)), author)

        changed = git.run(["diff", "--name-only", before, "HEAD"], cwd=repo.root).split()
        assert changed == [WORKSHOPS_PATH.as_posix()]
        assert repo.history()[0].author_email == author.email
        assert repo.history()[0].subject == "feat(workshops): record a workshop held on 2026-12-21"
        assert repo.workshops().latest == workshop(date(2026, 12, 21), date(2027, 6, 1))
        assert repo.validate() == []

    def test_it_holds_only_the_dates_and_who_recorded_them(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)

        written = yaml.safe_load((repo.root / WORKSHOPS_PATH).read_text(encoding="utf-8"))

        assert written == {
            "workshops": [
                {
                    "held_on": "2026-12-21",
                    "next_due_by": None,
                    "recorded_by": RECORDER.to_dict(),
                    "recorded_at": "2026-12-23T10:00:00+00:00",
                }
            ]
        }

    def test_a_second_entry_appends_and_the_latest_counts(
        self, repo: SafetyFileRepository, author: Author, other_author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)

        # A correction: an earlier date, recorded later, is the one that counts.
        repo.record_workshop(workshop(date(2026, 12, 14), date(2027, 3, 1)), other_author)

        recorded = repo.workshops()
        assert [value.held_on for value in recorded.workshops] == [
            date(2026, 12, 21),
            date(2026, 12, 14),
        ]
        assert recorded.latest == workshop(date(2026, 12, 14), date(2027, 3, 1))
        assert repo.history()[0].author_email == other_author.email

    def test_a_team_file_records_them_too(self, repo: SafetyFileRepository, author: Author) -> None:
        repo.save_team(team(), author)

        repo.record_workshop(workshop(date(2026, 12, 21)), author)

        assert repo.workshops().latest == workshop(date(2026, 12, 21))

    def test_a_stale_version_records_nothing(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        opened = repo.head_sha
        repo.record_workshop(workshop(date(2026, 12, 14)), author)
        head = repo.head_sha

        with pytest.raises(StaleVersionError), repo.edit(expected_head=opened):
            repo.record_workshop(workshop(date(2026, 12, 21)), author)

        assert repo.head_sha == head


class TestWhatIsRefused:
    def test_a_due_date_on_or_before_the_date_held(self) -> None:
        with pytest.raises(ValidationError, match="due after"):
            workshop(date(2026, 12, 21), date(2026, 12, 21))
        with pytest.raises(ValidationError, match="due after"):
            workshop(date(2026, 12, 21), date(2026, 12, 20))

    def test_fields_the_record_does_not_hold(self) -> None:
        data = {**workshop(date(2026, 12, 21)).to_dict(), "attendees": ["Fictional Person"]}

        with pytest.raises(ValidationError, match="must contain exactly"):
            Workshop.from_dict(data)

    def test_a_date_that_is_not_a_date(self) -> None:
        data = {**workshop(date(2026, 12, 21)).to_dict(), "held_on": "21 December"}

        with pytest.raises(ValidationError, match="must be a date"):
            Workshop.from_dict(data)

    def test_a_recorded_time_without_its_zone(self) -> None:
        with pytest.raises(ValidationError, match="time zone"):
            Workshop(
                held_on=date(2026, 12, 21),
                next_due_by=None,
                recorded_by=RECORDER,
                recorded_at="2026-12-23T10:00:00",
            )

    def test_a_committed_entry_changed_by_hand(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)
        path = repo.root / WORKSHOPS_PATH
        changed = Workshops((workshop(date(2026, 11, 1)),))
        path.write_text(yaml.safe_dump(changed.to_dict(), sort_keys=False), encoding="utf-8")
        git.commit_all(repo.root, "chore: change a workshop by hand", author=author)

        assert repo.validate() == [
            ".turva/workshops.yaml changed an earlier workshop; workshops only append"
        ]
        with pytest.raises(ValidationError, match="does not validate"):
            repo.record_workshop(workshop(date(2026, 12, 22)), author)

    def test_a_committed_record_removed_by_hand(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)
        (repo.root / WORKSHOPS_PATH).unlink()
        git.commit_all(repo.root, "chore: remove the workshops by hand", author=author)

        assert repo.validate() == [".turva/workshops.yaml was removed; workshops only append"]


def test_the_first_commit_is_the_one_that_created_the_file(
    repo: SafetyFileRepository, author: Author
) -> None:
    created = repo.history(limit=None)[-1]
    repo.record_workshop(workshop(date(2026, 12, 21)), author)

    assert repo.first_commit() == created

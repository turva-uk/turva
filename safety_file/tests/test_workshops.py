"""ADR 0019: a safety file records when workshops were held, what they were and their minutes."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import uuid4

import pytest
import yaml

from safety_file import Author, SafetyFileRepository, git
from safety_file.delegation import Actor
from safety_file.errors import StaleVersionError, ValidationError
from safety_file.repository import WORKSHOP_MINUTES_DIR, WORKSHOPS_PATH
from safety_file.tests.test_confidentiality import team
from safety_file.workshops import MINUTES_LIMIT, Workshop, Workshops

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
        data = {**workshop(date(2026, 12, 21)).to_dict(), "recording": "meeting.mp4"}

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


def detailed(**details: Any) -> Workshop:
    return Workshop(
        held_on=date(2026, 12, 21),
        next_due_by=None,
        recorded_by=RECORDER,
        recorded_at="2026-12-23T10:00:00+00:00",
        **details,
    )


class TestTheDetails:
    def test_a_title_reason_and_attendees_are_written_and_read_back(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        given = detailed(
            title="Go-live hazard workshop",
            reason="first_deployment",
            attendees=("Fictional Anita Patel", "Fictional Sam Okafor"),
        )

        repo.record_workshop(given, author)

        assert repo.workshops().latest == given
        written = yaml.safe_load((repo.root / WORKSHOPS_PATH).read_text(encoding="utf-8"))
        assert written["workshops"][0]["attendees"] == [
            "Fictional Anita Patel",
            "Fictional Sam Okafor",
        ]
        assert repo.validate() == []

    def test_an_entry_without_them_is_written_back_unchanged(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        # An entry from before the details existed must still read as unchanged,
        # or the append-only check would refuse the next one.
        repo.record_workshop(workshop(date(2026, 12, 14)), author)

        repo.record_workshop(detailed(title="Follow-up"), author)

        written = yaml.safe_load((repo.root / WORKSHOPS_PATH).read_text(encoding="utf-8"))
        assert set(written["workshops"][0]) == {
            "held_on",
            "next_due_by",
            "recorded_by",
            "recorded_at",
        }
        assert repo.validate() == []

    def test_other_needs_the_reason_in_words(self) -> None:
        assert detailed(reason="other", reason_other="New ward opening").reason_other == (
            "New ward opening"
        )
        with pytest.raises(ValidationError, match="reason in words"):
            detailed(reason="other")
        with pytest.raises(ValidationError, match="only when the reason is other"):
            detailed(reason="regular_review", reason_other="Annual")

    @pytest.mark.parametrize(
        ("details", "message"),
        [
            ({"title": " "}, "non-empty"),
            ({"title": "x" * 121}, "at most 120"),
            ({"title": "Two\nlines"}, "one line"),
            ({"reason": "because"}, "must be one of"),
            ({"reason": "other", "reason_other": "x" * 121}, "at most 120"),
            ({"attendees": ("",)}, "non-empty"),
            ({"attendees": ("x" * 201,)}, "at most 200"),
            ({"attendees": tuple(f"Person {n}" for n in range(51))}, "at most 50"),
            ({"attendees": ("Sam", "Sam")}, "each attendee once"),
        ],
    )
    def test_what_is_refused(self, details: dict[str, object], message: str) -> None:
        with pytest.raises(ValidationError, match=message):
            detailed(**details)

    def test_the_longest_allowed_are_kept(self) -> None:
        given = detailed(
            title="x" * 120,
            reason="other",
            reason_other="y" * 120,
            attendees=tuple(f"{n:03d}" + "z" * 197 for n in range(50)),
        )

        assert Workshop.from_dict(given.to_dict()) == given

    @pytest.mark.parametrize(
        "extra",
        [{"title": None}, {"attendees": []}, {"attendees": "Sam"}],
    )
    def test_a_detail_written_by_hand_as_empty_or_the_wrong_shape(
        self, extra: dict[str, object]
    ) -> None:
        with pytest.raises(ValidationError):
            Workshop.from_dict({**workshop(date(2026, 12, 21)).to_dict(), **extra})


class TestTheMinutes:
    def test_a_workshop_has_none_until_they_are_written(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)

        assert repo.workshop_minutes(1) is None

    def test_writing_them_is_one_attributed_commit_of_one_file(
        self, repo: SafetyFileRepository, author: Author, other_author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)
        before = repo.head_sha

        repo.save_workshop_minutes(1, "# Minutes\n\nThree hazards found.\n", other_author)

        changed = git.run(["diff", "--name-only", before, "HEAD"], cwd=repo.root).split()
        assert changed == [(WORKSHOP_MINUTES_DIR / "1.md").as_posix()]
        assert repo.history()[0].author_email == other_author.email
        assert repo.history()[0].subject == "docs(workshops): write the minutes of workshop 1"
        assert repo.workshop_minutes(1) == "# Minutes\n\nThree hazards found.\n"
        assert repo.validate() == []

    def test_recording_a_workshop_with_minutes_writes_both_in_one_commit(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 14)), author)
        before = repo.head_sha

        repo.record_workshop(workshop(date(2026, 12, 21)), author, "# Minutes\n\nTwo hazards.\n")

        changed = git.run(["diff", "--name-only", before, "HEAD"], cwd=repo.root).split()
        assert sorted(changed) == sorted(
            [WORKSHOPS_PATH.as_posix(), (WORKSHOP_MINUTES_DIR / "2.md").as_posix()]
        )
        assert git.run(["rev-parse", "HEAD~1"], cwd=repo.root).strip() == before
        assert repo.workshop_minutes(2) == "# Minutes\n\nTwo hazards.\n"
        assert repo.workshop_minutes(1) is None
        assert repo.validate() == []

    @pytest.mark.parametrize("minutes", [" \n", "x" * (MINUTES_LIMIT + 1)])
    def test_recording_with_empty_or_too_long_minutes_records_nothing(
        self, repo: SafetyFileRepository, author: Author, minutes: str
    ) -> None:
        head = repo.head_sha

        with pytest.raises(ValidationError):
            repo.record_workshop(workshop(date(2026, 12, 21)), author, minutes)

        assert repo.head_sha == head
        assert repo.workshops() == Workshops()

    def test_they_can_be_edited_and_the_history_keeps_both(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)
        repo.save_workshop_minutes(1, "First draft.\n", author)

        repo.save_workshop_minutes(1, "Corrected.\n", author)

        assert repo.workshop_minutes(1) == "Corrected.\n"
        assert [entry.subject for entry in repo.history()[:2]] == [
            "docs(workshops): write the minutes of workshop 1",
            "docs(workshops): write the minutes of workshop 1",
        ]

    def test_saving_the_same_minutes_again_makes_no_commit(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)
        repo.save_workshop_minutes(1, "Minutes.\n", author)
        head = repo.head_sha

        assert repo.save_workshop_minutes(1, "Minutes.\n", author) is None
        assert repo.head_sha == head

    @pytest.mark.parametrize("number", [0, 2, -1])
    def test_only_a_recorded_workshop_has_minutes(
        self, repo: SafetyFileRepository, author: Author, number: int
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)
        head = repo.head_sha

        with pytest.raises(ValidationError, match="No workshop"):
            repo.save_workshop_minutes(number, "Minutes.\n", author)

        assert repo.head_sha == head

    @pytest.mark.parametrize(
        ("minutes", "message"),
        [(" \n", "must not be empty"), ("x" * (MINUTES_LIMIT + 1), "at most")],
    )
    def test_empty_or_too_long_minutes_are_refused(
        self, repo: SafetyFileRepository, author: Author, minutes: str, message: str
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)

        with pytest.raises(ValidationError, match=message):
            repo.save_workshop_minutes(1, minutes, author)

    def test_a_stale_version_writes_nothing(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)
        opened = repo.head_sha
        repo.save_workshop_minutes(1, "First.\n", author)
        head = repo.head_sha

        with pytest.raises(StaleVersionError), repo.edit(expected_head=opened):
            repo.save_workshop_minutes(1, "Second.\n", author)

        assert repo.head_sha == head
        assert repo.workshop_minutes(1) == "First.\n"

    @pytest.mark.parametrize(
        ("name", "problem"),
        [
            ("2.md", "has no workshop recorded"),
            ("01.md", "is not named for a workshop"),
            ("notes.txt", "is not named for a workshop"),
        ],
    )
    def test_a_minutes_file_added_by_hand_for_no_workshop(
        self, repo: SafetyFileRepository, author: Author, name: str, problem: str
    ) -> None:
        repo.record_workshop(workshop(date(2026, 12, 21)), author)
        (repo.root / WORKSHOP_MINUTES_DIR).mkdir(parents=True)
        (repo.root / WORKSHOP_MINUTES_DIR / name).write_text("Minutes.\n", encoding="utf-8")
        git.commit_all(repo.root, "chore: add minutes by hand", author=author)

        assert repo.validate() == [f"{WORKSHOP_MINUTES_DIR}/{name} {problem}"]

"""ADR 0019: the accountable CSO is reminded to arrange a workshop, once a week, until one is recorded.

TH-005: each send rechecks the person against the file as read then, so a
reminder never reaches someone who has lost access. TH-011: the email asks
for a workshop and claims nothing about one.
"""

from __future__ import annotations

import os
import signal
import smtplib
from datetime import date, datetime, time, timedelta
from io import StringIO
from zoneinfo import ZoneInfo

import pytest
from django.core import mail
from django.core.management import call_command
from django.core.management.base import CommandError
from django.utils import timezone

from app.api.tests.test_hazard_writes import VALUES as HAZARD
from app.api.tests.test_organisations import adopt, appoint, team_context, team_values
from app.api.tests.test_safety_files import a_safety_file, make_user
from app.reminders import sending
from app.reminders.emails import SUBJECT
from app.reminders.models import ReminderKind, ReminderSent
from app.reminders.sending import send_due_reminders
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.teams import save_file_team
from app.safetyfiles.workshops import record_workshop

pytestmark = pytest.mark.django_db

__all__ = ["team_context"]

UK = ZoneInfo("Europe/London")


def created(safety_file: SafetyFile) -> datetime:
    return safety_file.repository().first_commit().committed_at


def days_after_creation(safety_file: SafetyFile, days: float) -> datetime:
    return created(safety_file) + timedelta(days=days)


def recipients() -> list[str]:
    return [address for message in mail.outbox for address in message.to]


@pytest.fixture
def adopted(team_context):
    adopt(team_context)
    return team_context


def record(context, held_on: date, next_due_by: date | None = None, actor=None) -> None:
    safety_file = context["file"]
    record_workshop(
        safety_file,
        actor or context["owner"],
        held_on=held_on,
        next_due_by=next_due_by,
        expected_head=safety_file.repository().head_sha,
    )


class TestWhenItIsDue:
    def test_nothing_before_30_days_then_one_to_the_accountable_cso(self, adopted) -> None:
        safety_file = adopted["file"]

        early = send_due_reminders(days_after_creation(safety_file, 29.9))
        due = send_due_reminders(days_after_creation(safety_file, 30))

        assert early.sent == 0
        assert due.sent == 1
        assert recipients() == [adopted["owner"].email]
        assert mail.outbox[0].subject == SUBJECT

    def test_a_version_1_files_owner_is_reminded(self, db) -> None:
        owner = make_user("owner@riverbank.example.nhs.uk")
        safety_file = a_safety_file(owner)

        send_due_reminders(days_after_creation(safety_file, 30))

        assert recipients() == [owner.email]

    def test_a_second_run_sends_nothing_and_a_week_later_sends_the_next(self, adopted) -> None:
        safety_file = adopted["file"]

        send_due_reminders(days_after_creation(safety_file, 30))
        again = send_due_reminders(days_after_creation(safety_file, 36.9))
        week = send_due_reminders(days_after_creation(safety_file, 37))

        assert again.sent == 0
        assert again.skipped == 1
        assert week.sent == 1
        assert len(mail.outbox) == 2
        assert list(
            ReminderSent.objects.filter(kind=ReminderKind.WORKSHOP).values_list("number", flat=True)
        ) == [0, 1]

    def test_weeks_missed_send_only_the_reminder_due_now(self, adopted) -> None:
        safety_file = adopted["file"]

        send_due_reminders(days_after_creation(safety_file, 60))

        assert len(mail.outbox) == 1
        assert ReminderSent.objects.get().number == 4

    def test_the_clock_comes_from_the_first_commit_and_survives_a_rebuilt_index(
        self, adopted
    ) -> None:
        safety_file = adopted["file"]
        SafetyFile.objects.filter(pk=safety_file.pk).update(created_at=timezone.now())

        call_command("reindex_safety_files", owner=adopted["admin"].email, stdout=StringIO())
        outcome = send_due_reminders(days_after_creation(safety_file, 30))

        assert outcome.sent == 1


class TestWhoIsTold:
    def test_never_a_collaborator_a_member_or_an_administrator(self, adopted) -> None:
        send_due_reminders(days_after_creation(adopted["file"], 30))

        assert recipients() == [adopted["owner"].email]
        assert adopted["colleague"].email not in recipients()
        assert adopted["admin"].email not in recipients()

    def test_an_accountable_cso_whose_appointment_ended_is_sent_nothing(self, adopted) -> None:
        owner_membership = adopted["members"][0]
        appoint(adopted["organisation"], adopted["admin"], owner_membership, is_cso=False)

        outcome = send_due_reminders(days_after_creation(adopted["file"], 30))

        assert mail.outbox == []
        assert outcome.skipped == 1
        assert ReminderSent.objects.count() == 0

    def test_an_accountable_cso_who_left_the_organisation_is_sent_nothing(self, adopted) -> None:
        owner_membership = adopted["members"][0]
        appoint(
            adopted["organisation"], adopted["admin"], owner_membership, active=False, is_cso=False
        )

        send_due_reminders(days_after_creation(adopted["file"], 30))

        assert mail.outbox == []

    def test_a_new_accountable_cso_is_reminded(self, adopted) -> None:
        safety_file = adopted["file"]
        send_due_reminders(days_after_creation(safety_file, 30))
        first, second, _ = adopted["members"]
        appoint(adopted["organisation"], adopted["admin"], first, is_cso=False)
        second.refresh_from_db()
        save_file_team(
            safety_file,
            adopted["admin"],
            **team_values(
                adopted,
                accountable_id=str(second.pk),
                collaborator_ids=[],
                expected_appointments={str(second.pk): str(second.cso_appointment)},
                reason="Replace an unavailable accountable CSO.",
            ),
        )

        send_due_reminders(days_after_creation(safety_file, 31))

        assert recipients() == [adopted["owner"].email, adopted["colleague"].email]


class TestTheEmail:
    def test_it_names_the_file_and_links_to_its_page_and_holds_no_safety_content(
        self, adopted, settings
    ) -> None:
        settings.FRONTEND_BASE_URL = "https://turva.example.org/"
        safety_file = adopted["file"]

        send_due_reminders(days_after_creation(safety_file, 30))

        body = mail.outbox[0].body
        assert safety_file.name in body
        assert f"https://turva.example.org/safety-files/{safety_file.slug}" in body
        assert "Turva does not hold workshops" in body
        assert HAZARD["title"] not in body
        assert "overdue" not in body


class TestRecordingAWorkshop:
    def test_one_with_no_due_date_stops_every_later_reminder(self, adopted) -> None:
        safety_file = adopted["file"]
        send_due_reminders(days_after_creation(safety_file, 30))

        record(adopted, timezone.localdate())
        outcome = send_due_reminders(days_after_creation(safety_file, 400))

        assert outcome.sent == 0
        assert len(mail.outbox) == 1

    def test_a_due_date_reminds_from_the_day_after_it(self, adopted) -> None:
        today = timezone.localdate()
        due_by = today + timedelta(days=7)
        record(adopted, today, due_by)
        day_after = datetime.combine(due_by + timedelta(days=1), time(), tzinfo=UK)

        on_the_day = send_due_reminders(day_after - timedelta(minutes=1))
        after = send_due_reminders(day_after)

        assert on_the_day.sent == 0
        assert after.sent == 1
        assert ReminderSent.objects.get().number == 0

    def test_a_later_workshop_ends_that_run(self, adopted) -> None:
        today = timezone.localdate()
        record(adopted, today - timedelta(days=10), today - timedelta(days=3))
        send_due_reminders(timezone.now())

        record(adopted, today)
        outcome = send_due_reminders(timezone.now() + timedelta(days=30))

        assert len(mail.outbox) == 1
        assert outcome.sent == 0


class TestFailures:
    def test_a_file_that_cannot_be_read_is_reported_and_the_others_are_still_sent(
        self, adopted
    ) -> None:
        broken = adopted["file"]
        owner = make_user("second.owner@riverbank.example.nhs.uk")
        other = a_safety_file(owner, name="A second fictional system")
        (broken.repository().root / ".turva" / "workshops.yaml").write_text(
            "workshops: [", encoding="utf-8"
        )

        outcome = send_due_reminders(max(days_after_creation(f, 30) for f in (broken, other)))

        assert [problem.split(":")[0] for problem in outcome.unreadable] == [broken.slug]
        assert recipients() == [owner.email]
        assert not outcome.ok

    def test_a_send_that_fails_leaves_no_claim_and_the_next_run_sends(
        self, adopted, monkeypatch
    ) -> None:
        safety_file = adopted["file"]
        working = sending.send_mail

        def refuse(*args: object, **kwargs: object) -> int:
            raise smtplib.SMTPServerDisconnected("fictional disconnection")

        monkeypatch.setattr(sending, "send_mail", refuse)
        failed = send_due_reminders(days_after_creation(safety_file, 30))
        monkeypatch.setattr(sending, "send_mail", working)
        retried = send_due_reminders(days_after_creation(safety_file, 30.1))

        assert failed.failed and not failed.ok
        assert retried.sent == 1
        assert ReminderSent.objects.get().sent_at is not None

    def test_a_claim_left_without_its_email_fails_the_run_and_is_never_resent(
        self, adopted
    ) -> None:
        safety_file = adopted["file"]
        due = days_after_creation(safety_file, 30)
        ReminderSent.objects.create(
            user=adopted["owner"],
            safety_file=safety_file,
            kind=ReminderKind.WORKSHOP,
            due_from=due,
            number=0,
            claimed_at=due,
        )

        outcome = send_due_reminders(due + timedelta(hours=2))

        assert outcome.sent == 0
        assert len(outcome.stuck) == 1
        assert mail.outbox == []


class TestStoppingEarly:
    """A deployment asks a run to stop: it finishes the send it is on, and the next run sends the rest."""

    def two_files(self, adopted) -> tuple[list[SafetyFile], datetime]:
        owner = make_user("second.owner@riverbank.example.nhs.uk")
        a_safety_file(owner, name="A second fictional system")
        files = list(SafetyFile.objects.order_by("slug"))
        due = max(days_after_creation(safety_file, 30) for safety_file in files)

        return files, due

    def test_asked_before_the_second_file_it_sends_the_first_and_leaves_the_second_due(
        self, adopted
    ) -> None:
        (first, second), due = self.two_files(adopted)
        asked: list[bool] = []

        def stopping() -> bool:
            checked = bool(asked)
            asked.append(True)
            return checked

        stopped = send_due_reminders(due, stopping=stopping)
        stopped_recipients = recipients()
        mail.outbox.clear()
        resumed = send_due_reminders(due + timedelta(hours=1))

        assert stopped.stopped and stopped.ok
        assert stopped.sent == 1
        assert stopped_recipients == [first.owner.email]
        assert resumed.sent == 1 and resumed.skipped == 1
        assert recipients() == [second.owner.email]

    def test_a_send_under_way_when_asked_is_finished_and_marked_sent(
        self, adopted, monkeypatch
    ) -> None:
        (first, second), due = self.two_files(adopted)
        asked: list[bool] = []
        working = sending.send_mail

        def asked_while_sending(*args: object, **kwargs: object) -> int:
            asked.append(True)
            return working(*args, **kwargs)

        monkeypatch.setattr(sending, "send_mail", asked_while_sending)
        outcome = send_due_reminders(due, stopping=lambda: bool(asked))

        assert outcome.stopped
        assert recipients() == [first.owner.email]
        assert ReminderSent.objects.get().sent_at is not None
        assert outcome.stuck == []


class TestTheCommand:
    def run(self, *args: str) -> str:
        out = StringIO()
        call_command("send_reminders", *args, stdout=out, stderr=StringIO())
        return out.getvalue()

    def test_with_reminders_off_it_sends_nothing(self, adopted, settings) -> None:
        settings.REMINDERS_ENABLED = False

        assert "Reminders are off" in self.run()
        assert mail.outbox == []

    def test_as_of_is_refused_with_debug_off(self, adopted, settings) -> None:
        settings.REMINDERS_ENABLED = True
        settings.DEBUG = False

        with pytest.raises(CommandError, match="only for development"):
            self.run("--as-of", "2030-01-01T09:00")

    def test_as_of_is_refused_when_email_goes_by_smtp(self, adopted, settings) -> None:
        settings.REMINDERS_ENABLED = True
        settings.DEBUG = True
        settings.MAILERS = {"default": {"BACKEND": "django.core.mail.backends.smtp.EmailBackend"}}

        with pytest.raises(CommandError, match="only for development"):
            self.run("--as-of", "2030-01-01T09:00")

    def test_as_of_runs_as_though_it_were_then(self, adopted, settings) -> None:
        settings.REMINDERS_ENABLED = True
        settings.DEBUG = True
        moment = days_after_creation(adopted["file"], 31).isoformat()

        assert "Sent 1" in self.run("--as-of", moment)
        assert recipients() == [adopted["owner"].email]

    def test_a_stuck_claim_fails_the_command(self, adopted, settings) -> None:
        settings.REMINDERS_ENABLED = True
        settings.DEBUG = True
        due = days_after_creation(adopted["file"], 30)
        ReminderSent.objects.create(
            user=adopted["owner"],
            safety_file=adopted["file"],
            kind=ReminderKind.WORKSHOP,
            due_from=due,
            number=0,
            claimed_at=due,
        )

        with pytest.raises(CommandError, match="1 claims may not have been sent"):
            self.run("--as-of", (due + timedelta(hours=2)).isoformat())

    def test_sigterm_stops_it_between_files_and_it_still_succeeds(
        self, adopted, settings, monkeypatch
    ) -> None:
        settings.REMINDERS_ENABLED = True
        owner = make_user("second.owner@riverbank.example.nhs.uk")
        a_safety_file(owner, name="A second fictional system")
        working = sending.send_mail
        before = signal.getsignal(signal.SIGTERM)

        def terminated_while_sending(*args: object, **kwargs: object) -> int:
            os.kill(os.getpid(), signal.SIGTERM)
            return working(*args, **kwargs)

        monkeypatch.setattr(sending, "send_mail", terminated_while_sending)
        monkeypatch.setattr(
            timezone,
            "now",
            lambda: max(days_after_creation(f, 30) for f in SafetyFile.objects.all()),
        )
        output = self.run()

        assert "Sent 1" in output
        assert "Stopped early when asked: the next run sends the rest." in output
        assert len(mail.outbox) == 1
        assert signal.getsignal(signal.SIGTERM) is before

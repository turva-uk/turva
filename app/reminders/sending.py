"""Send each workshop reminder that is due, once (ADR 0019).

Run every hour by `send_reminders`. Each safety file is read under a
snapshot and nothing is written to it, so sending never touches the audit
trail. The person is rechecked against the file as read in this run, so an
email never reaches someone who has lost access (TH-005).

A run asked to stop, as a deployment asks it, finishes the send it is on
and stops before the next safety file. The files it did not reach are
still due, so the next run sends them.

A send claims its `ReminderSent` row first, then sends, then marks it sent.
A send that fails clears its claim, so the next run tries again. A process
that dies after claiming leaves a claim with no `sent_at`: that reminder is
never sent twice, and the command reports the claim and fails, so the loss
shows in the job's status.
"""

from __future__ import annotations

import smtplib
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db import IntegrityError, transaction

from app.accounts.models import User
from app.reminders import workshop
from app.reminders.emails import workshop_reminder
from app.reminders.models import ReminderKind, ReminderSent
from app.safetyfiles.access import accountable_person
from app.safetyfiles.models import SafetyFile
from safety_file.errors import SafetyFileError

#: How long a claim may wait for its email before the command reports it.
CLAIM_GRACE = timedelta(hours=1)


@dataclass(frozen=True)
class Due:
    """One reminder due now, for one safety file."""

    safety_file: SafetyFile
    person: User | None
    due_from: datetime
    number: int


@dataclass
class Outcome:
    """What one run did, for the command to report."""

    sent: int = 0
    #: Already sent, or due with nobody who may be told.
    skipped: int = 0
    failed: list[str] = field(default_factory=list)
    unreadable: list[str] = field(default_factory=list)
    stuck: list[str] = field(default_factory=list)
    #: Asked to stop before every file was checked.
    stopped: bool = False

    @property
    def ok(self) -> bool:
        return not (self.failed or self.unreadable or self.stuck)


def due_workshop_reminder(safety_file: SafetyFile, now: datetime) -> Due | None:
    """The workshop reminder due now for one file, if any, and who it goes to.

    Raises:
        SafetyFileError: The file cannot be read, or is dirty.
        OSError: Its repository cannot be reached.
    """
    repository = safety_file.repository()

    with repository.snapshot():
        starts = workshop.due_from(repository)
        if starts is None:
            return None
        number = workshop.number_due(starts, now)
        if number is None:
            return None
        person = accountable_person(safety_file, repository)

    return Due(safety_file=safety_file, person=person, due_from=starts, number=number)


def _claim(due: Due, person: User, now: datetime) -> ReminderSent | None:
    """Claim the send, or None when it was claimed before."""
    try:
        with transaction.atomic():
            return ReminderSent.objects.create(
                user=person,
                safety_file=due.safety_file,
                kind=ReminderKind.WORKSHOP,
                due_from=due.due_from,
                number=due.number,
                claimed_at=now,
            )
    except IntegrityError:
        return None


def _send(due: Due, person: User, now: datetime, outcome: Outcome) -> None:
    claim = _claim(due, person, now)
    if claim is None:
        outcome.skipped += 1
        return

    email = workshop_reminder(due.safety_file, person)
    try:
        send_mail(email.subject, email.body, settings.DEFAULT_FROM_EMAIL, [person.email])
    except (smtplib.SMTPException, OSError) as exc:
        claim.delete()
        outcome.failed.append(f"{due.safety_file.slug}: {exc}")
        return

    claim.sent_at = now
    claim.save(update_fields=["sent_at"])
    outcome.sent += 1


def _stuck_claims(now: datetime) -> list[str]:
    """Claims older than the grace with no email recorded as sent."""
    claims = ReminderSent.objects.filter(
        sent_at__isnull=True, claimed_at__lt=now - CLAIM_GRACE
    ).select_related("safety_file")

    return [
        f"{claim.safety_file.slug}: reminder {claim.number} claimed at "
        f"{claim.claimed_at.isoformat()} may not have been sent"
        for claim in claims
    ]


def _never() -> bool:
    return False


def send_due_reminders(now: datetime, stopping: Callable[[], bool] = _never) -> Outcome:
    """Send every workshop reminder due at `now`, each at most once.

    Args:
        now: The moment the run is for.
        stopping: Whether the run has been asked to stop. It is asked before
            each safety file, never during a send.
    """
    outcome = Outcome()

    for safety_file in SafetyFile.objects.select_related("owner").order_by("slug"):
        if stopping():
            outcome.stopped = True
            break

        try:
            due = due_workshop_reminder(safety_file, now)
        except (SafetyFileError, OSError) as exc:
            outcome.unreadable.append(f"{safety_file.slug}: {exc}")
            continue

        if due is None:
            continue
        if due.person is None:
            outcome.skipped += 1
            continue
        _send(due, due.person, now, outcome)

    outcome.stuck = _stuck_claims(now)

    return outcome

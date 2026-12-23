"""Email each workshop reminder that is due (ADR 0019).

Run every hour, by the `reminders` service in Compose. See
`app/reminders/sending.py`. `REMINDERS_ENABLED` turns it on.
"""

from __future__ import annotations

import signal
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from types import FrameType

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError, CommandParser
from django.utils import timezone

from app.reminders.sending import send_due_reminders


def _moment(value: str) -> datetime:
    try:
        moment = datetime.fromisoformat(value)
    except ValueError:
        raise CommandError(f"--as-of must be an ISO date and time, not {value!r}") from None

    return timezone.make_aware(moment) if timezone.is_naive(moment) else moment


def _mail_stays_here() -> bool:
    """Whether email stays on this machine, so `--as-of` cannot reach anyone.

    Only the console and in-memory backends, the two `app/config/settings.py`
    names besides SMTP, and only with `DEBUG` on.
    """
    local = (settings.CONSOLE_MAIL_BACKEND, settings.MEMORY_MAIL_BACKEND)
    backend = settings.MAILERS.get("default", {}).get("BACKEND", "")

    return bool(settings.DEBUG) and backend in local


@contextmanager
def _asked_to_stop() -> Iterator[list[bool]]:
    """Note a `SIGTERM` instead of dying of it, while the run lasts.

    A deployment asks a run to stop with `SIGTERM` and waits for it, never
    killing it. The run is the container's first process, which ignores a
    signal it has no handler for, so without this it could not stop early.
    """
    asked: list[bool] = []

    def note(signum: int, frame: FrameType | None) -> None:
        asked.append(True)

    before = signal.signal(signal.SIGTERM, note)
    try:
        yield asked
    finally:
        signal.signal(signal.SIGTERM, before)


class Command(BaseCommand):
    help = "Email each workshop reminder that is due."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--as-of",
            help=(
                "Run as though it were this ISO date and time, to try the timing at once. "
                "Only with DEBUG on and email printed to the log."
            ),
        )

    def handle(self, *args: object, **options: object) -> None:
        as_of = options.get("as_of")
        if as_of is not None and not _mail_stays_here():
            raise CommandError(
                "--as-of is only for development: it needs DEBUG on and email printed to the log."
            )
        if not settings.REMINDERS_ENABLED:
            self.stdout.write("Reminders are off: set REMINDERS_ENABLED to send them.")
            return

        now = _moment(str(as_of)) if as_of is not None else timezone.now()
        with _asked_to_stop() as asked:
            outcome = send_due_reminders(now.astimezone(UTC), stopping=lambda: bool(asked))

        self.stdout.write(f"Sent {outcome.sent}, skipped {outcome.skipped}.")
        if outcome.stopped:
            self.stdout.write("Stopped early when asked: the next run sends the rest.")
        for problem in (*outcome.failed, *outcome.unreadable, *outcome.stuck):
            self.stderr.write(problem)
        if not outcome.ok:
            raise CommandError(
                f"{len(outcome.failed)} could not be sent, {len(outcome.unreadable)} safety files "
                f"could not be read and {len(outcome.stuck)} claims may not have been sent."
            )

"""When a workshop reminder is due (ADR 0019).

The latest workshop recorded in the safety file decides. With none, the first
reminder is due 30 days after the file was created. With one that gives a
date the next workshop is due by, reminders start the day after that date.
With one that gives none, no reminder is ever due again, until another is
recorded. Each run of reminders repeats once a week until it ends.
"""

from __future__ import annotations

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings

from safety_file import SafetyFileRepository

#: How long after a file is created its first workshop reminder is due.
FIRST_WORKSHOP_AFTER = timedelta(days=30)
#: How often a reminder is repeated until a workshop is recorded.
REPEAT_EVERY = timedelta(days=7)


def due_from(repository: SafetyFileRepository) -> datetime | None:
    """When the current run of workshop reminders became, or becomes, due.

    The file's creation comes from its first commit, not the index's
    `created_at`, which a rebuilt index would reset. A due-by date is a day
    in the UK, so the reminders start at midnight UK time on the day after.

    Returns:
        The moment, or None when no reminder is due at all.
    """
    latest = repository.workshops().latest
    if latest is None:
        return repository.first_commit().committed_at + FIRST_WORKSHOP_AFTER
    if latest.next_due_by is None:
        return None

    day_after = latest.next_due_by + timedelta(days=1)

    return datetime.combine(day_after, time(), tzinfo=ZoneInfo(settings.TIME_ZONE))


def number_due(starts: datetime, now: datetime) -> int | None:
    """Which reminder of a run is due at `now`: 0 for the first, then one a week.

    A run missed for a few weeks sends only the reminder due now, never the
    ones it missed.
    """
    if now < starts:
        return None

    return (now - starts) // REPEAT_EVERY

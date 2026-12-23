"""When a safety file's clinical safety workshops were held, kept in `.turva/workshops.yaml`.

ADR 0019. Turva does not host workshops: people hold them in a room or on a
call, and the hazards they find go in the hazard log. A safety file records
the date each workshop was held, and optionally the date the next one is due
by, so Turva knows when to remind the accountable CSO to arrange one. Each
may also give a title, the reason it was held and who attended, as the
DCB0129 and DCB0160 implementation guidance asks of a hazard workshop. Its
minutes are a document of their own, in `.turva/workshop-minutes/`, which
can be edited. No recording is kept.

An entry is never changed or removed. A wrong one is put right by recording
another, and the latest recorded entry is the one that counts.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any, Literal, Self, get_args

from .delegation import Actor, _moment
from .errors import ValidationError
from .team import _fields

#: Every entry has these.
FIELDS = {"held_on", "next_due_by", "recorded_by", "recorded_at"}

#: An entry may also have these. An entry written before they existed has
#: none, and is written back without them, so the append-only check still
#: finds it unchanged.
OPTIONAL_FIELDS = {"title", "reason", "reason_other", "attendees"}

#: Why a workshop was held: what the DCB0129 and DCB0160 guidance says
#: brings hazard identification round again.
Reason = Literal[
    "first_deployment", "change_or_upgrade", "after_an_incident", "regular_review", "other"
]
REASONS: tuple[Reason, ...] = get_args(Reason)

TITLE_LIMIT = 120
REASON_OTHER_LIMIT = 120
ATTENDEE_LIMIT = 200
ATTENDEES_LIMIT = 50
MINUTES_LIMIT = 20_000


def _short_text(value: object, label: str, limit: int) -> None:
    """Text with something in it, no longer than `limit` characters, on one line."""
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"{label} must be non-empty text")
    if len(value) > limit:
        raise ValidationError(f"{label} must be at most {limit} characters")
    if "\n" in value or "\r" in value:
        raise ValidationError(f"{label} must be on one line")


def check_minutes(text: object) -> str:
    """A workshop's minutes: Markdown with something in it, at most `MINUTES_LIMIT` characters."""
    if not isinstance(text, str) or not text.strip():
        raise ValidationError("The minutes must not be empty")
    if len(text) > MINUTES_LIMIT:
        raise ValidationError(f"The minutes must be at most {MINUTES_LIMIT} characters")

    return text


def _date(value: object, label: str) -> date:
    """A date written as text, such as `2026-12-23`."""
    try:
        if not isinstance(value, str):
            raise ValueError

        return date.fromisoformat(value)
    except ValueError:
        raise ValidationError(f"{label} must be a date, such as 2026-12-23") from None


@dataclass(frozen=True)
class Workshop:
    """One workshop, as the CSO recorded it.

    Attributes:
        held_on: The day it was held.
        next_due_by: The day the next workshop is due by, or None when the
            CSO gave none.
        recorded_by: Who recorded it.
        recorded_at: When, as an ISO 8601 date and time with its zone.
        title: What it was called, or None.
        reason: Why it was held, or None.
        reason_other: The reason in words, given only when `reason` is
            "other".
        attendees: Who attended, by name, as the CSO typed or chose them.
    """

    held_on: date
    next_due_by: date | None
    recorded_by: Actor
    recorded_at: str
    title: str | None = None
    reason: Reason | None = None
    reason_other: str | None = None
    attendees: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if not isinstance(self.held_on, date):
            raise ValidationError("A workshop needs the date it was held")
        if self.next_due_by is not None:
            if not isinstance(self.next_due_by, date):
                raise ValidationError("The next workshop's due date must be a date")
            if self.next_due_by <= self.held_on:
                raise ValidationError(
                    "The next workshop must be due after the date this one was held."
                )
        if not isinstance(self.recorded_by, Actor):
            raise ValidationError("A workshop must name who recorded it")
        _moment(self.recorded_at, "recorded at")
        if self.title is not None:
            _short_text(self.title, "A workshop's title", TITLE_LIMIT)
        if self.reason is not None and self.reason not in REASONS:
            raise ValidationError(f"A workshop's reason must be one of: {', '.join(REASONS)}")
        if self.reason == "other":
            _short_text(self.reason_other, "The reason in words", REASON_OTHER_LIMIT)
        elif self.reason_other is not None:
            raise ValidationError("The reason in words is given only when the reason is other")
        if not isinstance(self.attendees, tuple):
            raise ValidationError("A workshop's attendees must be a list")
        if len(self.attendees) > ATTENDEES_LIMIT:
            raise ValidationError(f"A workshop may list at most {ATTENDEES_LIMIT} attendees")
        for name in self.attendees:
            _short_text(name, "An attendee's name", ATTENDEE_LIMIT)
        if len(set(self.attendees)) != len(self.attendees):
            raise ValidationError("A workshop lists each attendee once")

    def to_dict(self) -> dict[str, Any]:
        written: dict[str, Any] = {
            "held_on": self.held_on.isoformat(),
            "next_due_by": self.next_due_by.isoformat() if self.next_due_by else None,
            "recorded_by": self.recorded_by.to_dict(),
            "recorded_at": self.recorded_at,
        }

        # Only what was given, so an entry from before these existed is
        # written back exactly as it was.
        if self.title is not None:
            written["title"] = self.title
        if self.reason is not None:
            written["reason"] = self.reason
        if self.reason_other is not None:
            written["reason_other"] = self.reason_other
        if self.attendees:
            written["attendees"] = list(self.attendees)

        return written

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        if not isinstance(data, dict) or not FIELDS <= set(data) <= FIELDS | OPTIONAL_FIELDS:
            raise ValidationError(
                f"workshop must contain exactly: {', '.join(sorted(FIELDS))}, "
                f"and may contain: {', '.join(sorted(OPTIONAL_FIELDS))}"
            )
        if any(data[key] is None for key in OPTIONAL_FIELDS & set(data)):
            raise ValidationError("A workshop leaves out a detail it does not give, never null")
        attendees = data.get("attendees", [])
        if not isinstance(attendees, list) or not attendees and "attendees" in data:
            raise ValidationError("A workshop's attendees must be a list with someone in it")

        return cls(
            held_on=_date(data["held_on"], "held_on"),
            next_due_by=None
            if data["next_due_by"] is None
            else _date(data["next_due_by"], "next_due_by"),
            recorded_by=Actor.from_dict(data["recorded_by"]),
            recorded_at=data["recorded_at"],
            title=data.get("title"),
            reason=data.get("reason"),
            reason_other=data.get("reason_other"),
            attendees=tuple(attendees),
        )


@dataclass(frozen=True)
class Workshops:
    """`.turva/workshops.yaml`: every workshop recorded, oldest first."""

    workshops: tuple[Workshop, ...] = ()

    def __post_init__(self) -> None:
        if not isinstance(self.workshops, tuple) or not all(
            isinstance(value, Workshop) for value in self.workshops
        ):
            raise ValidationError("Every workshop must be a workshop record")

    @property
    def latest(self) -> Workshop | None:
        """The latest recorded entry, which is the one that counts."""
        return self.workshops[-1] if self.workshops else None

    def to_dict(self) -> dict[str, Any]:
        return {"workshops": [value.to_dict() for value in self.workshops]}

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(data, {"workshops"}, "workshop record")
        if not isinstance(data["workshops"], list):
            raise ValidationError("workshops must be a list")

        return cls(tuple(Workshop.from_dict(value) for value in data["workshops"]))

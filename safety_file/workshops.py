"""When a safety file's clinical safety workshops were held, kept in `.turva/workshops.yaml`.

ADR 0018. Turva does not host or record workshops: people hold them in a room
or on a call, and the hazards they find go in the hazard log. A safety file
records only the date each workshop was held, and optionally the date the
next one is due by, so Turva knows when to remind the accountable CSO to
arrange one. No attendees, notes or recording are kept.

An entry is never changed or removed. A wrong one is put right by recording
another, and the latest recorded entry is the one that counts.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any, Self

from .delegation import Actor, _moment
from .errors import ValidationError
from .team import _fields

FIELDS = {"held_on", "next_due_by", "recorded_by", "recorded_at"}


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
    """

    held_on: date
    next_due_by: date | None
    recorded_by: Actor
    recorded_at: str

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

    def to_dict(self) -> dict[str, Any]:
        return {
            "held_on": self.held_on.isoformat(),
            "next_due_by": self.next_due_by.isoformat() if self.next_due_by else None,
            "recorded_by": self.recorded_by.to_dict(),
            "recorded_at": self.recorded_at,
        }

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(data, FIELDS, "workshop")

        return cls(
            held_on=_date(data["held_on"], "held_on"),
            next_due_by=None
            if data["next_due_by"] is None
            else _date(data["next_due_by"], "next_due_by"),
            recorded_by=Actor.from_dict(data["recorded_by"]),
            recorded_at=data["recorded_at"],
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

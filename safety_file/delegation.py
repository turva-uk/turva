"""Which of a file's mitigations each person was delegated, kept in `.turva/delegation.yaml`.

ADR 0016 moves the link between a person and a mitigation out of the team
record. `team.yaml` says who is on the file's team; this file says which
mitigation each of them was delegated, what they were asked to do, who
delegated it and when, and whether access was later removed. A removed
delegation stays, so the file shows everyone who has or had access to a
mitigation. Delegating to the same person again adds a new delegation.

The identities are evidence, not live grants, as in the team record: the
application still checks the person's membership and tenure are current
before a delegation gives them anything.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Self

from .errors import ValidationError
from .models import MITIGATION_ID_PATTERN
from .team import _email, _fields, _text, _uuid


def _moment(value: object, label: str) -> None:
    try:
        if not isinstance(value, str):
            raise ValueError
        moment = datetime.fromisoformat(value)
    except ValueError:
        raise ValidationError(f"{label} must be an ISO 8601 date and time") from None
    if moment.tzinfo is None:
        raise ValidationError(f"{label} must say its time zone")


@dataclass(frozen=True)
class DelegatedPerson:
    """The person a mitigation was delegated to, as they were at the time.

    Attributes:
        user_id: Their account.
        membership_id: The membership the delegation was given to.
        tenure_id: The membership's tenure at the time. Leaving and rejoining
            starts a new tenure, which this one never matches, so an old
            delegation does not come back.
        name: Their name at the time.
        email: Their email address at the time.
    """

    user_id: str
    membership_id: str
    tenure_id: str
    name: str
    email: str

    def __post_init__(self) -> None:
        for field in ("user_id", "membership_id", "tenure_id"):
            _uuid(getattr(self, field), field)
        _text(self.name, "name")
        _email(self.email)

    def to_dict(self) -> dict[str, Any]:
        return {
            "user_id": self.user_id,
            "membership_id": self.membership_id,
            "tenure_id": self.tenure_id,
            "name": self.name,
            "email": self.email,
        }

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(
            data, {"user_id", "membership_id", "tenure_id", "name", "email"}, "delegated person"
        )
        return cls(**data)


@dataclass(frozen=True)
class Actor:
    """Who delegated or removed access, as they were at the time."""

    user_id: str
    name: str
    email: str

    def __post_init__(self) -> None:
        _uuid(self.user_id, "user_id")
        _text(self.name, "name")
        _email(self.email)

    def to_dict(self) -> dict[str, Any]:
        return {"user_id": self.user_id, "name": self.name, "email": self.email}

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(data, {"user_id", "name", "email"}, "delegation actor")
        return cls(**data)


@dataclass(frozen=True)
class Removal:
    """Access taken away from a delegation: who, when and why."""

    by: Actor
    at: str
    reason: str

    def __post_init__(self) -> None:
        if not isinstance(self.by, Actor):
            raise ValidationError("A removal must name who removed access")
        _moment(self.at, "removed at")
        _text(self.reason, "removal reason")

    def to_dict(self) -> dict[str, Any]:
        return {"by": self.by.to_dict(), "at": self.at, "reason": self.reason}

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(data, {"by", "at", "reason"}, "removal")
        return cls(by=Actor.from_dict(data["by"]), at=data["at"], reason=data["reason"])


@dataclass(frozen=True)
class Delegation:
    """One mitigation delegated to one person.

    Attributes:
        id: A UUID naming this delegation, so access is removed from exactly
            this one.
        mitigation_id: The mitigation, such as `MIT-001`.
        person: Who it was delegated to.
        ask: What they were asked to do, the delegation ask.
        delegated_by: The CSO who delegated it.
        delegated_at: When, as an ISO 8601 date and time with its zone.
        removed: Who removed access, when and why, or None while it is
            active.
    """

    id: str
    mitigation_id: str
    person: DelegatedPerson
    ask: str
    delegated_by: Actor
    delegated_at: str
    removed: Removal | None = None

    def __post_init__(self) -> None:
        _uuid(self.id, "delegation id")
        if not isinstance(self.mitigation_id, str) or not MITIGATION_ID_PATTERN.match(
            self.mitigation_id
        ):
            raise ValidationError("A delegation's mitigation must look like MIT-001")
        if not isinstance(self.person, DelegatedPerson):
            raise ValidationError("A delegation must name the person it was delegated to")
        _text(self.ask, "delegation ask")
        if not isinstance(self.delegated_by, Actor):
            raise ValidationError("A delegation must name who delegated it")
        _moment(self.delegated_at, "delegated at")
        if self.removed is not None and not isinstance(self.removed, Removal):
            raise ValidationError("A delegation's removal must be a removal record")

    @property
    def active(self) -> bool:
        """Whether access has not been removed. It still needs a live membership to grant anything."""
        return self.removed is None

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "mitigation_id": self.mitigation_id,
            "person": self.person.to_dict(),
            "ask": self.ask,
            "delegated_by": self.delegated_by.to_dict(),
            "delegated_at": self.delegated_at,
            "removed": self.removed.to_dict() if self.removed else None,
        }

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(
            data,
            {"id", "mitigation_id", "person", "ask", "delegated_by", "delegated_at", "removed"},
            "delegation",
        )

        return cls(
            id=data["id"],
            mitigation_id=data["mitigation_id"],
            person=DelegatedPerson.from_dict(data["person"]),
            ask=data["ask"],
            delegated_by=Actor.from_dict(data["delegated_by"]),
            delegated_at=data["delegated_at"],
            removed=None if data["removed"] is None else Removal.from_dict(data["removed"]),
        )


@dataclass(frozen=True)
class Delegations:
    """`.turva/delegation.yaml`: every delegation in the file, oldest first.

    Each delegation is named once, and one person holds at most one active
    delegation of a mitigation.
    """

    delegations: tuple[Delegation, ...] = ()

    def __post_init__(self) -> None:
        if not isinstance(self.delegations, tuple) or not all(
            isinstance(value, Delegation) for value in self.delegations
        ):
            raise ValidationError("Every delegation must be a delegation record")
        if len({value.id for value in self.delegations}) != len(self.delegations):
            raise ValidationError("Name each delegation only once")

        active = [(value.mitigation_id, value.person.user_id) for value in self.active]
        if len(set(active)) != len(active):
            raise ValidationError("A person can hold only one active delegation of a mitigation")

    @property
    def active(self) -> tuple[Delegation, ...]:
        """The delegations whose access has not been removed."""
        return tuple(value for value in self.delegations if value.active)

    def to_dict(self) -> dict[str, Any]:
        return {"delegations": [value.to_dict() for value in self.delegations]}

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(data, {"delegations"}, "delegation record")
        if not isinstance(data["delegations"], list):
            raise ValidationError("delegations must be a list")

        return cls(tuple(Delegation.from_dict(value) for value in data["delegations"]))

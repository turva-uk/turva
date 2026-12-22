"""Version-2 named accountability. These identities are evidence, not live grants.

An application must also check its current membership/appointment records. A
copied repository must never create accounts, appointments or access by itself.

The record names the file's CSOs, under `accountable` and `collaborators`,
and its mitigation members, under `members` (ADR 0015). A member is
recorded beside the CSOs so one record shows everyone on the team, but a
member's entry never grants the whole file: whole-file checks read only
the CSOs. Which mitigations a member was delegated is recorded separately,
in `.turva/delegation.yaml` (ADR 0016).
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass
from typing import Any, Self
from uuid import UUID

from .errors import ValidationError


def _fields(data: object, expected: set[str], label: str) -> None:
    if not isinstance(data, dict) or set(data) != expected:
        raise ValidationError(f"{label} must contain exactly: {', '.join(sorted(expected))}")


def _text(value: object, label: str) -> None:
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"{label} must be non-empty text")


def _uuid(value: object, label: str) -> None:
    try:
        if not isinstance(value, str) or str(UUID(value)) != value:
            raise ValueError
    except ValueError:
        raise ValidationError(f"{label} must be a canonical UUID") from None


def _email(value: object) -> None:
    if not isinstance(value, str) or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
        raise ValidationError("A team identity needs an email address")


@dataclass(frozen=True)
class TeamPerson:
    user_id: str
    membership_id: str
    appointment_id: str
    name: str
    email: str

    def __post_init__(self) -> None:
        for field in ("user_id", "membership_id", "appointment_id"):
            _uuid(getattr(self, field), field)
        _text(self.name, "name")
        _email(self.email)

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(
            data, {"user_id", "membership_id", "appointment_id", "name", "email"}, "team person"
        )
        return cls(**data)


@dataclass(frozen=True)
class TeamMember:
    """An organisation member on the file's team, without CSO authority.

    A person joins `members` with their first delegation, and stays when
    every delegation they hold is removed (ADR 0016). The entry grants
    nothing by itself: a member reaches a mitigation only through an active
    delegation of it. There is no appointment, because a member works on a
    mitigation without CSO authority.

    Attributes:
        user_id: The member's account.
        membership_id: Their membership when last delegated a mitigation.
        tenure_id: That membership's tenure at the time.
        name: Their name when last recorded.
        email: Their email address when last recorded.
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
        _fields(data, {"user_id", "membership_id", "tenure_id", "name", "email"}, "team member")
        return cls(**data)


@dataclass(frozen=True)
class FileTeam:
    organisation_id: str
    organisation_name: str
    accountable: TeamPerson
    collaborators: tuple[TeamPerson, ...]
    members: tuple[TeamMember, ...]
    reason: str

    def __post_init__(self) -> None:
        _uuid(self.organisation_id, "organisation_id")
        _text(self.organisation_name, "organisation_name")
        _text(self.reason, "team change reason")
        if not isinstance(self.accountable, TeamPerson) or not isinstance(
            self.collaborators, tuple
        ):
            raise ValidationError("A file team needs one accountable CSO and a collaborator tuple")
        csos = (self.accountable, *self.collaborators)
        if not all(isinstance(person, TeamPerson) for person in csos):
            raise ValidationError("Every collaborator must be a named team identity")
        if not isinstance(self.members, tuple) or not all(
            isinstance(member, TeamMember) for member in self.members
        ):
            raise ValidationError("Every mitigation member must be a named team member")

        # One person, one entry, whichever list it is in: a CSO named on the
        # file already reaches every mitigation, so is never a member too.
        people = (*csos, *self.members)
        for field in ("user_id", "membership_id", "email"):
            if len({getattr(person, field) for person in people}) != len(people):
                raise ValidationError("Name each person only once in a file team")

    def to_dict(self) -> dict[str, Any]:
        return {
            "organisation_id": self.organisation_id,
            "organisation_name": self.organisation_name,
            "accountable": asdict(self.accountable),
            "collaborators": [asdict(person) for person in self.collaborators],
            "members": [member.to_dict() for member in self.members],
            "reason": self.reason,
        }

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(
            data,
            {
                "organisation_id",
                "organisation_name",
                "accountable",
                "collaborators",
                "members",
                "reason",
            },
            "file team",
        )
        if not isinstance(data["collaborators"], list):
            raise ValidationError("collaborators must be a list")
        if not isinstance(data["members"], list):
            raise ValidationError("members must be a list")

        return cls(
            organisation_id=data["organisation_id"],
            organisation_name=data["organisation_name"],
            accountable=TeamPerson.from_dict(data["accountable"]),
            collaborators=tuple(TeamPerson.from_dict(person) for person in data["collaborators"]),
            members=tuple(TeamMember.from_dict(member) for member in data["members"]),
            reason=data["reason"],
        )

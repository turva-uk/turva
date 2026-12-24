"""Evidence a member submits for a mitigation, and a CSO's decision on it, in `.turva/evidence.yaml`.

ADR 0018 gives a member one write: evidence for a mitigation they were
delegated, for a CSO on the file's team to verify or return. Each
submission names the delegation it was sent under, the person as they were,
the version they opened and when they sent it. A CSO's decision, or a
later submission that replaces it, is added once and never changed, and
nothing is ever deleted, so the record shows everything that was sent and
what became of it.

The identities are evidence, not live grants, as in the delegation record:
the application decides who may submit or decide, and checks it again at
every write.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Literal, Self, get_args

from .delegation import Actor, DelegatedPerson, _moment
from .errors import ValidationError
from .models import MITIGATION_ID_PATTERN
from .team import _fields, _text, _uuid

Outcome = Literal["verified", "returned"]
OUTCOMES: tuple[str, ...] = get_args(Outcome)

_VERSION = re.compile(r"[0-9a-f]{40}")


def _reference(value: object) -> None:
    _text(value, "evidence reference")
    if isinstance(value, str) and ("\n" in value or "\r" in value):
        raise ValidationError("An evidence reference must be one line")


@dataclass(frozen=True)
class Decision:
    """A CSO's decision on one submission: who, when, which outcome and why.

    Attributes:
        by: The CSO who decided, as they were at the time.
        at: When, as an ISO 8601 date and time with its zone.
        outcome: `verified` or `returned`.
        reason: Why. Required when returned; may be empty when verified.
    """

    by: Actor
    at: str
    outcome: Outcome
    reason: str = ""

    def __post_init__(self) -> None:
        if not isinstance(self.by, Actor):
            raise ValidationError("A decision must name who made it")
        _moment(self.at, "decided at")
        if self.outcome not in OUTCOMES:
            raise ValidationError(f"A decision must be one of {', '.join(OUTCOMES)}")
        if not isinstance(self.reason, str):
            raise ValidationError("A decision's reason must be text")
        if self.outcome == "returned":
            _text(self.reason, "return reason")

    def to_dict(self) -> dict[str, Any]:
        return {
            "by": self.by.to_dict(),
            "at": self.at,
            "outcome": self.outcome,
            "reason": self.reason,
        }

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(data, {"by", "at", "outcome", "reason"}, "decision")
        return cls(
            by=Actor.from_dict(data["by"]),
            at=data["at"],
            outcome=data["outcome"],
            reason=data["reason"],
        )


@dataclass(frozen=True)
class Submission:
    """Evidence one member sent for one mitigation.

    Attributes:
        id: A UUID naming this submission, so a CSO decides exactly this one.
        delegation_id: The delegation it was sent under.
        mitigation_id: The mitigation, such as `MIT-001`.
        person: Who sent it, as they were at the time.
        statement: What they did, and what shows it is in place.
        references: One line each, such as a document name, a ticket
            number or a web address. Shown as typed, never as a link.
        based_on: The full version of the safety file they opened.
        submitted_at: When, as an ISO 8601 date and time with its zone.
        decision: A CSO's decision, or None while it is not decided.
        replaced_by: The id of a later submission from the same person
            under the same delegation, which replaced this one before it
            was decided, or None.
    """

    id: str
    delegation_id: str
    mitigation_id: str
    person: DelegatedPerson
    statement: str
    references: tuple[str, ...]
    based_on: str
    submitted_at: str
    decision: Decision | None = None
    replaced_by: str | None = None

    def __post_init__(self) -> None:
        _uuid(self.id, "submission id")
        _uuid(self.delegation_id, "delegation id")
        if not isinstance(self.mitigation_id, str) or not MITIGATION_ID_PATTERN.match(
            self.mitigation_id
        ):
            raise ValidationError("A submission's mitigation must look like MIT-001")
        if not isinstance(self.person, DelegatedPerson):
            raise ValidationError("A submission must name the person who sent it")
        _text(self.statement, "evidence statement")
        if not isinstance(self.references, tuple):
            raise ValidationError("A submission's references must be a list")
        for value in self.references:
            _reference(value)
        if not isinstance(self.based_on, str) or not _VERSION.fullmatch(self.based_on):
            raise ValidationError("A submission must name the full version it was based on")
        _moment(self.submitted_at, "submitted at")
        if self.decision is not None and not isinstance(self.decision, Decision):
            raise ValidationError("A submission's decision must be a decision record")
        if self.replaced_by is not None:
            _uuid(self.replaced_by, "replaced by")
            if self.decision is not None:
                raise ValidationError("A replaced submission cannot also be decided")
            if self.replaced_by == self.id:
                raise ValidationError("A submission cannot replace itself")

    @property
    def waiting(self) -> bool:
        """Whether a CSO may still decide it: neither decided nor replaced."""
        return self.decision is None and self.replaced_by is None

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "delegation_id": self.delegation_id,
            "mitigation_id": self.mitigation_id,
            "person": self.person.to_dict(),
            "statement": self.statement,
            "references": list(self.references),
            "based_on": self.based_on,
            "submitted_at": self.submitted_at,
            "decision": self.decision.to_dict() if self.decision else None,
            "replaced_by": self.replaced_by,
        }

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(
            data,
            {
                "id",
                "delegation_id",
                "mitigation_id",
                "person",
                "statement",
                "references",
                "based_on",
                "submitted_at",
                "decision",
                "replaced_by",
            },
            "submission",
        )
        if not isinstance(data["references"], list):
            raise ValidationError("A submission's references must be a list")

        return cls(
            id=data["id"],
            delegation_id=data["delegation_id"],
            mitigation_id=data["mitigation_id"],
            person=DelegatedPerson.from_dict(data["person"]),
            statement=data["statement"],
            references=tuple(data["references"]),
            based_on=data["based_on"],
            submitted_at=data["submitted_at"],
            decision=None if data["decision"] is None else Decision.from_dict(data["decision"]),
            replaced_by=data["replaced_by"],
        )


@dataclass(frozen=True)
class EvidenceRecord:
    """`.turva/evidence.yaml`: every submission in the file, oldest first.

    Each submission is named once. A delegation has at most one waiting
    submission, and a replaced one names a later submission under the same
    delegation.
    """

    submissions: tuple[Submission, ...] = ()

    def __post_init__(self) -> None:
        if not isinstance(self.submissions, tuple) or not all(
            isinstance(value, Submission) for value in self.submissions
        ):
            raise ValidationError("Every submission must be a submission record")

        position = {value.id: index for index, value in enumerate(self.submissions)}
        if len(position) != len(self.submissions):
            raise ValidationError("Name each submission only once")

        waiting = [value.delegation_id for value in self.waiting]
        if len(set(waiting)) != len(waiting):
            raise ValidationError("A delegation can have only one waiting submission")

        for index, value in enumerate(self.submissions):
            if value.replaced_by is None:
                continue
            later = position.get(value.replaced_by)
            if (
                later is None
                or later <= index
                or self.submissions[later].delegation_id != value.delegation_id
            ):
                raise ValidationError(
                    "A replaced submission must name a later submission under the same delegation"
                )

    @property
    def waiting(self) -> tuple[Submission, ...]:
        """The submissions a CSO may still decide."""
        return tuple(value for value in self.submissions if value.waiting)

    def of_mitigation(self, mitigation_id: str) -> tuple[Submission, ...]:
        """Every submission for one mitigation, oldest first."""
        return tuple(value for value in self.submissions if value.mitigation_id == mitigation_id)

    def to_dict(self) -> dict[str, Any]:
        return {"submissions": [value.to_dict() for value in self.submissions]}

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        _fields(data, {"submissions"}, "evidence record")
        if not isinstance(data["submissions"], list):
            raise ValidationError("submissions must be a list")

        return cls(tuple(Submission.from_dict(value) for value in data["submissions"]))

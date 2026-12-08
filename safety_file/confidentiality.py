"""A safety file's NDA setting: whether it is held under a non-disclosure agreement.

ADR 0011 keeps a supplier's DCB0129 in the safety file's Git history. A
supplier's document is often confidential, so a CSO appointed on the file's
team can mark the file as under an NDA. While it is, the application treats
the file as private whatever its visibility says, and its PDF says it is not to
be shared. Turning the setting off needs a reason, recorded here; who changed
it, and when, come from the commit.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Self

from .errors import ValidationError

FIELDS = {"under_nda", "reason"}


@dataclass(frozen=True)
class Confidentiality:
    """`.turva/confidentiality.yaml`. A file without one has never been under an NDA."""

    under_nda: bool
    #: Why the setting was last turned off. Empty while it is on.
    reason: str = ""

    def __post_init__(self) -> None:
        if not isinstance(self.under_nda, bool):
            raise ValidationError("under_nda must be true or false")
        if not isinstance(self.reason, str):
            raise ValidationError("reason must be text")
        if not self.under_nda and not self.reason.strip():
            raise ValidationError("Say why this safety file is no longer under an NDA.")

    def to_dict(self) -> dict[str, Any]:
        return {"under_nda": self.under_nda, "reason": self.reason}

    @classmethod
    def from_dict(cls, data: Any) -> Self:
        if not isinstance(data, dict) or set(data) != FIELDS:
            raise ValidationError(
                f"The NDA setting must contain exactly: {', '.join(sorted(FIELDS))}"
            )
        return cls(under_nda=data["under_nda"], reason=data["reason"])

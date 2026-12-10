"""Domain objects for safety artefacts.

These mirror `specifications/safety-file-layout.md`. Validation lives here, in
the constructor, so an invalid object cannot exist: there is no window in which
a hazard with a severity of 9 is in memory waiting to be checked.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from .errors import ValidationError
from .risk import derive_risk_level

HAZARD_ID_PATTERN = re.compile(r"^HAZ-\d{3}$")
MITIGATION_ID_PATTERN = re.compile(r"^MIT-\d{3}$")

HAZARD_STATUSES = ("open", "closed", "transferred")
MITIGATION_STATUSES = ("proposed", "implemented", "verified", "withdrawn")

#: Hierarchy of controls, strongest first. Order is meaningful.
CONTROL_TYPES = ("elimination", "technical", "warning", "procedural")


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValidationError(message)


def _known_fields(data: dict[str, Any], allowed: set[str], name: str) -> None:
    unknown = set(data) - allowed
    _require(
        not unknown,
        f"{name} contains unsupported fields: {', '.join(sorted(unknown))}. "
        "Refusing to read and re-save evidence that this version cannot preserve.",
    )


def _references(values: list[str], pattern: re.Pattern[str], name: str) -> None:
    _require(isinstance(values, list), f"{name} must be a list of identifiers")
    _require(
        all(isinstance(value, str) and pattern.fullmatch(value) for value in values),
        f"{name} contains an invalid reference",
    )
    _require(len(values) == len(set(values)), f"{name} contains duplicate references")


def _coerce_date(value: Any, name: str) -> date:
    """Accept a date or an ISO date string; reject anything else."""
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        try:
            return date.fromisoformat(value)
        except ValueError as exc:
            raise ValidationError(f"{name} is not an ISO date: {value!r}") from exc
    raise ValidationError(f"{name} must be a date, got {type(value).__name__}")


@dataclass
class Assessment:
    """A severity and likelihood pair, with risk level derived from them."""

    severity: int
    likelihood: int

    def __post_init__(self) -> None:
        # Validate on construction so an invalid Assessment cannot exist. Doing
        # it here rather than when risk_level is first read means a bad score is
        # rejected at the point it enters the system, with a traceback that
        # points at the caller who supplied it.
        derive_risk_level(severity=self.severity, likelihood=self.likelihood)

    @property
    def risk_level(self) -> int:
        """Derived, never stored. See risk.py."""
        return derive_risk_level(severity=self.severity, likelihood=self.likelihood)

    def to_dict(self) -> dict[str, int]:
        """Serialise for frontmatter.

        Note what is absent: `risk_level`. It is a property, not a field, so it
        cannot be written to disk and later disagree with the values it came
        from.
        """
        return {"severity": self.severity, "likelihood": self.likelihood}

    @classmethod
    def from_dict(cls, data: Any, name: str) -> Assessment:
        _require(isinstance(data, dict), f"{name} must be a mapping")
        missing = {"severity", "likelihood"} - set(data)
        _require(not missing, f"{name} is missing {', '.join(sorted(missing))}")
        if "risk_level" in data:
            raise ValidationError(
                f"{name} must not contain 'risk_level'. Risk level is derived from "
                "severity and likelihood and is never stored; a stored value can "
                "disagree with the assessment it claims to summarise."
            )
        _known_fields(data, {"severity", "likelihood"}, name)
        return cls(severity=data["severity"], likelihood=data["likelihood"])


SOURCE_REFERENCE_PATTERN = re.compile(r"^SRC-\d{3}/EXT-\d{3}/(C|U)-\d{3}$")


@dataclass
class SupplierReference:
    """A hazard's link to the supplier item it was promoted, linked or transcribed from."""

    ref: str
    supplier_id: str = ""

    def __post_init__(self) -> None:
        _require(
            isinstance(self.ref, str) and bool(SOURCE_REFERENCE_PATTERN.fullmatch(self.ref)),
            f"source reference must look like SRC-001/EXT-001/C-001, got {self.ref!r}",
        )
        _require(isinstance(self.supplier_id, str), "source supplier_id must be text")

    @property
    def source(self) -> str:
        return self.ref.split("/")[0]

    @property
    def extraction(self) -> str:
        return self.ref.split("/")[1]

    @property
    def item(self) -> str:
        return self.ref.split("/")[2]

    def to_dict(self) -> dict[str, str]:
        data = {"ref": self.ref}
        if self.supplier_id:
            data["supplier_id"] = self.supplier_id
        return data

    @classmethod
    def from_dict(cls, data: Any, name: str) -> SupplierReference:
        _require(isinstance(data, dict), f"{name} must be a mapping")
        _require("ref" in data, f"{name} is missing ref")
        _known_fields(data, {"ref", "supplier_id"}, name)
        return cls(ref=data["ref"], supplier_id=data.get("supplier_id", ""))


@dataclass
class Hazard:
    """A potential source of harm, as recorded in one Markdown file."""

    id: str
    title: str
    status: str
    owner: str
    created: date
    updated: date
    initial: Assessment
    #: None until the CSO has assessed the risk left after this hazard's
    #: mitigations. Only an open hazard may be without one (layout rule 14).
    residual: Assessment | None
    cause: str = ""
    effect: str = ""
    harm: str = ""
    justification: str = ""
    mitigations: list[str] = field(default_factory=list)
    #: Supplier items this hazard came from; only in a version-3 safety file.
    source: list[SupplierReference] = field(default_factory=list)
    body: str = ""

    def __post_init__(self) -> None:
        self.created = _coerce_date(self.created, "created")
        self.updated = _coerce_date(self.updated, "updated")

        _require(
            bool(HAZARD_ID_PATTERN.match(self.id)),
            f"hazard id must look like HAZ-001, got {self.id!r}",
        )
        _require(bool(self.title.strip()), f"{self.id}: title must not be empty")
        _require(
            self.status in HAZARD_STATUSES,
            f"{self.id}: status must be one of {', '.join(HAZARD_STATUSES)}, got {self.status!r}",
        )

        # Layout rule 6. A residual score above the initial one is most often
        # a transposition, the two typed the wrong way round. But a control can
        # genuinely make a hazard worse, and that is the CSO's judgement, not
        # Turva's. So it is allowed only with a justification saying why.
        residual = self.residual
        raised = (
            [
                f"{name} ({getattr(residual, name)}, initial {getattr(self.initial, name)})"
                for name in ("severity", "likelihood")
                if getattr(residual, name) > getattr(self.initial, name)
            ]
            if residual is not None
            else []
        )
        if raised:
            _require(
                bool(self.justification.strip()),
                f"{self.id}: residual {' and '.join(raised)} "
                f"{'is' if len(raised) == 1 else 'are'} higher than the initial "
                "assessment. Record a justification saying why the risk is higher "
                "after the controls, or swap the scores if they are the wrong way round.",
            )

        # Layout rule 14. A residual assessment records the risk left after the
        # mitigations. An open hazard may wait for one, but a hazard is never
        # closed or transferred with its remaining risk unassessed.
        if self.status in ("closed", "transferred"):
            _require(
                residual is not None,
                f"{self.id}: a {self.status} hazard must have a residual assessment. "
                "Assess the risk left after its mitigations first.",
            )

        # Layout rule 7.
        if self.status == "closed":
            _require(
                bool(self.justification.strip()),
                f"{self.id}: a closed hazard must record a justification. Hazards "
                "are never deleted, only closed with a reason.",
            )

        _references(self.mitigations, MITIGATION_ID_PATTERN, f"{self.id}.mitigations")
        refs = [reference.ref for reference in self.source]
        _require(len(refs) == len(set(refs)), f"{self.id}.source contains duplicate references")

    @property
    def residual_above_initial(self) -> bool:
        """Whether either residual score is higher than its initial score (layout rule 6)."""
        residual = self.residual
        if residual is None:
            return False

        return (
            residual.severity > self.initial.severity
            or residual.likelihood > self.initial.likelihood
        )

    @property
    def residual_unassessed(self) -> bool:
        """Whether the risk left after this hazard's mitigations has yet to be assessed."""
        return self.residual is None

    @property
    def requires_elimination(self) -> bool:
        """Whether residual risk still blocks go-live.

        A hazard whose residual risk is unassessed counts as the worst risk, so
        it blocks go-live too. It is never given a derived level to do so: the
        risk level is derived from scores, and there are none (TH-008).
        """
        residual = self.residual
        if residual is None:
            return True

        return residual.risk_level >= 4

    def to_frontmatter(self) -> dict[str, Any]:
        """Key order here is the order fields appear in the file."""
        data: dict[str, Any] = {
            "id": self.id,
            "title": self.title,
            "status": self.status,
            "owner": self.owner,
            "created": self.created.isoformat(),
            "updated": self.updated.isoformat(),
        }
        for name in ("cause", "effect", "harm"):
            value = getattr(self, name)
            if value:
                data[name] = value
        data["initial"] = self.initial.to_dict()
        if self.residual is not None:
            data["residual"] = self.residual.to_dict()
        if self.mitigations:
            data["mitigations"] = list(self.mitigations)
        if self.justification:
            data["justification"] = self.justification
        if self.source:
            data["source"] = [reference.to_dict() for reference in self.source]
        return data

    @classmethod
    def from_frontmatter(cls, data: dict[str, Any], body: str = "") -> Hazard:
        required = {"id", "title", "status", "owner", "created", "updated", "initial"}
        missing = required - set(data)
        _require(
            not missing,
            f"hazard is missing required fields: {', '.join(sorted(missing))}",
        )
        identifier = data["id"]
        _known_fields(
            data,
            required
            | {"residual", "cause", "effect", "harm", "justification", "mitigations", "source"},
            identifier,
        )
        source = data.get("source", [])
        _require(isinstance(source, list), f"{identifier}.source must be a list")
        return cls(
            id=identifier,
            title=data["title"],
            status=data["status"],
            owner=data["owner"],
            created=data["created"],
            updated=data["updated"],
            initial=Assessment.from_dict(data["initial"], f"{identifier}.initial"),
            residual=(
                Assessment.from_dict(data["residual"], f"{identifier}.residual")
                if "residual" in data
                else None
            ),
            cause=data.get("cause", ""),
            effect=data.get("effect", ""),
            harm=data.get("harm", ""),
            justification=data.get("justification", ""),
            mitigations=data.get("mitigations", []),
            source=[
                SupplierReference.from_dict(reference, f"{identifier}.source")
                for reference in source
            ],
            body=body,
        )


@dataclass
class Mitigation:
    """A control measure reducing the likelihood or severity of harm."""

    id: str
    title: str
    status: str
    owner: str
    created: date
    updated: date
    control_type: str
    hazards: list[str] = field(default_factory=list)
    evidence: str = ""
    body: str = ""

    def __post_init__(self) -> None:
        self.created = _coerce_date(self.created, "created")
        self.updated = _coerce_date(self.updated, "updated")

        _require(
            bool(MITIGATION_ID_PATTERN.match(self.id)),
            f"mitigation id must look like MIT-001, got {self.id!r}",
        )
        _require(bool(self.title.strip()), f"{self.id}: title must not be empty")
        _require(
            self.status in MITIGATION_STATUSES,
            f"{self.id}: status must be one of {', '.join(MITIGATION_STATUSES)}, "
            f"got {self.status!r}",
        )
        _require(
            self.control_type in CONTROL_TYPES,
            f"{self.id}: control_type must be one of {', '.join(CONTROL_TYPES)}, "
            f"got {self.control_type!r}",
        )
        _references(self.hazards, HAZARD_ID_PATTERN, f"{self.id}.hazards")

    @property
    def control_strength(self) -> int:
        """Position in the hierarchy of controls. Lower is stronger."""
        return CONTROL_TYPES.index(self.control_type)

    def to_frontmatter(self) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "title": self.title,
            "status": self.status,
            "owner": self.owner,
            "created": self.created.isoformat(),
            "updated": self.updated.isoformat(),
            "control_type": self.control_type,
        }
        if self.hazards:
            data["hazards"] = list(self.hazards)
        if self.evidence:
            data["evidence"] = self.evidence
        return data

    @classmethod
    def from_frontmatter(cls, data: dict[str, Any], body: str = "") -> Mitigation:
        required = {"id", "title", "status", "owner", "created", "updated", "control_type"}
        missing = required - set(data)
        _require(
            not missing,
            f"mitigation is missing required fields: {', '.join(sorted(missing))}",
        )
        _known_fields(data, required | {"hazards", "evidence"}, data["id"])
        return cls(
            id=data["id"],
            title=data["title"],
            status=data["status"],
            owner=data["owner"],
            created=data["created"],
            updated=data["updated"],
            control_type=data["control_type"],
            hazards=data.get("hazards", []),
            evidence=data.get("evidence", ""),
            body=body,
        )


@dataclass
class Manifest:
    """`.turva/manifest.yaml` - the safety file's identity."""

    #: Bump when the on-disk layout changes incompatibly, and provide an upgrade.
    #: 1 is owner-controlled, 2 adds a named file team, 3 adds supplier sources.
    CURRENT_SCHEMA_VERSION = 3

    schema_version: int
    project_id: str
    name: str
    standard: str
    template: str
    template_version: int
    created: date

    def __post_init__(self) -> None:
        self.created = _coerce_date(self.created, "created")
        _require(
            self.standard in ("DCB0129", "DCB0160"),
            f"standard must be DCB0129 or DCB0160, got {self.standard!r}",
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "schema_version": self.schema_version,
            "project_id": self.project_id,
            "name": self.name,
            "standard": self.standard,
            "template": self.template,
            "template_version": self.template_version,
            "created": self.created.isoformat(),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> Manifest:
        _require(isinstance(data, dict), "manifest must be a mapping")
        required = {
            "schema_version",
            "project_id",
            "name",
            "standard",
            "template",
            "template_version",
            "created",
        }
        missing = required - set(data)
        _require(not missing, f"manifest is missing: {', '.join(sorted(missing))}")
        return cls(**{key: data[key] for key in required})

"""Domain objects for supplier sources, extractions and review decisions.

These mirror `specifications/supplier-input-storage.md`. As in
`safety_file.models`, validation lives in each constructor, so an invalid
record cannot exist in memory, and unknown fields are refused rather than
silently dropped on a later save.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Literal

from ..errors import ValidationError
from ..models import _coerce_date, _known_fields, _require

SOURCE_ID_PATTERN = re.compile(r"^SRC-\d{3}$")
EXTRACTION_ID_PATTERN = re.compile(r"^EXT-\d{3}$")
CANDIDATE_ID_PATTERN = re.compile(r"^C-\d{3}$")
UNREADABLE_ID_PATTERN = re.compile(r"^U-\d{3}$")
HAZARD_REFERENCE_PATTERN = re.compile(r"^HAZ-\d{3}$")
SHA256_PATTERN = re.compile(r"^[0-9a-f]{64}$")
COMMIT_PATTERN = re.compile(r"^[0-9a-f]{40}$")

#: The only kind of source in phase one.
SOURCE_KINDS = ("supplier-dcb0129",)
SOURCE_STATUSES = ("active", "superseded", "withdrawn")
MEDIA_TYPES = (
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/pdf",
)
UNREADABLE_REASONS = (
    "merged_cells",
    "image_only",
    "no_text_layer",
    "unsupported_construct",
    "outside_table",
)
#: Reasons that describe the whole document rather than one row of a table.
WHOLE_DOCUMENT_REASONS = ("no_text_layer", "outside_table")
DECISIONS = ("promoted", "linked", "excluded", "acknowledged", "revoked")
#: What a CSO decides about one item of a reading.
Decision = Literal["promoted", "linked", "excluded", "acknowledged", "revoked"]
#: The fields a column map feeds, in the order the specification lists them.
EXTRACTION_FIELDS = (
    "supplier_id",
    "title",
    "cause",
    "effect",
    "harm",
    "controls",
    "severity",
    "likelihood",
)
TEXT_FIELDS = ("supplier_id", "title", "cause", "effect", "harm", "controls")


def _text(value: Any, name: str, *, required: bool = False) -> str:
    if not isinstance(value, str):
        raise ValidationError(f"{name} must be text")
    if required:
        _require(bool(value.strip()), f"{name} must not be empty")
    return value


def _identifier(value: Any, pattern: re.Pattern[str], name: str) -> str:
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise ValidationError(f"{name} is invalid")
    return value


def _whole_number(value: Any, name: str, *, minimum: int = 0) -> int:
    # `type(...) is int` refuses a bool, which is an int to isinstance.
    if type(value) is not int or value < minimum:
        raise ValidationError(f"{name} must be a whole number")
    return value


@dataclass
class Original:
    """What Turva computed from the uploaded bytes, which are committed beside the record."""

    media_type: str
    size_bytes: int
    sha256: str
    supplied_filename: str

    def __post_init__(self) -> None:
        _require(
            self.media_type in MEDIA_TYPES,
            f"original.media_type is not supported: {self.media_type!r}",
        )
        _whole_number(self.size_bytes, "original.size_bytes", minimum=1)
        _require(
            isinstance(self.sha256, str) and bool(SHA256_PATTERN.fullmatch(self.sha256)),
            "original.sha256 must be 64 lowercase hexadecimal characters",
        )
        _text(self.supplied_filename, "original.supplied_filename")

    def to_dict(self) -> dict[str, Any]:
        return {
            "media_type": self.media_type,
            "size_bytes": self.size_bytes,
            "sha256": self.sha256,
            "supplied_filename": self.supplied_filename,
        }

    @classmethod
    def from_dict(cls, data: Any) -> Original:
        _require(isinstance(data, dict), "original must be a mapping")
        allowed = {"media_type", "size_bytes", "sha256", "supplied_filename"}
        missing = allowed - set(data)
        _require(not missing, f"original is missing: {', '.join(sorted(missing))}")
        _known_fields(data, allowed, "original")
        return cls(**data)


@dataclass
class Source:
    """One supplier document, identified by its checksum (`source.yaml`)."""

    id: str
    kind: str
    status: str
    title: str
    supplier: str
    supplier_reference: str
    supplier_version: str
    supplier_date: date | None
    original: Original
    supersedes: str | None = None
    superseded_by: str | None = None
    withdrawn_reason: str = ""

    def __post_init__(self) -> None:
        _identifier(self.id, SOURCE_ID_PATTERN, "source id")
        _require(self.kind in SOURCE_KINDS, f"{self.id}: kind must be supplier-dcb0129")
        _require(
            self.status in SOURCE_STATUSES,
            f"{self.id}: status must be one of {', '.join(SOURCE_STATUSES)}",
        )
        _text(self.title, f"{self.id}.title", required=True)
        for name in ("supplier", "supplier_reference", "supplier_version"):
            _text(getattr(self, name), f"{self.id}.{name}")
        if self.supplier_date is not None:
            self.supplier_date = _coerce_date(self.supplier_date, f"{self.id}.supplier_date")
        for name in ("supersedes", "superseded_by"):
            value = getattr(self, name)
            if value is not None:
                _identifier(value, SOURCE_ID_PATTERN, f"{self.id}.{name}")
        # Layout rule 13: a status change carries its reason or reference.
        if self.status == "withdrawn":
            _require(
                bool(_text(self.withdrawn_reason, f"{self.id}.withdrawn_reason").strip()),
                f"{self.id}: a withdrawn source must record a withdrawn_reason",
            )
        if self.status == "superseded":
            _require(
                self.superseded_by is not None,
                f"{self.id}: a superseded source must name the source that superseded it",
            )

    def to_dict(self) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "kind": self.kind,
            "status": self.status,
            "title": self.title,
            "supplier": self.supplier,
            "supplier_reference": self.supplier_reference,
            "supplier_version": self.supplier_version,
            "supplier_date": self.supplier_date.isoformat() if self.supplier_date else None,
            "original": self.original.to_dict(),
            "supersedes": self.supersedes,
        }
        if self.superseded_by is not None:
            data["superseded_by"] = self.superseded_by
        if self.withdrawn_reason:
            data["withdrawn_reason"] = self.withdrawn_reason
        return data

    @classmethod
    def from_dict(cls, data: Any) -> Source:
        _require(isinstance(data, dict), "source.yaml must be a mapping")
        required = {
            "id",
            "kind",
            "status",
            "title",
            "supplier",
            "supplier_reference",
            "supplier_version",
            "supplier_date",
            "original",
        }
        missing = required - set(data)
        _require(not missing, f"source is missing: {', '.join(sorted(missing))}")
        _known_fields(
            data,
            required | {"supersedes", "superseded_by", "withdrawn_reason"},
            str(data.get("id", "source")),
        )
        return cls(
            id=data["id"],
            kind=data["kind"],
            status=data["status"],
            title=data["title"],
            supplier=data["supplier"],
            supplier_reference=data["supplier_reference"],
            # Kept exactly as written: a YAML number such as 3.10 would read
            # back as 3.1, silently changing what the supplier stated.
            supplier_version=data["supplier_version"],
            supplier_date=data["supplier_date"],
            original=Original.from_dict(data["original"]),
            supersedes=data.get("supersedes"),
            superseded_by=data.get("superseded_by"),
            withdrawn_reason=data.get("withdrawn_reason", ""),
        )


def _box(value: Any, name: str) -> list[float]:
    """Where a row or table sits on its PDF page, as fractions of the page.

    Four numbers, left, top, right and bottom, each from 0 to 1, measured
    from the page's top left corner as it is shown, so the frame can draw
    it on a picture of the page at any size.
    """
    _require(
        isinstance(value, list)
        and len(value) == 4
        and all(type(number) in (int, float) and 0 <= number <= 1 for number in value),
        f"{name} must be four numbers from 0 to 1: left, top, right and bottom",
    )
    left, top, right, bottom = (float(number) for number in value)
    _require(left < right and top < bottom, f"{name} must be wider and taller than nothing")
    return [left, top, right, bottom]


def _item_box(value: Any, location: dict[str, int], name: str) -> list[float] | None:
    if value is None:
        return None
    _require("page" in location, f"{name}.box needs the page it is on")
    return _box(value, f"{name}.box")


def _table_boxes(locator: Any, name: str) -> None:
    """A PDF reading's table boxes, each on a numbered page, when it has them."""
    if not isinstance(locator, dict) or "boxes" not in locator:
        return
    boxes = locator["boxes"]
    _require(isinstance(boxes, list), f"{name} must be a list")
    for place, entry in enumerate(boxes):
        here = f"{name}[{place}]"
        _require(isinstance(entry, dict), f"{here} must be a mapping")
        _known_fields(entry, {"page", "box"}, here)
        _whole_number(entry.get("page"), f"{here}.page", minimum=1)
        _box(entry.get("box"), f"{here}.box")


def _location(data: Any, name: str) -> dict[str, int]:
    _require(isinstance(data, dict) and bool(data), f"{name}.location must be a mapping")
    _known_fields(data, {"table", "row", "page"}, f"{name}.location")
    for key, value in data.items():
        _whole_number(value, f"{name}.location.{key}", minimum=1)
    return dict(data)


def _supplier_score(value: Any, name: str) -> int | None:
    # A supplier's score is kept only when it is exactly an integer 1-5. It is
    # never copied into a local assessment and never used to derive a level.
    if value is None:
        return None
    if type(value) is not int or not 1 <= value <= 5:
        raise ValidationError(f"{name} must be an integer 1-5 or null")
    return value


@dataclass
class Candidate:
    """One row read from the supplier's table: a proposal, not a reading."""

    id: str
    location: dict[str, int]
    cells: list[str]
    supplier_id: str
    title: str
    cause: str
    effect: str
    harm: str
    controls: str
    severity: int | None
    likelihood: int | None
    problems: list[str] = field(default_factory=list)
    #: Where the row sits on its PDF page, when the reader recorded it.
    box: list[float] | None = None

    def __post_init__(self) -> None:
        _identifier(self.id, CANDIDATE_ID_PATTERN, "candidate id")
        self.location = _location(self.location, self.id)
        self.box = _item_box(self.box, self.location, self.id)
        _require(
            isinstance(self.cells, list) and all(isinstance(cell, str) for cell in self.cells),
            f"{self.id}.cells must be a list of text",
        )
        for name in TEXT_FIELDS:
            _text(getattr(self, name), f"{self.id}.{name}")
        self.severity = _supplier_score(self.severity, f"{self.id}.supplier_assessment.severity")
        self.likelihood = _supplier_score(
            self.likelihood, f"{self.id}.supplier_assessment.likelihood"
        )
        _require(
            isinstance(self.problems, list) and all(isinstance(p, str) for p in self.problems),
            f"{self.id}.problems must be a list of text",
        )

    @property
    def row(self) -> int | None:
        return self.location.get("row")

    def to_dict(self) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "location": dict(self.location),
            "cells": list(self.cells),
        }
        for name in TEXT_FIELDS:
            data[name] = getattr(self, name)
        data["supplier_assessment"] = {"severity": self.severity, "likelihood": self.likelihood}
        data["problems"] = list(self.problems)
        if self.box is not None:
            data["box"] = list(self.box)
        return data

    @classmethod
    def from_dict(cls, data: Any) -> Candidate:
        _require(isinstance(data, dict), "a candidate must be a mapping")
        required = {"id", "location", "cells", *TEXT_FIELDS, "supplier_assessment", "problems"}
        missing = required - set(data)
        _require(not missing, f"candidate is missing: {', '.join(sorted(missing))}")
        _known_fields(data, required | {"box"}, str(data.get("id", "candidate")))
        assessment = data["supplier_assessment"]
        _require(isinstance(assessment, dict), "supplier_assessment must be a mapping")
        _known_fields(assessment, {"severity", "likelihood"}, "supplier_assessment")
        return cls(
            id=data["id"],
            location=data["location"],
            cells=data["cells"],
            supplier_id=data["supplier_id"],
            title=data["title"],
            cause=data["cause"],
            effect=data["effect"],
            harm=data["harm"],
            controls=data["controls"],
            severity=assessment.get("severity"),
            likelihood=assessment.get("likelihood"),
            problems=data["problems"],
            box=data.get("box"),
        )


@dataclass
class Unreadable:
    """Content Turva could not read, recorded so it is never silently passed over."""

    id: str
    location: dict[str, int]
    reason: str
    excerpt: str = ""
    #: Where the row sits on its PDF page, when the reader recorded it.
    box: list[float] | None = None

    def __post_init__(self) -> None:
        _identifier(self.id, UNREADABLE_ID_PATTERN, "unreadable item id")
        self.location = _location(self.location, self.id)
        self.box = _item_box(self.box, self.location, self.id)
        _require(
            self.reason in UNREADABLE_REASONS,
            f"{self.id}: reason must be one of {', '.join(UNREADABLE_REASONS)}",
        )
        _text(self.excerpt, f"{self.id}.excerpt")
        if self.reason not in WHOLE_DOCUMENT_REASONS:
            _require("row" in self.location, f"{self.id}: an unreadable row must name its row")

    @property
    def row(self) -> int | None:
        return self.location.get("row")

    def to_dict(self) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "location": dict(self.location),
            "reason": self.reason,
            "excerpt": self.excerpt,
        }
        if self.box is not None:
            data["box"] = list(self.box)
        return data

    @classmethod
    def from_dict(cls, data: Any) -> Unreadable:
        _require(isinstance(data, dict), "an unreadable item must be a mapping")
        required = {"id", "location", "reason"}
        missing = required - set(data)
        _require(not missing, f"unreadable item is missing: {', '.join(sorted(missing))}")
        _known_fields(data, required | {"excerpt", "box"}, str(data.get("id", "unreadable item")))
        return cls(**data)


@dataclass
class Extraction:
    """One extraction run. Immutable once committed (layout rule 11)."""

    id: str
    source: str
    source_sha256: str
    extractor_name: str
    extractor_version: int
    table: dict[str, Any]
    column_map: dict[str, int | None]
    rows_seen: int
    candidates: list[Candidate]
    unreadable: list[Unreadable]

    def __post_init__(self) -> None:
        _identifier(self.id, EXTRACTION_ID_PATTERN, "extraction id")
        _identifier(self.source, SOURCE_ID_PATTERN, f"{self.id}.source")
        _require(
            isinstance(self.source_sha256, str)
            and bool(SHA256_PATTERN.fullmatch(self.source_sha256)),
            f"{self.id}.source_sha256 must be 64 lowercase hexadecimal characters",
        )
        _text(self.extractor_name, f"{self.id}.extractor.name", required=True)
        _whole_number(self.extractor_version, f"{self.id}.extractor.version", minimum=1)
        _require(isinstance(self.table, dict), f"{self.id}.table must be a mapping")
        _known_fields(self.table, {"locator", "headers"}, f"{self.id}.table")
        _table_boxes(self.table.get("locator"), f"{self.id}.table.locator.boxes")
        headers = self.table.get("headers", [])
        _require(
            isinstance(headers, list) and all(isinstance(header, str) for header in headers),
            f"{self.id}.table.headers must be a list of text",
        )
        _require(isinstance(self.column_map, dict), f"{self.id}.column_map must be a mapping")
        _known_fields(self.column_map, set(EXTRACTION_FIELDS), f"{self.id}.column_map")
        for name, index in self.column_map.items():
            if index is not None:
                _whole_number(index, f"{self.id}.column_map.{name}")
        # A run that read nothing is not an empty success: a document with no
        # readable table is one unreadable item saying why.
        _whole_number(self.rows_seen, f"{self.id}.counts.rows_seen")
        _require(
            self.rows_seen >= 1,
            f"{self.id}: an extraction must account for at least one row. A document "
            "with no readable table is recorded as one unreadable item saying why.",
        )
        self._check_complete()

    @property
    def items(self) -> list[Candidate | Unreadable]:
        """Every candidate and unreadable item, in that order."""
        return [*self.candidates, *self.unreadable]

    def _check_complete(self) -> None:
        """The completeness invariant: every row is accounted for, exactly once."""
        ids = [item.id for item in self.items]
        _require(len(ids) == len(set(ids)), f"{self.id}: an item identifier is repeated")
        _require(
            self.rows_seen == len(self.candidates) + len(self.unreadable),
            f"{self.id}: rows_seen ({self.rows_seen}) must equal candidates "
            f"({len(self.candidates)}) plus unreadable items ({len(self.unreadable)}). "
            "An extractor that cannot account for a row must record it as unreadable.",
        )
        rows = [item.row for item in self.items if item.row is not None]
        _require(len(rows) == len(set(rows)), f"{self.id}: a table row appears more than once")
        _require(
            all(1 <= row <= self.rows_seen for row in rows),
            f"{self.id}: a row index is outside the table's {self.rows_seen} rows",
        )
        whole = [item for item in self.unreadable if item.row is None]
        _require(
            not whole or (len(whole) == 1 and not self.candidates and self.rows_seen == 1),
            f"{self.id}: an item without a row may only record a document with no readable table",
        )

    def item(self, item_id: str) -> Candidate | Unreadable | None:
        for item in self.items:
            if item.id == item_id:
                return item
        return None

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "source": self.source,
            "source_sha256": self.source_sha256,
            "extractor": {"name": self.extractor_name, "version": self.extractor_version},
            "table": dict(self.table),
            "column_map": dict(self.column_map),
            "counts": {
                "rows_seen": self.rows_seen,
                "candidates": len(self.candidates),
                "unreadable": len(self.unreadable),
            },
            "candidates": [candidate.to_dict() for candidate in self.candidates],
            "unreadable": [item.to_dict() for item in self.unreadable],
        }

    @classmethod
    def from_dict(cls, data: Any) -> Extraction:
        _require(isinstance(data, dict), "an extraction must be a mapping")
        required = {
            "id",
            "source",
            "source_sha256",
            "extractor",
            "table",
            "column_map",
            "counts",
            "candidates",
            "unreadable",
        }
        missing = required - set(data)
        _require(not missing, f"extraction is missing: {', '.join(sorted(missing))}")
        name = str(data.get("id", "extraction"))
        _known_fields(data, required, name)
        extractor = data["extractor"]
        _require(isinstance(extractor, dict), f"{name}.extractor must be a mapping")
        _known_fields(extractor, {"name", "version"}, f"{name}.extractor")
        counts = data["counts"]
        _require(isinstance(counts, dict), f"{name}.counts must be a mapping")
        _known_fields(counts, {"rows_seen", "candidates", "unreadable"}, f"{name}.counts")
        _require(
            isinstance(data["candidates"], list) and isinstance(data["unreadable"], list),
            f"{name}: candidates and unreadable must be lists",
        )
        candidates = [Candidate.from_dict(item) for item in data["candidates"]]
        unreadable = [Unreadable.from_dict(item) for item in data["unreadable"]]
        _require(
            counts.get("candidates") == len(candidates)
            and counts.get("unreadable") == len(unreadable),
            f"{name}: the recorded counts do not match the candidates and unreadable items",
        )
        return cls(
            id=data["id"],
            source=data["source"],
            source_sha256=data["source_sha256"],
            extractor_name=extractor.get("name"),
            extractor_version=extractor.get("version"),
            table=data["table"],
            column_map=data["column_map"],
            rows_seen=counts.get("rows_seen"),
            candidates=candidates,
            unreadable=unreadable,
        )


@dataclass
class ReviewEntry:
    """One CSO decision about one item, appended in its own commit."""

    item: str
    decision: str
    opened_version: str
    hazard: str | None = None
    hazards: list[str] = field(default_factory=list)
    reason: str = ""

    def __post_init__(self) -> None:
        _require(
            isinstance(self.item, str)
            and bool(
                CANDIDATE_ID_PATTERN.fullmatch(self.item)
                or UNREADABLE_ID_PATTERN.fullmatch(self.item)
            ),
            f"a review entry names an invalid item: {self.item!r}",
        )
        _require(
            self.decision in DECISIONS,
            f"{self.item}: decision must be one of {', '.join(DECISIONS)}",
        )
        _require(
            isinstance(self.opened_version, str)
            and bool(COMMIT_PATTERN.fullmatch(self.opened_version)),
            f"{self.item}: opened_version must be a full commit identifier",
        )
        _text(self.reason, f"{self.item}.reason")
        is_candidate = self.item.startswith("C-")
        _require(
            isinstance(self.hazards, list)
            and all(
                isinstance(h, str) and HAZARD_REFERENCE_PATTERN.fullmatch(h) for h in self.hazards
            ),
            f"{self.item}.hazards must be a list of hazard identifiers",
        )
        _require(
            len(set(self.hazards)) == len(self.hazards),
            f"{self.item}.hazards names a hazard twice",
        )
        # Either kind of item may be promoted, linked or left out (layout rule
        # 15). A promotion or a link names its hazards as a list; an entry
        # written before the list, naming one `hazard`, is still read.
        if self.decision in ("promoted", "linked"):
            if self.hazard is not None:
                _identifier(self.hazard, HAZARD_REFERENCE_PATTERN, f"{self.item}.hazard")
            _require(
                (self.hazard is None) != (not self.hazards),
                f"{self.item}: a {self.decision} entry names its hazards once, as `hazards`",
            )
        else:
            _require(
                self.hazard is None, f"{self.item}: only promoted or linked entries name a hazard"
            )
        # Turva no longer writes an acknowledgement, but one already in a
        # safety file's history is still read.
        if self.decision == "acknowledged":
            _require(not is_candidate, f"{self.item}: only an unreadable item can be acknowledged")
        _require(
            not self.hazards or self.decision in ("promoted", "linked", "acknowledged"),
            f"{self.item}: only a promotion, a link or an acknowledgement names hazards",
        )
        # Layout rule 13.
        if self.decision in ("excluded", "acknowledged", "revoked"):
            _require(
                bool(self.reason.strip()), f"{self.item}: a {self.decision} decision needs a reason"
            )

    @property
    def named_hazards(self) -> list[str]:
        return [self.hazard] if self.hazard else list(self.hazards)

    def to_dict(self) -> dict[str, Any]:
        data: dict[str, Any] = {"item": self.item, "decision": self.decision}
        if self.hazard:
            data["hazard"] = self.hazard
        if self.hazards:
            data["hazards"] = list(self.hazards)
        if self.reason:
            data["reason"] = self.reason
        data["opened_version"] = self.opened_version
        return data

    @classmethod
    def from_dict(cls, data: Any) -> ReviewEntry:
        _require(isinstance(data, dict), "a review entry must be a mapping")
        required = {"item", "decision", "opened_version"}
        missing = required - set(data)
        _require(not missing, f"review entry is missing: {', '.join(sorted(missing))}")
        _known_fields(
            data, required | {"hazard", "hazards", "reason"}, str(data.get("item", "entry"))
        )
        return cls(
            item=data["item"],
            decision=data["decision"],
            opened_version=data["opened_version"],
            hazard=data.get("hazard"),
            hazards=data.get("hazards", []),
            reason=data.get("reason", ""),
        )


def parse_reviews(data: Any) -> list[ReviewEntry]:
    """A review file: a list of entries, oldest first."""
    if data is None:
        return []
    _require(isinstance(data, list), "a review file must be a list of entries")
    return [ReviewEntry.from_dict(entry) for entry in data]


def effective_decisions(entries: list[ReviewEntry]) -> dict[str, ReviewEntry]:
    """Each item's standing decision: its latest entry, unless that was revoked.

    An item with no standing decision is outstanding.
    """
    standing: dict[str, ReviewEntry] = {}
    for entry in entries:
        if entry.decision == "revoked":
            standing.pop(entry.item, None)
        else:
            standing[entry.item] = entry
    return standing

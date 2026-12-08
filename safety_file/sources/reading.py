"""What the Word and PDF readers share: finding a hazard log, and its rows.

Each reader finds tables and their cells its own way. This module decides
which table is a hazard log, which column feeds which field, and how each
row becomes a candidate or an unreadable item, so the two can never differ
on what counts as a score or a row Turva could read.

A candidate's mapped fields are copies of its verbatim cells, never
rewritten. A score is kept only when its cell is exactly 1 to 5, and nothing
here derives a risk level.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from ..errors import ValidationError
from .models import EXTRACTION_FIELDS, Candidate, Extraction, Unreadable

#: Headings that name each field, compared after `heading` tidies them.
HEADINGS: dict[str, tuple[str, ...]] = {
    "supplier_id": (
        "ref",
        "reference",
        "id",
        "hazard id",
        "hazard ref",
        "hazard no",
        "no",
        "number",
    ),
    "title": ("hazard", "hazard name", "hazard title", "title", "hazard description"),
    "cause": ("cause", "causes"),
    "effect": ("effect", "effects"),
    "harm": ("harm", "potential harm", "harms"),
    "controls": ("controls", "control", "existing controls", "mitigation", "mitigations"),
    "severity": ("severity", "sev"),
    "likelihood": ("likelihood", "probability"),
}

#: Fields whose heading may carry more after it, such as "Severity (1-5)".
#: Only these: a short heading such as "No" would otherwise match "Notes".
PREFIXED = ("severity", "likelihood")

#: A table must map at least these to count as a hazard log.
REQUIRED = ("title",)
#: And at least this many fields in all, so a revision history never matches.
MINIMUM_FIELDS = 3

SCORE = re.compile(r"^[1-5]$")

NO_TABLE = (
    "No table with hazard log headings was found among the document's {count}. Its hazards "
    "may be in prose or in another document, and need transcribing by hand."
)
EMPTY_TABLE = (
    "The hazard log table has headings but no rows. Its hazards may be elsewhere in the "
    "document, and need transcribing by hand."
)


def heading(text: str) -> str:
    """A heading as compared: lower case, punctuation and extra spaces gone."""
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", text.lower()).split())


def guess_column_map(headers: list[str]) -> dict[str, int | None]:
    """Which column feeds each field, from the table's headings; None for none.

    Each column feeds one field at most, and the first heading that names a
    field wins. The CSO confirms or corrects this before any candidate is used.
    """
    tidied = [heading(header) for header in headers]
    taken: set[int] = set()
    found: dict[str, int | None] = {}

    for field in EXTRACTION_FIELDS:
        found[field] = None
        for index, tidy in enumerate(tidied):
            named = tidy in HEADINGS[field] or (
                field in PREFIXED and any(tidy.startswith(f"{name} ") for name in HEADINGS[field])
            )
            if index not in taken and named:
                found[field] = index
                taken.add(index)
                break

    return found


def is_hazard_table(column_map: Mapping[str, int | None]) -> bool:
    mapped = [field for field, index in column_map.items() if index is not None]
    return (
        all(column_map.get(field) is not None for field in REQUIRED)
        and len(mapped) >= MINIMUM_FIELDS
    )


def tables_text(count: int) -> str:
    return f"{count} table{'s' if count != 1 else ''}"


@dataclass(frozen=True)
class RunIdentity:
    """Which reader made a run, of which source, and the run's own identifier."""

    extractor_name: str
    extractor_version: int
    source_id: str
    source_sha256: str
    extraction_id: str


@dataclass(frozen=True)
class RowRead:
    """One table row as a reader found it."""

    cells: list[str]
    location: dict[str, int]
    #: Why the reader could not read it whole, or None if it could.
    unreadable_because: str | None = None
    #: Where it sits on its PDF page, as fractions of the page, if known.
    box: list[float] | None = None


def _score(cells: list[str], index: int | None, name: str, problems: list[str]) -> int | None:
    if index is None:
        problems.append(f"{name}_not_mapped")
        return None
    text = cells[index].strip() if index < len(cells) else ""
    if not text:
        problems.append(f"{name}_missing")
        return None
    if not SCORE.fullmatch(text):
        problems.append(f"{name}_not_integer")
        return None
    return int(text)


def _field(cells: list[str], index: int | None) -> str:
    return cells[index] if index is not None and index < len(cells) else ""


def _check_column_map(column_map: Mapping[str, int | None], width: int) -> None:
    """A map the CSO corrected must name real columns, each feeding one field."""
    unknown = set(column_map) - set(EXTRACTION_FIELDS)
    if unknown:
        raise ValidationError(f"The column map names unknown fields: {', '.join(sorted(unknown))}")
    used = [index for index in column_map.values() if index is not None]
    for index in used:
        if type(index) is not int or not 0 <= index < width:
            raise ValidationError(
                f"The column map names column {index}, which the table does not have"
            )
    if len(used) != len(set(used)):
        raise ValidationError("The column map uses one column for two fields")


def extraction(
    rows: list[RowRead],
    *,
    headers: list[str],
    column_map: Mapping[str, int | None],
    locator: dict[str, Any],
    run: RunIdentity,
) -> Extraction:
    """One run: every row as a candidate or an unreadable item, exactly once."""
    _check_column_map(column_map, len(headers))
    candidates: list[Candidate] = []
    unreadable: list[Unreadable] = []

    for row in rows:
        reason = row.unreadable_because
        if reason is None and not any(cell.strip() for cell in row.cells):
            reason = "unsupported_construct"
        if reason is not None:
            unreadable.append(
                Unreadable(
                    id=f"U-{len(unreadable) + 1:03d}",
                    location=row.location,
                    reason=reason,
                    excerpt=" / ".join(cell for cell in row.cells if cell.strip())[:500],
                    box=row.box,
                )
            )
            continue

        problems: list[str] = []
        severity = _score(row.cells, column_map.get("severity"), "severity", problems)
        likelihood = _score(row.cells, column_map.get("likelihood"), "likelihood", problems)
        candidates.append(
            Candidate(
                id=f"C-{len(candidates) + 1:03d}",
                location=row.location,
                cells=row.cells,
                supplier_id=_field(row.cells, column_map.get("supplier_id")),
                title=_field(row.cells, column_map.get("title")),
                cause=_field(row.cells, column_map.get("cause")),
                effect=_field(row.cells, column_map.get("effect")),
                harm=_field(row.cells, column_map.get("harm")),
                controls=_field(row.cells, column_map.get("controls")),
                severity=severity,
                likelihood=likelihood,
                problems=problems,
                box=row.box,
            )
        )

    return Extraction(
        id=run.extraction_id,
        source=run.source_id,
        source_sha256=run.source_sha256,
        extractor_name=run.extractor_name,
        extractor_version=run.extractor_version,
        table={"locator": locator, "headers": headers},
        column_map={field: column_map.get(field) for field in EXTRACTION_FIELDS},
        rows_seen=len(rows),
        candidates=candidates,
        unreadable=unreadable,
    )


def nothing_read(excerpt: str, reason: str, run: RunIdentity) -> Extraction:
    """A run of one unreadable item about the whole document, never an empty success."""
    return Extraction(
        id=run.extraction_id,
        source=run.source_id,
        source_sha256=run.source_sha256,
        extractor_name=run.extractor_name,
        extractor_version=run.extractor_version,
        table={"locator": {}, "headers": []},
        column_map=dict.fromkeys(EXTRACTION_FIELDS),
        rows_seen=1,
        candidates=[],
        unreadable=[Unreadable(id="U-001", location={"page": 1}, reason=reason, excerpt=excerpt)],
    )

"""Read the hazard table in a supplier's Word DCB0129.

Turva finds the table whose headings look like a hazard log, guesses which
column feeds which field, and turns each row into a candidate: the row's
verbatim cells, its location, and the mapped fields copied from them, never
rewritten. A row it cannot read whole, such as one with merged cells, is an
unreadable item with a reason. Every row is one or the other, exactly once,
and the `Extraction` model refuses a run that loses one (rejected case 8).

What Turva read is a proposal for a CSO to check against the original, not a
reading. A supplier's score is kept only when its cell is exactly 1 to 5;
nothing here derives a risk level.

The document is untrusted. `detect_media_type` bounds its size and its
package before `python-docx` opens it, and `python-docx` parses its XML with
entity resolution off; nothing is fetched, rendered or run.
"""

from __future__ import annotations

import io
import re
from collections.abc import Mapping
from typing import Any

import docx
from docx.oxml.table import CT_Row
from docx.table import Table

from ..errors import ValidationError
from .intake import DEFAULT_MAX_BYTES, DOCX, detect_media_type
from .models import EXTRACTION_FIELDS, Candidate, Extraction, Unreadable

EXTRACTOR_NAME = "turva-docx-table"
#: Bump when what this reads, or how, changes. Each run records it.
EXTRACTOR_VERSION = 1

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

#: Headings that name each field, compared after `_heading` tidies them.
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


def _heading(text: str) -> str:
    """A heading as compared: lower case, punctuation and extra spaces gone."""
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", text.lower()).split())


def guess_column_map(headers: list[str]) -> dict[str, int | None]:
    """Which column feeds each field, from the table's headings; None for none.

    Each column feeds one field at most, and the first heading that names a
    field wins. The CSO confirms or corrects this before any candidate is used.
    """
    tidied = [_heading(header) for header in headers]
    taken: set[int] = set()
    found: dict[str, int | None] = {}

    for field in EXTRACTION_FIELDS:
        found[field] = None
        for index, heading in enumerate(tidied):
            named = heading in HEADINGS[field] or (
                field in PREFIXED
                and any(heading.startswith(f"{name} ") for name in HEADINGS[field])
            )
            if index not in taken and named:
                found[field] = index
                taken.add(index)
                break

    return found


def _is_hazard_table(column_map: Mapping[str, int | None]) -> bool:
    mapped = [field for field, index in column_map.items() if index is not None]
    return (
        all(column_map.get(field) is not None for field in REQUIRED)
        and len(mapped) >= MINIMUM_FIELDS
    )


def _cells(row_element: CT_Row) -> list[Any]:
    """The row's own `w:tc` cells, not those of a table nested in one."""
    return [cell for cell in row_element.iter(f"{W}tc") if cell.getparent() is row_element]


def _paragraph_text(paragraph: Any) -> str:
    """A paragraph's text as written, keeping its line breaks and tabs."""
    parts = []

    for node in paragraph.iter(f"{W}t", f"{W}br", f"{W}cr", f"{W}tab"):
        if node.tag == f"{W}t":
            parts.append(node.text or "")
        elif node.tag == f"{W}tab":
            # A tab typed in a run, not a tab stop in the paragraph's settings.
            if node.getparent().tag == f"{W}r":
                parts.append("\t")
        else:
            parts.append("\n")

    return "".join(parts)


def _cell_texts(row_element: CT_Row) -> list[str]:
    """The verbatim text of each cell as written, one per `w:tc`, in order."""
    return [
        "\n".join(_paragraph_text(paragraph) for paragraph in cell.iter(f"{W}p"))
        for cell in _cells(row_element)
    ]


def _grid_value(properties: Any, name: str) -> int:
    found = properties.find(f"{W}{name}") if properties is not None else None
    value = found.get(f"{W}val") if found is not None else None
    return int(value) if isinstance(value, str) and value.isdigit() else 0


def _layout(row_element: CT_Row) -> list[tuple[int, int]]:
    """Where each cell sits on the table's grid: its first column and its width.

    A row is mapped only when this matches the heading row's. A row that
    skips a grid column, or a heading that spans two, would otherwise put
    each value under the wrong heading while every count still added up.
    """
    start = _grid_value(row_element.find(f"{W}trPr"), "gridBefore")
    layout = []

    for cell in _cells(row_element):
        span = max(1, _grid_value(cell.find(f"{W}tcPr"), "gridSpan"))
        layout.append((start, span))
        start += span

    return layout


def _unreadable_reason(row_element: CT_Row) -> str | None:
    """Why a row cannot be read whole, or None if it can."""
    for cell in _cells(row_element):
        properties = cell.find(f"{W}tcPr")
        if properties is not None and (
            properties.find(f"{W}gridSpan") is not None or properties.find(f"{W}vMerge") is not None
        ):
            return "merged_cells"
        if cell.find(f".//{W}tbl") is not None:
            return "unsupported_construct"
        if cell.find(f".//{W}drawing") is not None or cell.find(f".//{W}pict") is not None:
            return "image_only"
    return None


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


def read_word(
    data: bytes,
    *,
    source_id: str,
    source_sha256: str,
    extraction_id: str,
    column_map: Mapping[str, int | None] | None = None,
    max_bytes: int = DEFAULT_MAX_BYTES,
) -> Extraction:
    """One extraction run over a Word document's hazard table.

    With `column_map`, the CSO's map is used in place of the guess. A
    document with no hazard table is a run of one unreadable item saying so.
    """
    if detect_media_type(data, max_bytes=max_bytes) != DOCX:
        raise ValidationError("This reader takes a Word document only.")

    document = docx.Document(io.BytesIO(data))
    tables = list(document.tables)
    pieces = _hazard_tables(tables)

    if not pieces:
        return _no_table(
            _NO_TABLE.format(count=_tables(len(tables))), source_id, source_sha256, extraction_id
        )

    first_number, first = pieces[0]
    heading_row = first.rows[0]._tr
    headers = _cell_texts(heading_row)
    heading_layout = _layout(heading_row)
    mapping = dict(column_map) if column_map is not None else guess_column_map(headers)
    rows = [(number, row._tr) for number, table in pieces for row in table.rows[1:]]

    if not rows:
        return _no_table(_EMPTY_TABLE, source_id, source_sha256, extraction_id)

    candidates: list[Candidate] = []
    unreadable: list[Unreadable] = []

    # Rows are numbered on through every piece of a continued log, so each
    # is accounted for once across the whole run.
    for row_number, (table_number, element) in enumerate(rows, start=1):
        cells = _cell_texts(element)
        location = {"table": table_number, "row": row_number}
        reason = _unreadable_reason(element)
        if reason is None and _layout(element) != heading_layout:
            reason = "unsupported_construct"
        if reason is None and not any(cell.strip() for cell in cells):
            reason = "unsupported_construct"
        if reason is not None:
            unreadable.append(
                Unreadable(
                    id=f"U-{len(unreadable) + 1:03d}",
                    location=location,
                    reason=reason,
                    excerpt=" / ".join(cell for cell in cells if cell.strip())[:500],
                )
            )
            continue

        problems: list[str] = []
        severity = _score(cells, mapping.get("severity"), "severity", problems)
        likelihood = _score(cells, mapping.get("likelihood"), "likelihood", problems)
        candidates.append(
            Candidate(
                id=f"C-{len(candidates) + 1:03d}",
                location=location,
                cells=cells,
                supplier_id=_field(cells, mapping.get("supplier_id")),
                title=_field(cells, mapping.get("title")),
                cause=_field(cells, mapping.get("cause")),
                effect=_field(cells, mapping.get("effect")),
                harm=_field(cells, mapping.get("harm")),
                controls=_field(cells, mapping.get("controls")),
                severity=severity,
                likelihood=likelihood,
                problems=problems,
            )
        )

    locator: dict[str, Any] = (
        {"table": first_number}
        if len(pieces) == 1
        else {"tables": [number for number, _ in pieces]}
    )
    return Extraction(
        id=extraction_id,
        source=source_id,
        source_sha256=source_sha256,
        extractor_name=EXTRACTOR_NAME,
        extractor_version=EXTRACTOR_VERSION,
        table={"locator": locator, "headers": headers},
        column_map={field: mapping.get(field) for field in EXTRACTION_FIELDS},
        rows_seen=len(rows),
        candidates=candidates,
        unreadable=unreadable,
    )


def _hazard_tables(tables: list[Table]) -> list[tuple[int, Table]]:
    """The first hazard log table and any later table continuing it.

    A continuation repeats the same headings, as a log split across pages
    or sections does. Its rows count with the first table's, so none is
    passed over.
    """
    pieces: list[tuple[int, Table]] = []
    headings: list[str] | None = None

    for number, table in enumerate(tables, start=1):
        if not table.rows:
            continue
        these = [_heading(text) for text in _cell_texts(table.rows[0]._tr)]
        if headings is None:
            if _is_hazard_table(guess_column_map(these)):
                headings = these
                pieces.append((number, table))
        elif these == headings:
            pieces.append((number, table))

    return pieces


_NO_TABLE = (
    "No table with hazard log headings was found among the document's {count}. Its hazards "
    "may be in prose or in another document, and need transcribing by hand."
)
_EMPTY_TABLE = (
    "The hazard log table has headings but no rows. Its hazards may be elsewhere in the "
    "document, and need transcribing by hand."
)


def _tables(count: int) -> str:
    return f"{count} table{'s' if count != 1 else ''}"


def _no_table(excerpt: str, source_id: str, source_sha256: str, extraction_id: str) -> Extraction:
    """A run of one unreadable item, never an empty success."""
    return Extraction(
        id=extraction_id,
        source=source_id,
        source_sha256=source_sha256,
        extractor_name=EXTRACTOR_NAME,
        extractor_version=EXTRACTOR_VERSION,
        table={"locator": {}, "headers": []},
        column_map=dict.fromkeys(EXTRACTION_FIELDS),
        rows_seen=1,
        candidates=[],
        unreadable=[
            Unreadable(
                id="U-001",
                location={"page": 1},
                reason="outside_table",
                excerpt=excerpt,
            )
        ],
    )

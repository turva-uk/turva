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
from collections.abc import Mapping
from typing import Any

import docx
from docx.opc.exceptions import PackageNotFoundError
from docx.oxml.table import CT_Row
from docx.table import Table

from ..errors import ValidationError
from .intake import DEFAULT_MAX_BYTES, DOCX, detect_media_type
from .models import Extraction
from .reading import (
    EMPTY_TABLE,
    NO_TABLE,
    RowRead,
    RunIdentity,
    extraction,
    guess_column_map,
    heading,
    is_hazard_table,
    nothing_read,
    tables_text,
)

EXTRACTOR_NAME = "turva-docx-table"
#: Bump when what this reads, or how, changes. Each run records it.
EXTRACTOR_VERSION = 1

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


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

    try:
        document = docx.Document(io.BytesIO(data))
    except (SyntaxError, PackageNotFoundError, KeyError, ValueError) as exc:
        # The package passed the upload checks, but a part inside it does not
        # parse. lxml's XMLSyntaxError is a SyntaxError. Refused clearly,
        # never passed on as a crash.
        raise ValidationError(
            "The Word document could not be read: its contents are damaged. Ask the supplier "
            "for a fresh copy."
        ) from exc
    tables = list(document.tables)
    pieces = _hazard_tables(tables)
    run = RunIdentity(
        extractor_name=EXTRACTOR_NAME,
        extractor_version=EXTRACTOR_VERSION,
        source_id=source_id,
        source_sha256=source_sha256,
        extraction_id=extraction_id,
    )

    if not pieces:
        return nothing_read(NO_TABLE.format(count=tables_text(len(tables))), "outside_table", run)

    first_number, first = pieces[0]
    heading_row = first.rows[0]._tr
    headers = _cell_texts(heading_row)
    heading_layout = _layout(heading_row)
    mapping = dict(column_map) if column_map is not None else guess_column_map(headers)
    elements = [(number, row._tr) for number, table in pieces for row in table.rows[1:]]

    if not elements:
        return nothing_read(EMPTY_TABLE, "outside_table", run)

    # Rows are numbered on through every piece of a continued log, so each
    # is accounted for once across the whole run.
    rows = []
    for row_number, (table_number, element) in enumerate(elements, start=1):
        reason = _unreadable_reason(element)
        if reason is None and _layout(element) != heading_layout:
            reason = "unsupported_construct"
        rows.append(
            RowRead(
                cells=_cell_texts(element),
                location={"table": table_number, "row": row_number},
                unreadable_because=reason,
            )
        )

    locator: dict[str, Any] = (
        {"table": first_number}
        if len(pieces) == 1
        else {"tables": [number for number, _ in pieces]}
    )
    return extraction(rows, headers=headers, column_map=mapping, locator=locator, run=run)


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
        these = [heading(text) for text in _cell_texts(table.rows[0]._tr)]
        if headings is None:
            if is_hazard_table(guess_column_map(these)):
                headings = these
                pieces.append((number, table))
        elif these == headings:
            pieces.append((number, table))

    return pieces

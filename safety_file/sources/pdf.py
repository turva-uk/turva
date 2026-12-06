"""Read the hazard table in a supplier's text-layer PDF DCB0129.

A PDF has no tables of its own: `pdfplumber` rebuilds them from the ruling
lines and the positions of the text. That fails more often than a Word
table, so every row it cannot read whole is an unreadable item, and a PDF
with no text at all, such as a scan, is a run of one `no_text_layer` item.
OCR is out of scope.

A log split across pages that repeats its headings is read as one, its rows
numbered on from page to page, so none is passed over. Each row's location
names its page as well as its table.

The document is untrusted. `detect_media_type` bounds its size and refuses
an encrypted or incomplete PDF before `pdfplumber` opens it, and only text
and ruling lines are read: no script runs and nothing is fetched.
"""

from __future__ import annotations

import io
from collections.abc import Mapping
from typing import Any

import pdfplumber
from pdfminer.psparser import PSException
from pdfplumber.utils.exceptions import PdfminerException

from ..errors import ValidationError
from .intake import DEFAULT_MAX_BYTES, PDF, detect_media_type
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

EXTRACTOR_NAME = "turva-pdf-table"
#: Bump when what this reads, or how, changes. Each run records it.
EXTRACTOR_VERSION = 1

#: More pages than this is refused rather than read, to bound the work.
MAX_PAGES = 500

NO_TEXT = (
    "The PDF has no text to read: it is a scan or pictures of pages. Turva does not read "
    "text from images, so its hazards need transcribing by hand from the original."
)

Table = list[list[str | None]]


def _text(cell: str | None) -> str:
    return "" if cell is None else cell


def read_pdf(
    data: bytes,
    *,
    source_id: str,
    source_sha256: str,
    extraction_id: str,
    column_map: Mapping[str, int | None] | None = None,
    max_bytes: int = DEFAULT_MAX_BYTES,
) -> Extraction:
    """One extraction run over a PDF's hazard table.

    With `column_map`, the CSO's map is used in place of the guess. A PDF
    with no text, or no hazard table, is a run of one unreadable item saying so.
    """
    if detect_media_type(data, max_bytes=max_bytes) != PDF:
        raise ValidationError("This reader takes a PDF only.")

    run = RunIdentity(
        extractor_name=EXTRACTOR_NAME,
        extractor_version=EXTRACTOR_VERSION,
        source_id=source_id,
        source_sha256=source_sha256,
        extraction_id=extraction_id,
    )
    try:
        found = _tables_in(data)
    except (PdfminerException, PSException, KeyError, ValueError, TypeError) as exc:
        # pdfminer's errors for a body it cannot parse. Refused clearly,
        # never passed on as a crash or read as an empty document.
        raise ValidationError(
            "The PDF could not be read: its contents are damaged. Ask the supplier for a fresh copy."
        ) from exc
    if found is None:
        return nothing_read(NO_TEXT, "no_text_layer", run)

    pieces = _hazard_tables(found)
    if not pieces:
        return nothing_read(NO_TABLE.format(count=tables_text(len(found))), "outside_table", run)

    headers = [_text(cell) for cell in pieces[0][2][0]]
    mapping = dict(column_map) if column_map is not None else guess_column_map(headers)
    rows: list[RowRead] = []

    for page_number, table_number, table in pieces:
        for cells in table[1:]:
            rows.append(
                RowRead(
                    cells=[_text(cell) for cell in cells],
                    location={"page": page_number, "table": table_number, "row": len(rows) + 1},
                    unreadable_because=_unreadable_reason(cells, len(headers)),
                )
            )

    if not rows:
        return nothing_read(EMPTY_TABLE, "outside_table", run)

    locator: dict[str, Any] = {
        "pages": sorted({page for page, _, _ in pieces}),
        "tables": [number for _, number, _ in pieces],
    }
    return extraction(rows, headers=headers, column_map=mapping, locator=locator, run=run)


def _tables_in(data: bytes) -> list[tuple[int, int, Table]] | None:
    """Every table on every page, numbered through the document; None for no text."""
    found: list[tuple[int, int, Table]] = []

    with pdfplumber.open(io.BytesIO(data)) as document:
        if len(document.pages) > MAX_PAGES:
            raise ValidationError(
                f"The PDF has {len(document.pages)} pages, more than Turva reads ({MAX_PAGES})."
            )
        if not any(page.chars for page in document.pages):
            return None

        for page_number, page in enumerate(document.pages, start=1):
            for table in page.extract_tables():
                found.append((page_number, len(found) + 1, table))

    return found


def _unreadable_reason(cells: list[str | None], width: int) -> str | None:
    """Why a rebuilt row cannot be read whole, or None if it can.

    `pdfplumber` gives None for a cell another cell spans, and a row with
    more or fewer cells than the headings cannot be lined up with them.
    """
    if any(cell is None for cell in cells):
        return "merged_cells"
    if len(cells) != width:
        return "unsupported_construct"
    return None


def _hazard_tables(found: list[tuple[int, int, Table]]) -> list[tuple[int, int, Table]]:
    """The first hazard log table and any later one repeating its headings."""
    pieces: list[tuple[int, int, Table]] = []
    headings: list[str] | None = None

    for page_number, table_number, table in found:
        if not table:
            continue
        these = [heading(_text(cell)) for cell in table[0]]
        if headings is None:
            if is_hazard_table(guess_column_map(these)):
                headings = these
                pieces.append((page_number, table_number, table))
        elif these == headings:
            pieces.append((page_number, table_number, table))

    return pieces

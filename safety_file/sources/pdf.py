"""Read the hazard table in a supplier's text-layer PDF DCB0129.

A PDF has no tables of its own: `pdfplumber` rebuilds them from the ruling
lines and the positions of the text. That fails more often than a Word
table, so every row it cannot read whole is an unreadable item, and a PDF
with no text at all, such as a scan, is a run of one `no_text_layer` item.
OCR is out of scope.

A log split across pages that repeats its headings is read as one, its rows
numbered on from page to page, so none is passed over. Each row's location
names its page as well as its table.

Each row, and each table read, also records its box: where it sits on its
page, as fractions of the page as it is shown, so the reading pages can
outline it on a picture of the page. A rotated page records no boxes,
rather than boxes in the wrong place.

The document is untrusted. `detect_media_type` bounds its size and refuses
an encrypted or incomplete PDF before `pdfplumber` opens it, and only text
and ruling lines are read: no script runs and nothing is fetched.
"""

from __future__ import annotations

import io
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Protocol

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
    join_heading,
    nothing_read,
    tables_text,
)

EXTRACTOR_NAME = "turva-pdf-table"
#: Bump when what this reads, or how, changes. Each run records it.
#: Version 2 records where each table and row sits on its page.
#: Version 3 reads a two-row heading as one heading per column.
EXTRACTOR_VERSION = 3

#: More pages than this is refused rather than read, to bound the work.
MAX_PAGES = 500

NO_TEXT = (
    "The PDF has no text to read: it is a scan or pictures of pages. Turva does not read "
    "text from images, so its hazards need transcribing by hand from the original."
)

Table = list[list[str | None]]
Box = list[float]


@dataclass(frozen=True)
class FoundTable:
    """One table `pdfplumber` rebuilt, with where it and its rows sit."""

    page: int
    number: int
    rows: Table
    #: The table's box, or None on a page whose boxes Turva does not record.
    box: Box | None
    #: Each row's box, in the same order as `rows`, or None.
    row_boxes: list[Box | None]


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

    headers = _headings(pieces[0].rows)
    mapping = dict(column_map) if column_map is not None else guess_column_map(headers)
    rows: list[RowRead] = []

    for piece in pieces:
        for cells, box in zip(piece.rows[1:], piece.row_boxes[1:], strict=True):
            rows.append(
                RowRead(
                    cells=[_text(cell) for cell in cells],
                    location={"page": piece.page, "table": piece.number, "row": len(rows) + 1},
                    unreadable_because=_unreadable_reason(cells, len(headers)),
                    box=box,
                )
            )

    if not rows:
        return nothing_read(EMPTY_TABLE, "outside_table", run)

    locator: dict[str, Any] = {
        "pages": sorted({piece.page for piece in pieces}),
        "tables": [piece.number for piece in pieces],
    }
    boxes = [{"page": piece.page, "box": piece.box} for piece in pieces if piece.box is not None]
    if boxes:
        locator["boxes"] = boxes
    return extraction(rows, headers=headers, column_map=mapping, locator=locator, run=run)


class _Shown(Protocol):
    """What `_box_on` needs of a page: which way up it is, and what is shown of it."""

    @property
    def rotation(self) -> int: ...

    @property
    def cropbox(self) -> tuple[float, float, float, float]: ...


def _box_on(page: _Shown, bbox: tuple[float, float, float, float]) -> Box | None:
    """`bbox` as fractions of the page as it is shown, or None if Turva cannot place it.

    A picture of the page shows its crop box, so the box is measured from
    that. A rotated page is not placed: `pdfplumber` and the picture would
    disagree about which way is up.
    """
    if page.rotation:
        return None
    left, top, right, bottom = page.cropbox
    width, height = right - left, bottom - top
    if width <= 0 or height <= 0:
        return None

    def share(value: float, start: float, size: float) -> float:
        return round(min(max((value - start) / size, 0.0), 1.0), 4)

    box = [
        share(bbox[0], left, width),
        share(bbox[1], top, height),
        share(bbox[2], left, width),
        share(bbox[3], top, height),
    ]
    if box[0] >= box[2] or box[1] >= box[3]:
        return None
    return box


def _tables_in(data: bytes) -> list[FoundTable] | None:
    """Every table on every page, numbered through the document; None for no text."""
    found: list[FoundTable] = []

    with pdfplumber.open(io.BytesIO(data)) as document:
        if len(document.pages) > MAX_PAGES:
            raise ValidationError(
                f"The PDF has {len(document.pages)} pages, more than Turva reads ({MAX_PAGES})."
            )
        if not any(page.chars for page in document.pages):
            return None

        for page_number, page in enumerate(document.pages, start=1):
            # `extract_tables` is `extract` over `find_tables`: the same
            # tables, with where each one and its rows sit.
            for table in page.find_tables():
                found.append(
                    FoundTable(
                        page=page_number,
                        number=len(found) + 1,
                        rows=table.extract(),
                        box=_box_on(page, table.bbox),
                        row_boxes=[_box_on(page, row.bbox) for row in table.rows],
                    )
                )

    return found


def _headings(rows: list[list[str | None]]) -> list[str]:
    """The log's headings, one per column, reading a two-row heading as one.

    `pdfplumber` gives None for a cell another spans. A first row with a cell
    spanning across, such as "Initial risk" over three columns, and a second
    row with cells carried down from it is a two-row heading: each column's
    heading is the two joined, "Initial risk Severity". The second row is
    still a row of the table, accounted for as one, merged.
    """
    first = rows[0]
    headers = [_text(cell) for cell in first]
    if len(rows) < 2 or None not in first:
        return headers

    second = rows[1]
    carried_down = any(
        below is None and above is not None for above, below in zip(first, second, strict=False)
    )
    if len(second) != len(first) or not carried_down:
        return headers

    joined: list[str] = []
    above = ""
    for top, below in zip(first, second, strict=True):
        if top is not None:
            above = _text(top)
        joined.append(join_heading(above, _text(below)))

    return joined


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


def _hazard_tables(found: list[FoundTable]) -> list[FoundTable]:
    """The first hazard log table and any later one repeating its headings."""
    pieces: list[FoundTable] = []
    headings: list[str] | None = None

    for table in found:
        if not table.rows:
            continue
        these = [heading(_text(cell)) for cell in table.rows[0]]
        if headings is None:
            if is_hazard_table(guess_column_map(these)):
                headings = these
                pieces.append(table)
        elif these == headings:
            pieces.append(table)

    return pieces

"""Read the hazard table in a supplier's text-layer PDF DCB0129.

A PDF has no tables of its own: `pdfplumber` rebuilds them from the ruling
lines and the positions of the text. That fails more often than a Word
table, so every row it cannot read whole is an unreadable item, and a PDF
with no text at all, such as a scan, is a run of one `no_text_layer` item.
OCR is out of scope.

A log split across pages that repeats its headings is read as one, its rows
numbered on from page to page, so none is passed over. Each row's location
names its page as well as its table. A page among the log's pages with no
text, such as a scanned page, is counted in its place as one unreadable row,
so whatever it holds is never passed over without a word.

A watermark, such as "DRAFT" written large and at an angle across each page,
is left out before the tables are rebuilt, so its letters never land in a
cell. The pictures of the pages still show it.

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
    choose_log,
    extraction,
    guess_column_map,
    heading,
    join_heading,
    nothing_read,
    tables_text,
)

EXTRACTOR_NAME = "turva-pdf-table"
#: Bump when what this reads, or how, changes. Each run records it.
#: Version 2 records where each table and row sits on its page.
#: Version 3 reads a two-row heading as one heading per column, leaves out a
#: watermark's letters, counts a page with no text among the log's pages, and
#: marks a row with a cell merged down, or a table or a picture inside it.
EXTRACTOR_VERSION = 3

#: More pages than this is refused rather than read, to bound the work.
MAX_PAGES = 500

#: A character this many times the size of the page's usual text is a
#: watermark's, not a cell's. A heading or a title is at most about two and a
#: half times body text; a watermark is many times more.
WATERMARK_SIZE = 4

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
    #: Why each row cannot be read whole from how it is drawn, or None: a
    #: cell merged down into the next row, a table or a picture inside it.
    row_reasons: list[str | None]


@dataclass(frozen=True)
class Found:
    """Every table in a PDF, and the pages it has with no text on them."""

    tables: list[FoundTable]
    #: Each page with no text but something drawn on it, such as a scan, and
    #: its box: the whole page, or None where Turva does not record boxes.
    without_text: dict[int, Box | None]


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
        document = _tables_in(data)
    except (PdfminerException, PSException, KeyError, ValueError, TypeError) as exc:
        # pdfminer's errors for a body it cannot parse. Refused clearly,
        # never passed on as a crash or read as an empty document.
        raise ValidationError(
            "The PDF could not be read: its contents are damaged. Ask the supplier for a fresh copy."
        ) from exc
    if document is None:
        return nothing_read(NO_TEXT, "no_text_layer", run)

    pieces = _hazard_tables(document.tables)
    if not pieces:
        return nothing_read(
            NO_TABLE.format(count=tables_text(len(document.tables))), "outside_table", run
        )

    headers = _headings(pieces[0].rows)
    mapping = dict(column_map) if column_map is not None else guess_column_map(headers)
    rows: list[RowRead] = []
    # A page with no text between the log's first page and its last may hold
    # more of the log, so it is counted where it falls.
    gaps = sorted(page for page in document.without_text if pieces[0].page < page < pieces[-1].page)

    for piece in pieces:
        while gaps and gaps[0] < piece.page:
            page = gaps.pop(0)
            rows.append(
                RowRead(
                    cells=[],
                    location={"page": page, "row": len(rows) + 1},
                    unreadable_because="no_text_layer",
                    box=document.without_text[page],
                )
            )
        for cells, box, drawn in zip(
            piece.rows[1:], piece.row_boxes[1:], piece.row_reasons[1:], strict=True
        ):
            rows.append(
                RowRead(
                    cells=[_text(cell) for cell in cells],
                    location={"page": piece.page, "table": piece.number, "row": len(rows) + 1},
                    unreadable_because=_unreadable_reason(cells, len(headers)) or drawn,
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


def _is_watermark(char: dict[str, Any], usual: float) -> bool:
    """Whether a character is a watermark's: set at a slant, or far larger than the text.

    A character turned a quarter or half turn, such as a heading written up a
    narrow column, is kept: only a slant, as a watermark across the page is
    drawn, is left out.
    """
    a, b, c, d = (char["matrix"][index] for index in range(4))
    slanted = not ((abs(b) < 1e-3 and abs(c) < 1e-3) or (abs(a) < 1e-3 and abs(d) < 1e-3))

    return slanted or char["size"] > usual * WATERMARK_SIZE


def _without_watermark(page: Any) -> Any:
    """The page with any watermark's characters left out, so none lands in a cell."""
    sizes = sorted(char["size"] for char in page.chars)
    usual = sizes[len(sizes) // 2]

    return page.filter(
        lambda obj: obj.get("object_type") != "char" or not _is_watermark(obj, usual)
    )


def _tables_in(data: bytes) -> Found | None:
    """Every table on every page, numbered through the document; None for no text."""
    found: list[FoundTable] = []
    without_text: dict[int, Box | None] = {}

    with pdfplumber.open(io.BytesIO(data)) as document:
        if len(document.pages) > MAX_PAGES:
            raise ValidationError(
                f"The PDF has {len(document.pages)} pages, more than Turva reads ({MAX_PAGES})."
            )
        if not any(page.chars for page in document.pages):
            return None

        for page_number, page in enumerate(document.pages, start=1):
            if not page.chars:
                # An empty page holds nothing to lose; a scan or a drawing does.
                if any(page.objects.values()):
                    without_text[page_number] = _box_on(page, page.cropbox)
                continue

            # `extract_tables` is `extract` over `find_tables`: the same
            # tables, with where each one and its rows sit.
            tables = _without_watermark(page).find_tables()
            pictures = [
                (image["x0"], image["top"], image["x1"], image["bottom"]) for image in page.images
            ]
            for table in tables:
                others = [other.bbox for other in tables if other is not table]
                found.append(
                    FoundTable(
                        page=page_number,
                        number=len(found) + 1,
                        rows=table.extract(),
                        box=_box_on(page, table.bbox),
                        row_boxes=[_box_on(page, row.bbox) for row in table.rows],
                        row_reasons=[
                            _drawn_reason(table.rows, index, others, pictures)
                            for index in range(len(table.rows))
                        ],
                    )
                )

    return Found(found, without_text)


#: How far, in points, one box may stray past another and still sit inside it.
SLACK = 1.0

Bounds = tuple[float, float, float, float]


def _inside(inner: Bounds, outer: Bounds) -> bool:
    """Whether a box, in `pdfplumber`'s points from the top left, sits inside another."""
    return (
        inner[0] >= outer[0] - SLACK
        and inner[1] >= outer[1] - SLACK
        and inner[2] <= outer[2] + SLACK
        and inner[3] <= outer[3] + SLACK
    )


def _drawn_reason(
    rows: list[Any], index: int, others: list[Bounds], pictures: list[Bounds]
) -> str | None:
    """Why a row cannot be read whole from how it is drawn, or None if it can.

    `pdfplumber` gives None for a cell that another covers, which marks the
    row a merged cell runs down into, but not the row it starts in: that row
    is marked here, by a cell reaching past the top of the row below. A
    table or a picture inside the row is found by its box, as Word's reader
    finds one inside a cell. Only one wholly inside the row counts, so a
    picture behind the whole page does not mark every row.
    """
    row = rows[index]
    if index + 1 < len(rows):
        below = rows[index + 1].bbox[1]
        if any(cell is not None and cell[3] > below + SLACK for cell in row.cells):
            return "merged_cells"
    if any(_inside(box, row.bbox) for box in others):
        return "unsupported_construct"
    if any(_inside(box, row.bbox) for box in pictures):
        return "image_only"
    return None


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
    """The hazard log's table, and any later one repeating its headings."""
    headings = [
        [heading(text) for text in _headings(table.rows)] if table.rows else None for table in found
    ]

    return [found[place] for place in choose_log(headings)]

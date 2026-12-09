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
from collections.abc import Iterator, Mapping
from dataclasses import dataclass, field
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
    choose_log,
    extraction,
    guess_column_map,
    heading,
    join_heading,
    nothing_read,
    tables_text,
)
from .symbol_font import SYMBOL

EXTRACTOR_NAME = "turva-docx-table"
#: Bump when what this reads, or how, changes. Each run records it.
#: Version 2 reads a two-row heading as one heading per column, reads rows
#: and cells inside a content control, keeps characters Word stores as
#: elements, reads moved text only where it went, and takes the table whose
#: headings map the most fields.
EXTRACTOR_VERSION = 2

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _content(element: Any) -> Any:
    """What a content control or custom XML wrapper holds, or None for anything else."""
    if element.tag == f"{W}sdt":
        return element.find(f"{W}sdtContent")
    if element.tag == f"{W}customXml":
        return element
    return None


def _wrapped(element: Any, tag: str) -> Iterator[Any]:
    """The rows or cells a content control wraps, however deeply nested."""
    content = _content(element)
    if content is None:
        return
    for child in content:
        if child.tag == tag:
            yield child
        else:
            yield from _wrapped(child, tag)


def _rows(table: Any) -> list[Any]:
    """A `w:tbl`'s own rows, in order, with any a content control wraps.

    `python-docx`'s `table.rows` leaves out a row inside a content control,
    which would drop it without a word and number every row after it one
    too low.
    """
    rows: list[Any] = []

    for child in table:
        if child.tag == f"{W}tr":
            rows.append(child)
        else:
            rows.extend(_wrapped(child, f"{W}tr"))

    return rows


def _cells(row_element: CT_Row) -> list[Any]:
    """The row's own `w:tc` cells, with any a content control wraps.

    Never the cells of a table nested in one of them.
    """
    cells: list[Any] = []

    for child in row_element:
        if child.tag == f"{W}tc":
            cells.append(child)
        else:
            cells.extend(_wrapped(child, f"{W}tc"))

    return cells


#: The elements that carry a paragraph's text, in the order they are read.
TEXT_NODES = (
    f"{W}t",
    f"{W}br",
    f"{W}cr",
    f"{W}tab",
    f"{W}noBreakHyphen",
    f"{W}sym",
)
#: Text no longer in the document: deleted, or moved away, with tracked changes on.
GONE = (f"{W}del", f"{W}moveFrom")
NON_BREAKING_HYPHEN = "\u2011"
#: Shown for a symbol-font character Turva has no table for, so it is not lost.
UNKNOWN_SYMBOL = "\ufffd"


def _symbol(node: Any) -> str:
    """The character a `w:sym` draws, such as "≤" in the Symbol font.

    Word stores a Symbol character as a code from F020 to F0FF, or 20 to FF.
    A code in any other font, such as Wingdings, has no character Turva can
    name, so it is shown as the replacement character, never dropped.
    """
    font = (node.get(f"{W}font") or "").strip().lower()
    code = node.get(f"{W}char") or ""
    if font != "symbol" or not re.fullmatch(r"[0-9A-Fa-f]{1,4}", code):
        return UNKNOWN_SYMBOL

    value = int(code, 16)
    if 0xF000 <= value <= 0xF0FF:
        value -= 0xF000

    return SYMBOL.get(value, UNKNOWN_SYMBOL)


def _node_text(node: Any) -> str | None:
    """The text one of `TEXT_NODES` adds to its paragraph, or None for none.

    Text deleted or moved away with tracked changes on is gone from the
    document, so it adds nothing. Moved text is read where it went.
    """
    if any(True for _ in node.iterancestors(*GONE)):
        return None
    if node.tag == f"{W}t":
        return node.text or ""
    if node.tag == f"{W}tab":
        # A tab typed in a run, not a tab stop in the paragraph's settings.
        return "\t" if node.getparent().tag == f"{W}r" else None
    if node.tag == f"{W}noBreakHyphen":
        return NON_BREAKING_HYPHEN
    if node.tag == f"{W}sym":
        return _symbol(node)
    return "\n"


def _paragraph_text(paragraph: Any) -> str:
    """A paragraph's text as written, keeping its line breaks and tabs."""
    parts = []

    for node in paragraph.iter(*TEXT_NODES):
        text = _node_text(node)
        if text is not None:
            parts.append(text)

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
    return int(value) if isinstance(value, str) and _plain_digits(value) else 0


def _plain_digits(value: str) -> bool:
    """Digits 0 to 9 only. `str.isdigit` also accepts "²", which `int` refuses."""
    return value.isascii() and value.isdigit()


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


def _continues_down(cell: Any) -> bool:
    """Whether a cell carries on a cell merged down from the row above."""
    properties = cell.find(f"{W}tcPr")
    merge = properties.find(f"{W}vMerge") if properties is not None else None

    return merge is not None and merge.get(f"{W}val") in (None, "continue")


def _headings(rows: list[Any]) -> tuple[list[str], list[tuple[int, int]]]:
    """The log's headings, one per column, and the cell layout its rows line up with.

    A two-row heading, such as "Initial risk" spanning "Severity",
    "Likelihood" and "Risk" in the row below, is read as one heading per
    grid column, "Initial risk Severity", and rows are lined up with the
    lower row, which has a cell for every column. Its second row is still a
    row of the table, and is accounted for as one, merged.
    """
    first = rows[0]
    headers = _cell_texts(first)
    layout = _layout(first)
    if len(rows) < 2 or all(span == 1 for _, span in layout):
        return headers, layout

    second = rows[1]
    lower = _layout(second)
    below = _cells(second)
    # The row below is a heading only if it carries the cells above down,
    # so a row of hazards under a spanned heading is never taken for one.
    if any(span != 1 for _, span in lower) or not any(_continues_down(cell) for cell in below):
        return headers, layout

    above: dict[int, str] = {}
    for (start, span), text in zip(layout, headers, strict=True):
        for column in range(start, start + span):
            above[column] = text

    joined = [
        join_heading(above.get(column, ""), "" if _continues_down(cell) else text)
        for (column, _), cell, text in zip(lower, below, _cell_texts(second), strict=True)
    ]

    return joined, lower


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
    headers, heading_layout = _headings(_rows(first._tbl))
    mapping = dict(column_map) if column_map is not None else guess_column_map(headers)
    elements = [(number, row) for number, table in pieces for row in _rows(table._tbl)[1:]]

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
    """The hazard log's table, and any later one repeating its headings, by number."""
    headings: list[list[str] | None] = []

    for table in tables:
        rows = _rows(table._tbl)
        headings.append([heading(text) for text in _headings(rows)[0]] if rows else None)

    return [(place + 1, tables[place]) for place in choose_log(headings)]


# ------------------------------------------------------------ the whole document
#
# The reading pages show the whole document, so the CSO can see where Turva
# took each row from and look around it: an old hazard log early on, and the
# current one further down. What is shown is the document as Turva read it,
# built from the same parse and the same helpers as `read_word`, so a
# reading's "table 4, row 3" is table 4, row 3 here, with no matching by text.
# It only reads: nothing is added to the document, and nothing here is saved.

#: Bump when what the walk shows, or how, changes, so a kept walk is not reused.
#: Version 2 reads rows and cells inside a content control, and text the way
#: version 2 of the reader does.
WALK_VERSION = 2
#: A picture larger than this is not redrawn, so a picture made to exhaust the
#: server fails before its pixels are decoded.
MAX_PICTURE_PIXELS = 20_000_000
MAX_PICTURE_BYTES = 10 * 1024 * 1024
#: The only picture formats opened. EPS is never among them: Pillow would run
#: Ghostscript for it.
PICTURE_FORMATS = ("PNG", "JPEG", "GIF", "BMP", "TIFF")

A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
WP = "{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}"
V = "{urn:schemas-microsoft-com:vml}"
MC = "{http://schemas.openxmlformats.org/markup-compatibility/2006}"
EMU_PER_PIXEL = 9525
HEADING_STYLE = re.compile(r"^heading ([1-9])$")


@dataclass(frozen=True)
class Picture:
    """A picture in its place: its number in the document, and its size in pixels."""

    number: int
    width: int | None
    height: int | None

    def to_dict(self) -> dict[str, Any]:
        return {"picture": self.number, "width": self.width, "height": self.height}


@dataclass(frozen=True)
class Text:
    """A stretch of a paragraph's text with one formatting."""

    text: str
    bold: bool = False
    italic: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {"text": self.text, "bold": self.bold, "italic": self.italic}


@dataclass(frozen=True)
class Paragraph:
    """A paragraph, a heading (`heading` is its level) or a list item."""

    pieces: tuple[Text | Picture, ...]
    heading: int | None = None
    list_level: int | None = None

    @property
    def text(self) -> str:
        return "".join(piece.text for piece in self.pieces if isinstance(piece, Text))

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": "paragraph",
            "pieces": [piece.to_dict() for piece in self.pieces],
            "heading": self.heading,
            "list_level": self.list_level,
        }


@dataclass(frozen=True)
class Cell:
    """A table cell: its paragraphs, as `read_word` takes them, and its shape.

    `read` would be false for a cell `read_word` never sees. Since walk
    version 2 it reads every cell, those inside a content control included,
    so the flag stays true; it is kept so the page's data keeps its shape.
    """

    paragraphs: tuple[Paragraph, ...]
    span: int = 1
    continues_above: bool = False
    read: bool = True

    def to_dict(self) -> dict[str, Any]:
        return {
            "paragraphs": [paragraph.to_dict() for paragraph in self.paragraphs],
            "span": self.span,
            "continues_above": self.continues_above,
            "read": self.read,
        }


@dataclass(frozen=True)
class Row:
    """A table row. `index` counts the rows `read_word` sees, from 0 for the heading row."""

    index: int | None
    cells: tuple[Cell, ...]

    def to_dict(self) -> dict[str, Any]:
        return {"index": self.index, "cells": [cell.to_dict() for cell in self.cells]}


@dataclass(frozen=True)
class WalkedTable:
    """A table. `number` is `read_word`'s table number, or None for one it never sees."""

    number: int | None
    rows: tuple[Row, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": "table",
            "number": self.number,
            "rows": [row.to_dict() for row in self.rows],
        }


@dataclass(frozen=True)
class Break:
    """A page or section break."""

    def to_dict(self) -> dict[str, Any]:
        return {"kind": "break"}


Block = Paragraph | WalkedTable | Break


@dataclass
class WordDocument:
    """The whole document as Turva read it. `pictures` holds each picture's
    relationship id, by number from 1, or None for a linked one, which is
    never fetched."""

    blocks: list[Block]
    pictures: list[str | None] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {"walk_version": WALK_VERSION, "blocks": [block.to_dict() for block in self.blocks]}


def _switched_on(properties: Any, name: str) -> bool:
    found = properties.find(f"{W}{name}") if properties is not None else None
    if found is None:
        return False
    return found.get(f"{W}val", "true").lower() not in {"0", "false", "off"}


def _emu(value: str | None) -> int | None:
    return round(int(value) / EMU_PER_PIXEL) if value and _plain_digits(value) else None


def _vml_length(style: str, name: str) -> int | None:
    found = re.search(rf"(?:^|;)\s*{name}\s*:\s*([0-9.]+)(pt|px|in)?", style)
    if found is None:
        return None
    size = float(found.group(1))
    return round(size * {"pt": 96 / 72, "in": 96.0}.get(found.group(2) or "px", 1.0))


class _Walker:
    """One walk through a document, numbering its tables and pictures in order."""

    def __init__(self, document: Any) -> None:
        self.styles = {style.style_id: (style.name or "").lower() for style in document.styles}
        self.pictures: list[str | None] = []
        self.tables = 0

    def blocks(self, container: Any, *, numbered: bool) -> Iterator[Block]:
        for child in container:
            if child.tag == f"{W}p":
                yield self.paragraph(child)
                if _breaks_page(child):
                    yield Break()
            elif child.tag == f"{W}tbl":
                number = None
                if numbered:
                    # Only a table directly in the body is in `document.tables`.
                    self.tables += 1
                    number = self.tables
                yield self.table(child, number)
            else:
                content = _content(child)
                if content is not None:
                    yield from self.blocks(content, numbered=False)

    def paragraph(self, element: Any) -> Paragraph:
        properties = element.find(f"{W}pPr")
        style_id = None
        if properties is not None and properties.find(f"{W}pStyle") is not None:
            style_id = properties.find(f"{W}pStyle").get(f"{W}val")
        style = self.styles.get(style_id, "") if style_id else ""

        heading_level = None
        matched = HEADING_STYLE.match(style)
        if matched:
            heading_level = int(matched.group(1))
        elif style == "title":
            heading_level = 1

        list_level = None
        numbering = properties.find(f"{W}numPr") if properties is not None else None
        if numbering is not None and _grid_value(numbering, "numId"):
            list_level = _grid_value(numbering, "ilvl")
        elif style.startswith("list"):
            list_level = 0

        return Paragraph(tuple(self.pieces(element)), heading_level, list_level)

    def pieces(self, paragraph: Any) -> list[Text | Picture]:
        """The paragraph's text, exactly as `_paragraph_text` reads it, with its pictures."""
        pieces: list[Text | Picture] = []

        for node in paragraph.iter(*TEXT_NODES, f"{W}drawing", f"{W}pict"):
            if node.tag in (f"{W}drawing", f"{W}pict"):
                picture = self.picture(node)
                if picture is not None:
                    pieces.append(picture)
                continue
            text = _node_text(node)
            if text is None:
                continue

            run = node.getparent()
            properties = run.find(f"{W}rPr") if run.tag == f"{W}r" else None
            piece = Text(text, _switched_on(properties, "b"), _switched_on(properties, "i"))
            last = pieces[-1] if pieces else None
            if isinstance(last, Text) and (last.bold, last.italic) == (piece.bold, piece.italic):
                pieces[-1] = Text(last.text + text, last.bold, last.italic)
            else:
                pieces.append(piece)

        return pieces

    def picture(self, node: Any) -> Picture | None:
        # Word writes a drawing with an older VML copy beside it for old
        # readers. Only one is shown.
        if any(ancestor.tag == f"{MC}Fallback" for ancestor in node.iterancestors()):
            return None

        if node.tag == f"{W}drawing":
            blip = node.find(f".//{A}blip")
            if blip is None:
                return None
            relationship = blip.get(f"{R}embed")
            extent = node.find(f".//{WP}extent")
            width = _emu(extent.get("cx")) if extent is not None else None
            height = _emu(extent.get("cy")) if extent is not None else None
        else:
            image = node.find(f".//{V}imagedata")
            if image is None:
                return None
            relationship = image.get(f"{R}id")
            shape = image.getparent()
            style = shape.get("style", "") if shape is not None else ""
            width, height = _vml_length(style, "width"), _vml_length(style, "height")

        self.pictures.append(relationship)
        return Picture(len(self.pictures), width, height)

    def table(self, element: Any, number: int | None) -> WalkedTable:
        # The rows and cells `read_word` reads, content controls included,
        # so each row's index is the one a reading's location gives.
        rows = tuple(
            Row(index, tuple(self.cell(cell) for cell in _cells(row)))
            for index, row in enumerate(_rows(element))
        )

        return WalkedTable(number, rows)

    def cell(self, element: Any) -> Cell:
        properties = element.find(f"{W}tcPr")
        merge = properties.find(f"{W}vMerge") if properties is not None else None
        continues = merge is not None and merge.get(f"{W}val", "continue") != "restart"

        # Every paragraph in the cell, nested ones included, as `_cell_texts`
        # takes them, so the cell reads exactly as Turva read it.
        return Cell(
            tuple(self.paragraph(paragraph) for paragraph in element.iter(f"{W}p")),
            max(1, _grid_value(properties, "gridSpan")),
            continues,
        )


def _breaks_page(paragraph: Any) -> bool:
    properties = paragraph.find(f"{W}pPr")
    if properties is not None and properties.find(f"{W}sectPr") is not None:
        return True
    return any(node.get(f"{W}type") == "page" for node in paragraph.iter(f"{W}br"))


def _open(data: bytes, max_bytes: int) -> Any:
    if detect_media_type(data, max_bytes=max_bytes) != DOCX:
        raise ValidationError("Turva shows a Word document this way, and this is not one.")
    try:
        return docx.Document(io.BytesIO(data))
    except (SyntaxError, PackageNotFoundError, KeyError, ValueError) as exc:
        raise ValidationError(
            "The Word document could not be read: its contents are damaged. Ask the supplier "
            "for a fresh copy."
        ) from exc


def walk_word(data: bytes, *, max_bytes: int = DEFAULT_MAX_BYTES) -> WordDocument:
    """The whole Word document, in order, as Turva reads it.

    Headings, paragraphs with their bold and italic, list items, tables with
    their merged cells, pictures in their places, and page and section
    breaks. Tables and rows carry `read_word`'s numbers; a table or row it
    never sees, such as one in a content control, is shown with none.
    """
    document = _open(data, max_bytes)
    walker = _Walker(document)
    blocks = list(walker.blocks(document.element.body, numbered=True))

    return WordDocument(blocks, walker.pictures)


def word_picture(data: bytes, number: int, *, max_bytes: int = DEFAULT_MAX_BYTES) -> bytes | None:
    """Picture `number` of the walk, decoded and drawn again as a fresh PNG.

    None when it cannot be shown: linked rather than held in the document,
    too large, or in a format Turva does not open, such as a Windows
    metafile. No byte of the supplier's picture is passed on as it was.
    """
    from PIL import Image, UnidentifiedImageError

    document = _open(data, max_bytes)
    walker = _Walker(document)
    for _ in walker.blocks(document.element.body, numbered=True):
        pass
    if not 1 <= number <= len(walker.pictures):
        raise ValidationError("There is no such picture in this document.")

    relationship = walker.pictures[number - 1]
    part = document.part.related_parts.get(relationship) if relationship else None
    blob = getattr(part, "blob", None)
    if not isinstance(blob, bytes) or len(blob) > MAX_PICTURE_BYTES:
        return None

    try:
        with Image.open(io.BytesIO(blob), formats=PICTURE_FORMATS) as image:
            width, height = image.size
            if width * height > MAX_PICTURE_PIXELS:
                return None
            image.seek(0)
            redrawn = image.convert("RGBA")
    except UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError:
        return None

    output = io.BytesIO()
    redrawn.save(output, format="PNG")
    return output.getvalue()

"""TH-010: the whole Word document, as Turva read it, for the reading pages.

The walk shows the CSO where each row came from. It must agree with
`read_word` exactly, table for table and cell for cell, or a highlight would
point at the wrong place. Needs `python-docx` and Pillow, from
`safety_file/requirements.in`.
"""

from __future__ import annotations

import io
from pathlib import Path

import docx
import docx.document
import pytest
from docx.enum.text import WD_BREAK
from docx.shared import Pt
from PIL import Image

from safety_file.errors import UnacceptableDocumentError, ValidationError
from safety_file.sources.originals import sha256_of
from safety_file.sources.word import (
    Block,
    Break,
    Paragraph,
    Picture,
    Row,
    Text,
    WalkedTable,
    WordDocument,
    _cell_texts,
    read_word,
    walk_word,
    word_picture,
)

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"
#: Every committed Word fixture that `read_word` opens.
READABLE = [
    "example-dcb0129.docx",
    "extra-column.docx",
    "continued-table.docx",
    "misaligned-headings.docx",
    "no-hazard-table.docx",
]
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def numbered(walk: WordDocument) -> dict[int, WalkedTable]:
    """The walk's tables `read_word` sees, by its table number."""
    found: dict[int, WalkedTable] = {}

    def visit(blocks: list[Block]) -> None:
        for block in blocks:
            if isinstance(block, WalkedTable) and block.number is not None:
                found[block.number] = block

    visit(walk.blocks)
    return found


def cell_texts(row: Row) -> list[str]:
    return ["\n".join(p.text for p in cell.paragraphs) for cell in row.cells if cell.read]


def png(width: int, height: int, colour: str = "red", kind: str = "PNG") -> bytes:
    output = io.BytesIO()
    Image.new("RGB", (width, height), colour).save(output, format=kind)
    return output.getvalue()


def saved(document: docx.document.Document) -> bytes:
    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


class TestItAgreesWithTheReader:
    @pytest.mark.parametrize("name", READABLE)
    def test_every_table_row_and_cell_reads_as_read_word_reads_it(self, name: str) -> None:
        data = (FIXTURES / name).read_bytes()
        tables = docx.Document(io.BytesIO(data)).tables
        walked = numbered(walk_word(data))

        assert sorted(walked) == list(range(1, len(tables) + 1))
        for number, table in enumerate(tables, start=1):
            rows = [row for row in walked[number].rows if row.index is not None]
            assert [row.index for row in rows] == list(range(len(table.rows)))
            for row, original in zip(rows, table.rows, strict=True):
                assert cell_texts(row) == _cell_texts(original._tr)

    @pytest.mark.parametrize("name", READABLE)
    def test_each_item_s_location_points_at_its_own_cells(self, name: str) -> None:
        # A reading numbers rows on through every piece of a continued log,
        # skipping each piece's heading row. The reading pages find a row the
        # same way, so this is the rule they rely on.
        data = (FIXTURES / name).read_bytes()
        run = read_word(
            data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
        )
        walked = numbered(walk_word(data))
        locator = run.table["locator"]
        pieces = locator.get("tables") or [locator.get("table")]

        for item in run.items:
            if "row" not in item.location:
                continue
            remaining = item.location["row"]
            for number in pieces:
                body = [row for row in walked[number].rows if row.index not in (None, 0)]
                if remaining <= len(body):
                    assert number == item.location["table"]
                    cells = cell_texts(body[remaining - 1])
                    if hasattr(item, "cells"):
                        assert cells == item.cells
                    else:
                        excerpt = " / ".join(cell for cell in cells if cell.strip())[:500]
                        assert excerpt == item.excerpt
                    break
                remaining -= len(body)
            else:
                pytest.fail(f"{item.id} points past the end of its tables")

    def test_the_walk_adds_nothing_and_changes_nothing(self) -> None:
        data = (FIXTURES / "example-dcb0129.docx").read_bytes()
        before = bytes(data)
        walk = walk_word(data)

        assert data == before
        words = " ".join(
            p.text
            for table in numbered(walk).values()
            for row in table.rows
            for cell in row.cells
            for p in cell.paragraphs
        )
        assert "Table 1" not in words
        assert "Wrong patient record displayed" in words


class TestTheWholeDocument:
    @pytest.fixture
    def walk(self) -> WordDocument:
        document = docx.Document()
        document.add_heading("Clinical safety case report", level=0)
        document.add_heading("Hazard log", level=1)
        paragraph = document.add_paragraph("Plain, ")
        paragraph.add_run("bold").bold = True
        paragraph.add_run(" and ")
        paragraph.add_run("italic").italic = True
        document.add_paragraph("A listed point", style="List Bullet")
        document.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
        document.add_picture(io.BytesIO(png(40, 20)))
        table = document.add_table(rows=2, cols=2)
        table.cell(0, 0).text = "Ref"
        table.cell(0, 1).text = "Picture"
        table.cell(1, 0).text = "H-01"
        table.cell(1, 1).paragraphs[0].add_run().add_picture(io.BytesIO(png(10, 10)))
        document.add_section()
        document.add_paragraph("After the section break")
        return walk_word(saved(document))

    def test_headings_keep_their_level(self, walk: WordDocument) -> None:
        headings = [
            (b.heading, b.text) for b in walk.blocks if isinstance(b, Paragraph) and b.heading
        ]
        assert headings == [(1, "Clinical safety case report"), (1, "Hazard log")]

    def test_bold_and_italic_are_kept(self, walk: WordDocument) -> None:
        paragraph = next(
            b for b in walk.blocks if isinstance(b, Paragraph) and b.text.startswith("Plain")
        )
        assert paragraph.pieces == (
            Text("Plain, "),
            Text("bold", bold=True),
            Text(" and "),
            Text("italic", italic=True),
        )

    def test_a_list_item_is_marked_as_one(self, walk: WordDocument) -> None:
        item = next(
            b for b in walk.blocks if isinstance(b, Paragraph) and b.text == "A listed point"
        )
        assert item.list_level == 0

    def test_page_and_section_breaks_are_kept(self, walk: WordDocument) -> None:
        assert sum(isinstance(b, Break) for b in walk.blocks) == 2

    def test_pictures_are_numbered_in_order_with_their_size(self, walk: WordDocument) -> None:
        pictures = [
            piece
            for block in walk.blocks
            if isinstance(block, Paragraph)
            for piece in block.pieces
            if isinstance(piece, Picture)
        ]
        table = next(b for b in walk.blocks if isinstance(b, WalkedTable))
        in_cell = table.rows[1].cells[1].paragraphs[0].pieces[0]

        assert [p.number for p in pictures] == [1]
        assert isinstance(in_cell, Picture)
        assert in_cell.number == 2
        assert len(walk.pictures) == 2

    def test_it_sends_no_markup_and_no_picture_bytes(self, walk: WordDocument) -> None:
        sent = str(walk.to_dict())
        assert "w:" not in sent
        assert "rId" not in sent
        assert walk.to_dict()["walk_version"] == 2


class TestWhatReadWordNeverSees:
    def test_a_table_in_a_content_control_is_shown_without_a_number(self) -> None:
        document = docx.Document()
        document.add_paragraph("Before")
        inner = document.add_table(rows=1, cols=1)
        inner.cell(0, 0).text = "In a content control"
        document.add_table(rows=1, cols=1).cell(0, 0).text = "In the body"
        body = document.element.body
        control = body.makeelement(f"{W}sdt", {})
        content = control.makeelement(f"{W}sdtContent", {})
        control.append(content)
        inner._tbl.addprevious(control)
        content.append(inner._tbl)

        walk = walk_word(saved(document))
        tables = [b for b in walk.blocks if isinstance(b, WalkedTable)]

        assert [t.number for t in tables] == [None, 1]
        assert cell_texts(tables[0].rows[0]) == ["In a content control"]

    def test_a_row_in_a_content_control_is_read_with_its_index(self) -> None:
        document = docx.Document()
        table = document.add_table(rows=3, cols=1)
        for index, text in enumerate(["Ref", "Wrapped", "H-02"]):
            table.cell(index, 0).text = text
        row = table.rows[1]._tr
        control = row.makeelement(f"{W}sdt", {})
        content = control.makeelement(f"{W}sdtContent", {})
        control.append(content)
        row.addprevious(control)
        content.append(row)

        walk = walk_word(saved(document))
        rows = numbered(walk)[1].rows

        # `read_word` reads it too, so it keeps its place in the count.
        assert [r.index for r in rows] == [0, 1, 2]
        assert cell_texts(rows[1]) == ["Wrapped"]
        assert [c.read for c in rows[1].cells] == [True]


class TestPictures:
    def test_a_picture_is_redrawn_as_a_fresh_png(self) -> None:
        document = docx.Document()
        jpeg = png(30, 20, "blue", "JPEG")
        document.add_picture(io.BytesIO(jpeg))

        redrawn = word_picture(saved(document), 1)

        assert redrawn is not None
        assert redrawn.startswith(b"\x89PNG")
        assert redrawn != jpeg
        with Image.open(io.BytesIO(redrawn)) as image:
            assert image.size == (30, 20)

    def test_a_picture_too_large_to_decode_safely_is_not_shown(self) -> None:
        document = docx.Document()
        document.add_picture(io.BytesIO(png(5000, 5000)), width=Pt(10))

        assert word_picture(saved(document), 1) is None

    def test_a_format_turva_does_not_open_is_not_shown(self) -> None:
        # EPS would make Pillow run Ghostscript. It is never opened.
        document = docx.Document()
        document.add_picture(io.BytesIO(png(4, 4)))
        image_part = next(
            part for part in document.part.related_parts.values() if part.partname.endswith(".png")
        )
        image_part._blob = b"%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 4 4\nshowpage\n"

        assert word_picture(saved(document), 1) is None

    def test_a_linked_picture_is_never_fetched(self) -> None:
        document = docx.Document()
        document.add_picture(io.BytesIO(png(4, 4)))
        blip = next(
            document.element.body.iter(
                "{http://schemas.openxmlformats.org/drawingml/2006/main}blip"
            )
        )
        embed = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed"
        del blip.attrib[embed]

        data = saved(document)
        assert len(walk_word(data).pictures) == 1
        assert word_picture(data, 1) is None

    def test_a_picture_pointing_outside_the_document_is_never_fetched(self) -> None:
        document = docx.Document()
        document.add_picture(io.BytesIO(png(4, 4)))
        outside = document.part.relate_to(
            "https://example.org/picture.png",
            "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",
            is_external=True,
        )
        blip = next(
            document.element.body.iter(
                "{http://schemas.openxmlformats.org/drawingml/2006/main}blip"
            )
        )
        blip.set(
            "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed", outside
        )

        # Since TH-012, the upload checks refuse a picture fetched from
        # outside the document, so the walk never reaches it.
        with pytest.raises(UnacceptableDocumentError) as refused:
            word_picture(saved(document), 1)
        assert refused.value.reason == "active-content"

    @pytest.mark.parametrize("number", [0, 2, -1])
    def test_a_picture_number_out_of_range_is_refused(self, number: int) -> None:
        document = docx.Document()
        document.add_picture(io.BytesIO(png(4, 4)))

        with pytest.raises(ValidationError):
            word_picture(saved(document), number)


def test_a_pdf_is_not_walked_as_word() -> None:
    with pytest.raises(ValidationError):
        walk_word((FIXTURES / "example-dcb0129.pdf").read_bytes())


class TestReviewFindings:
    """Found in review, each with a test that failed first."""

    @pytest.mark.parametrize("value", ["²", "٣", "-1", ""])
    def test_a_number_written_in_other_digits_is_not_a_crash(self, value: str) -> None:
        # `str.isdigit` accepts "²" and Arabic-Indic digits, which `int`
        # refuses, so a crafted span turned the walk into a server error.
        document = docx.Document()
        table = document.add_table(rows=2, cols=2)
        table.cell(0, 0).text = "Ref"
        table.cell(1, 0).text = "H-01"
        properties = table.cell(1, 0)._tc.get_or_add_tcPr()
        span = properties.makeelement(f"{W}gridSpan", {f"{W}val": value})
        properties.append(span)

        walked = numbered(walk_word(saved(document)))

        assert walked[1].rows[1].cells[0].span == 1

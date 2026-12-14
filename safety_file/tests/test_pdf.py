"""TH-010: reading a supplier's PDF hazard table, every row accounted for.

The documents are the fictional ones in `fixtures/supplier/`. Needs
`pdfplumber`, from `safety_file/requirements.in`.
"""

from __future__ import annotations

import io
import zipfile
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pdfplumber
import pytest

from safety_file.errors import UnacceptableDocumentError, ValidationError
from safety_file.sources import Extraction
from safety_file.sources.originals import sha256_of
from safety_file.sources.pdf import (
    EXTRACTOR_NAME,
    Found,
    FoundTable,
    _box_on,
    _drawn_reason,
    _is_watermark,
    read_pdf,
)
from safety_file.sources.word import read_word

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"


def read(name: str, **options: Any) -> Extraction:
    data = (FIXTURES / name).read_bytes()
    return read_pdf(
        data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001", **options
    )


class TestTheExampleLog:
    @pytest.fixture
    def run(self) -> Extraction:
        return read("example-dcb0129.pdf")

    def test_every_row_is_a_candidate_or_an_unreadable_item(self, run: Extraction) -> None:
        assert run.rows_seen == 3
        assert [item.id for item in run.candidates] == ["C-001", "C-002"]
        assert [(item.reason, item.row) for item in run.unreadable] == [("merged_cells", 3)]

    def test_a_row_s_location_names_its_page(self, run: Extraction) -> None:
        assert run.candidates[0].location == {"page": 1, "table": 1, "row": 1}
        assert run.table["locator"]["pages"] == [1]
        assert run.table["locator"]["tables"] == [1]

    def test_it_reads_what_the_word_copy_says(self, run: Extraction) -> None:
        # The same fictional log in both formats: the same fields and scores,
        # whatever line breaks the PDF puts inside a cell.
        word_data = (FIXTURES / "example-dcb0129.docx").read_bytes()
        word = read_word(
            word_data,
            source_id="SRC-001",
            source_sha256=sha256_of(word_data),
            extraction_id="EXT-001",
        )

        def plain(text: str) -> str:
            return " ".join(text.replace("’", "'").split())

        for from_pdf, from_word in zip(run.candidates, word.candidates, strict=True):
            assert plain(from_pdf.title) == plain(from_word.title)
            assert plain(from_pdf.cause) == plain(from_word.cause)
            assert (from_pdf.severity, from_pdf.likelihood) == (
                from_word.severity,
                from_word.likelihood,
            )
            assert from_pdf.problems == from_word.problems
        assert run.column_map == word.column_map

    def test_a_cell_keeps_the_line_breaks_the_pdf_put_in_it(self, run: Extraction) -> None:
        assert run.candidates[0].title == "Wrong patient record\ndisplayed"

    def test_the_run_records_how_it_read_and_saves_unchanged(self, run: Extraction) -> None:
        assert run.extractor_name == EXTRACTOR_NAME
        assert Extraction.from_dict(run.to_dict()).to_dict() == run.to_dict()


def test_a_table_split_across_two_pages_is_read_as_one() -> None:
    run = read("split-table.pdf")
    assert run.rows_seen == 2
    assert [item.location for item in run.items] == [
        {"page": 1, "table": 1, "row": 1},
        {"page": 2, "table": 2, "row": 2},
    ]
    assert run.table["locator"]["pages"] == [1, 2]
    assert run.table["locator"]["tables"] == [1, 2]
    assert [entry["page"] for entry in run.table["locator"]["boxes"]] == [1, 2]
    assert [candidate.supplier_id for candidate in run.candidates] == ["H-01", "H-02"]


def words_in(name: str, page_number: int, box: list[float]) -> str:
    """The text `pdfplumber` finds inside `box` on a page, to check a box against the page."""
    with pdfplumber.open(FIXTURES / name) as document:
        page = document.pages[page_number - 1]
        left, top, right, bottom = page.cropbox
        width, height = right - left, bottom - top
        area = (
            left + box[0] * width,
            top + box[1] * height,
            left + box[2] * width,
            top + box[3] * height,
        )
        return " ".join(page.within_bbox(area).extract_text().split())


class TestWhereEachRowSits:
    """Each row and table read records its box, so the reading pages can outline it."""

    def test_each_row_s_box_holds_that_row_s_words_and_no_other_row_s(self) -> None:
        run = read("example-dcb0129.pdf")

        for item in run.items:
            assert item.box is not None
            words = words_in("example-dcb0129.pdf", item.location["page"], item.box)
            first = item.cells[0] if hasattr(item, "cells") else item.excerpt.split(" / ")[0]
            assert " ".join(first.split()) in words
        first_box = run.candidates[0].box
        assert first_box is not None
        assert "H-02" not in words_in("example-dcb0129.pdf", 1, first_box)

    def test_the_rows_run_down_the_page_inside_their_table(self) -> None:
        run = read("example-dcb0129.pdf")
        [table] = run.table["locator"]["boxes"]

        boxes = [item.box for item in sorted(run.items, key=lambda item: item.row or 0)]
        tops = [box[1] for box in boxes if box is not None]
        assert len(tops) == len(boxes)
        assert tops == sorted(tops)
        for item in run.items:
            assert item.box is not None
            left, top, right, bottom = item.box
            assert table["box"][0] <= left < right <= table["box"][2]
            assert table["box"][1] <= top < bottom <= table["box"][3]

    def test_a_split_table_s_rows_are_on_their_own_pages(self) -> None:
        run = read("split-table.pdf")

        assert not run.unreadable
        for item in run.candidates:
            assert item.box is not None
            assert item.supplier_id in words_in("split-table.pdf", item.location["page"], item.box)

    def test_the_boxes_are_saved_with_the_reading_and_read_back_unchanged(self) -> None:
        run = read("example-dcb0129.pdf")
        saved = run.to_dict()

        assert saved["candidates"][0]["box"] == run.candidates[0].box
        assert Extraction.from_dict(saved).to_dict() == saved

    def test_a_rotated_page_records_no_boxes_rather_than_wrong_ones(self) -> None:
        # `pdfplumber` and a picture of the page disagree about which way is up.
        turned = SimpleNamespace(rotation=90, cropbox=(0, 0, 842, 595))
        upright = SimpleNamespace(rotation=0, cropbox=(0, 0, 842, 595))

        assert _box_on(turned, (10, 10, 100, 50)) is None
        assert _box_on(upright, (0, 0, 421, 595)) == [0.0, 0.0, 0.5, 1.0]

    def test_a_box_is_measured_from_the_crop_box_the_picture_shows(self) -> None:
        cropped = SimpleNamespace(rotation=0, cropbox=(100, 50, 500, 450))

        assert _box_on(cropped, (100, 50, 300, 250)) == [0.0, 0.0, 0.5, 0.5]
        # Anything outside the crop box is cut to its edge.
        assert _box_on(cropped, (0, 0, 300, 250)) == [0.0, 0.0, 0.5, 0.5]
        # A box wholly outside it is not placed.
        assert _box_on(cropped, (0, 0, 50, 40)) is None

    def test_a_reading_from_before_boxes_were_recorded_still_reads(self) -> None:
        saved = read("example-dcb0129.pdf").to_dict()
        for item in [*saved["candidates"], *saved["unreadable"]]:
            del item["box"]
        del saved["table"]["locator"]["boxes"]

        run = Extraction.from_dict(saved)

        assert [item.box for item in run.items] == [None, None, None]


def test_a_scan_is_one_no_text_layer_item_never_an_empty_success() -> None:
    run = read("scanned-dcb0129.pdf")
    assert run.candidates == []
    [item] = run.unreadable
    assert item.reason == "no_text_layer"
    assert "transcribing by hand" in item.excerpt
    assert run.rows_seen == 1


class TestUntrustedInput:
    def test_a_word_document_is_not_read_as_a_pdf(self) -> None:
        with pytest.raises(ValidationError, match="PDF only"):
            read("example-dcb0129.docx")

    @pytest.mark.parametrize(
        "data",
        [b"%PDF-1.4\n1 0 obj", b"%PDF-1.4\ntrailer << /Encrypt 5 0 R >>\n%%EOF\n"],
    )
    def test_an_incomplete_or_encrypted_pdf_is_refused_before_it_is_opened(
        self, data: bytes
    ) -> None:
        with pytest.raises(UnacceptableDocumentError):
            read_pdf(
                data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
            )


class TestReviewFindings:
    """Found in the Phase 7 review: a damaged document is refused clearly, never a crash."""

    def test_a_pdf_damaged_inside_is_refused_with_a_reason(self) -> None:
        data = b"%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 9 0 R >> endobj\ngarbage\n%%EOF\n"
        # Since TH-012's upload checks walk every PDF object, the PDF is
        # refused at the upload checks, before the reader opens it.
        with pytest.raises(UnacceptableDocumentError, match="could not be read") as refused:
            read_pdf(
                data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
            )
        assert refused.value.reason == "malformed"

    def test_a_word_package_with_broken_xml_is_refused_with_a_reason(self) -> None:
        source = zipfile.ZipFile(FIXTURES / "example-dcb0129.docx")
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            for info in source.infolist():
                content = source.read(info.filename)
                if info.filename == "word/document.xml":
                    content = content[: len(content) // 2]
                package.writestr(info.filename, content)
        data = buffer.getvalue()

        # Since TH-012's upload checks read every XML part, the package is
        # refused at the upload checks, before the reader opens it.
        with pytest.raises(UnacceptableDocumentError, match="could not be read") as refused:
            read_word(
                data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
            )
        assert refused.value.reason == "malformed"


def a_char(size: float, matrix: tuple[float, float, float, float]) -> dict[str, Any]:
    return {"object_type": "char", "size": size, "matrix": (*matrix, 0.0, 0.0)}


UPRIGHT = (1.0, 0.0, 0.0, 1.0)
SLANTED = (0.71, 0.71, -0.71, 0.71)
QUARTER_TURN = (0.0, 1.0, -1.0, 0.0)


class TestTheWatermark:
    @pytest.mark.parametrize(
        ("size", "matrix"),
        [(146.1, SLANTED), (6.0, SLANTED), (30.0, UPRIGHT), (30.0, QUARTER_TURN)],
    )
    def test_a_slanted_or_far_larger_character_is_left_out(
        self, size: float, matrix: tuple[float, float, float, float]
    ) -> None:
        assert _is_watermark(a_char(size, matrix), usual=6.0)

    @pytest.mark.parametrize(
        ("size", "matrix"),
        # Body text, a heading over two times larger, and a heading written up
        # a narrow column.
        [(6.0, UPRIGHT), (14.0, UPRIGHT), (6.0, QUARTER_TURN), (6.0, (-1.0, 0.0, 0.0, -1.0))],
    )
    def test_text_and_a_heading_turned_a_quarter_turn_are_kept(
        self, size: float, matrix: tuple[float, float, float, float]
    ) -> None:
        assert not _is_watermark(a_char(size, matrix), usual=6.0)


class TestAPageWithNoText:
    def read_with(
        self, monkeypatch: pytest.MonkeyPatch, without_text: dict[int, list[float] | None]
    ) -> Extraction:
        headings: list[str | None] = ["Ref", "Hazard", "Cause", "Effect", "Severity", "Likelihood"]

        def piece(page: int, number: int, reference: str) -> FoundTable:
            rows: list[list[str | None]] = [headings, [reference, "A hazard", "", "", "3", "2"]]
            return FoundTable(page, number, rows, None, [None, None], [None, None])

        found = Found([piece(2, 1, "H-01"), piece(4, 2, "H-02")], without_text)
        monkeypatch.setattr("safety_file.sources.pdf._tables_in", lambda data: found)

        run: Extraction = read("example-dcb0129.pdf")

        return run

    def test_one_between_the_log_s_pages_is_counted_in_its_place(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        run = self.read_with(monkeypatch, {3: [0.0, 0.0, 1.0, 1.0]})

        assert [
            (item.location, getattr(item, "reason", "candidate"))
            for item in sorted(run.items, key=lambda item: item.row or 0)
        ] == [
            ({"page": 2, "table": 1, "row": 1}, "candidate"),
            ({"page": 3, "row": 2}, "no_text_layer"),
            ({"page": 4, "table": 2, "row": 3}, "candidate"),
        ]
        assert run.unreadable[0].box == [0.0, 0.0, 1.0, 1.0]

    def test_one_before_or_after_the_log_is_not_taken_for_part_of_it(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        run = self.read_with(monkeypatch, {1: None, 5: None})

        assert run.unreadable == []
        assert run.rows_seen == 2


def a_row(top: float, bottom: float, cell_bottoms: list[float | None]) -> SimpleNamespace:
    """A row as `pdfplumber` draws it: its box, and each cell's box or None."""
    cells = [
        None
        if cell_bottom is None
        else (30.0 + 100 * column, top, 130.0 + 100 * column, cell_bottom)
        for column, cell_bottom in enumerate(cell_bottoms)
    ]
    return SimpleNamespace(bbox=(30.0, top, 330.0, bottom), cells=cells)


class TestHowARowIsDrawn:
    def test_the_row_a_cell_is_merged_down_from_is_marked_as_well_as_the_row_below(self) -> None:
        # H-05 and H-06 share one Harm cell: it starts in H-05's row and runs
        # into H-06's, where `pdfplumber` gives None.
        rows = [a_row(100, 140, [120, 120, 140]), a_row(120, 140, [140, 140, None])]

        assert _drawn_reason(rows, 0, [], []) == "merged_cells"
        assert _drawn_reason(rows, 1, [], []) is None

    def test_a_row_holding_another_table_is_not_read(self) -> None:
        rows = [a_row(100, 160, [160, 160, 160])]

        assert _drawn_reason(rows, 0, [(240.0, 110.0, 320.0, 150.0)], []) == "unsupported_construct"

    def test_a_row_holding_a_picture_is_image_only(self) -> None:
        rows = [a_row(100, 160, [160, 160, 160])]

        assert _drawn_reason(rows, 0, [], [(40.0, 110.0, 48.0, 118.0)]) == "image_only"

    def test_a_picture_or_table_reaching_beyond_the_row_does_not_mark_it(self) -> None:
        # A picture behind the whole page, or the table that holds the row.
        rows = [a_row(100, 160, [160, 160, 160])]
        page = (0.0, 0.0, 595.0, 842.0)

        assert _drawn_reason(rows, 0, [page], [page]) is None

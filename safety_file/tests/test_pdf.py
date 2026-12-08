"""TH-010: reading a supplier's PDF hazard table, every row accounted for.

The documents are the fictional ones in `fixtures/supplier/`. Needs
`pdfplumber`, from `safety_file/requirements.in`.
"""

from __future__ import annotations

import io
import zipfile
from pathlib import Path
from types import SimpleNamespace

import pdfplumber
import pytest

from safety_file.errors import UnacceptableDocumentError, ValidationError
from safety_file.sources import Extraction
from safety_file.sources.originals import sha256_of
from safety_file.sources.pdf import EXTRACTOR_NAME, _box_on, read_pdf
from safety_file.sources.word import read_word

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"


def read(name: str, **options):
    data = (FIXTURES / name).read_bytes()
    return read_pdf(
        data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001", **options
    )


class TestTheExampleLog:
    @pytest.fixture
    def run(self):
        return read("example-dcb0129.pdf")

    def test_every_row_is_a_candidate_or_an_unreadable_item(self, run):
        assert run.rows_seen == 3
        assert [item.id for item in run.candidates] == ["C-001", "C-002"]
        assert [(item.reason, item.row) for item in run.unreadable] == [("merged_cells", 3)]

    def test_a_row_s_location_names_its_page(self, run):
        assert run.candidates[0].location == {"page": 1, "table": 1, "row": 1}
        assert run.table["locator"]["pages"] == [1]
        assert run.table["locator"]["tables"] == [1]

    def test_it_reads_what_the_word_copy_says(self, run):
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

    def test_a_cell_keeps_the_line_breaks_the_pdf_put_in_it(self, run):
        assert run.candidates[0].title == "Wrong patient record\ndisplayed"

    def test_the_run_records_how_it_read_and_saves_unchanged(self, run):
        assert run.extractor_name == EXTRACTOR_NAME
        assert Extraction.from_dict(run.to_dict()).to_dict() == run.to_dict()


def test_a_table_split_across_two_pages_is_read_as_one():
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

    def test_each_row_s_box_holds_that_row_s_words_and_no_other_row_s(self):
        run = read("example-dcb0129.pdf")

        for item in run.items:
            assert item.box is not None
            words = words_in("example-dcb0129.pdf", item.location["page"], item.box)
            first = item.cells[0] if hasattr(item, "cells") else item.excerpt.split(" / ")[0]
            assert " ".join(first.split()) in words
        assert "H-02" not in words_in("example-dcb0129.pdf", 1, run.candidates[0].box)

    def test_the_rows_run_down_the_page_inside_their_table(self):
        run = read("example-dcb0129.pdf")
        [table] = run.table["locator"]["boxes"]

        tops = [item.box[1] for item in sorted(run.items, key=lambda item: item.row)]
        assert tops == sorted(tops)
        for item in run.items:
            left, top, right, bottom = item.box
            assert table["box"][0] <= left < right <= table["box"][2]
            assert table["box"][1] <= top < bottom <= table["box"][3]

    def test_a_split_table_s_rows_are_on_their_own_pages(self):
        run = read("split-table.pdf")

        for item in run.items:
            assert item.supplier_id in words_in("split-table.pdf", item.location["page"], item.box)

    def test_the_boxes_are_saved_with_the_reading_and_read_back_unchanged(self):
        run = read("example-dcb0129.pdf")
        saved = run.to_dict()

        assert saved["candidates"][0]["box"] == run.candidates[0].box
        assert Extraction.from_dict(saved).to_dict() == saved

    def test_a_rotated_page_records_no_boxes_rather_than_wrong_ones(self):
        # `pdfplumber` and a picture of the page disagree about which way is up.
        turned = SimpleNamespace(rotation=90, cropbox=(0, 0, 842, 595))
        upright = SimpleNamespace(rotation=0, cropbox=(0, 0, 842, 595))

        assert _box_on(turned, (10, 10, 100, 50)) is None
        assert _box_on(upright, (0, 0, 421, 595)) == [0.0, 0.0, 0.5, 1.0]

    def test_a_box_is_measured_from_the_crop_box_the_picture_shows(self):
        cropped = SimpleNamespace(rotation=0, cropbox=(100, 50, 500, 450))

        assert _box_on(cropped, (100, 50, 300, 250)) == [0.0, 0.0, 0.5, 0.5]
        # Anything outside the crop box is cut to its edge.
        assert _box_on(cropped, (0, 0, 300, 250)) == [0.0, 0.0, 0.5, 0.5]
        # A box wholly outside it is not placed.
        assert _box_on(cropped, (0, 0, 50, 40)) is None

    def test_a_reading_from_before_boxes_were_recorded_still_reads(self):
        saved = read("example-dcb0129.pdf").to_dict()
        for item in [*saved["candidates"], *saved["unreadable"]]:
            del item["box"]
        del saved["table"]["locator"]["boxes"]

        run = Extraction.from_dict(saved)

        assert [item.box for item in run.items] == [None, None, None]


def test_a_scan_is_one_no_text_layer_item_never_an_empty_success():
    run = read("scanned-dcb0129.pdf")
    assert run.candidates == []
    [item] = run.unreadable
    assert item.reason == "no_text_layer"
    assert "transcribing by hand" in item.excerpt
    assert run.rows_seen == 1


class TestUntrustedInput:
    def test_a_word_document_is_not_read_as_a_pdf(self):
        with pytest.raises(ValidationError, match="PDF only"):
            read("example-dcb0129.docx")

    @pytest.mark.parametrize(
        "data",
        [b"%PDF-1.4\n1 0 obj", b"%PDF-1.4\ntrailer << /Encrypt 5 0 R >>\n%%EOF\n"],
    )
    def test_an_incomplete_or_encrypted_pdf_is_refused_before_it_is_opened(self, data):
        with pytest.raises(UnacceptableDocumentError):
            read_pdf(
                data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
            )


class TestReviewFindings:
    """Found in the Phase 7 review: a damaged document is refused clearly, never a crash."""

    def test_a_pdf_damaged_inside_is_refused_with_a_reason(self):
        data = b"%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 9 0 R >> endobj\ngarbage\n%%EOF\n"
        with pytest.raises(ValidationError, match="could not be read"):
            read_pdf(
                data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
            )

    def test_a_word_package_with_broken_xml_is_refused_with_a_reason(self):
        source = zipfile.ZipFile(FIXTURES / "example-dcb0129.docx")
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            for info in source.infolist():
                content = source.read(info.filename)
                if info.filename == "word/document.xml":
                    content = content[: len(content) // 2]
                package.writestr(info.filename, content)
        data = buffer.getvalue()

        with pytest.raises(ValidationError, match="could not be read"):
            read_word(
                data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
            )

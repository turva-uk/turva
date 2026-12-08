"""TH-010: reading a supplier's PDF hazard table, every row accounted for.

The documents are the fictional ones in `fixtures/supplier/`. Needs
`pdfplumber`, from `safety_file/requirements.in`.
"""

from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pytest

from safety_file.errors import UnacceptableDocumentError, ValidationError
from safety_file.sources import Extraction
from safety_file.sources.originals import sha256_of
from safety_file.sources.pdf import EXTRACTOR_NAME, read_pdf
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
        assert run.table["locator"] == {"pages": [1], "tables": [1]}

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
    assert run.table["locator"] == {"pages": [1, 2], "tables": [1, 2]}
    assert [candidate.supplier_id for candidate in run.candidates] == ["H-01", "H-02"]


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

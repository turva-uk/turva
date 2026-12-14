"""TH-010: reading a supplier's Word hazard table, every row accounted for.

The documents are the fictional ones in `fixtures/supplier/`. Needs
`python-docx`, from `safety_file/requirements.in`.
"""

from __future__ import annotations

import io
import zipfile
from pathlib import Path
from typing import Any

import docx
import docx.document
import pytest
from docx.oxml import parse_xml
from docx.table import Table

from safety_file.errors import UnacceptableDocumentError, ValidationError
from safety_file.sources import Extraction
from safety_file.sources.originals import sha256_of
from safety_file.sources.reading import choose_log, guess_column_map, heading, join_heading
from safety_file.sources.word import EXTRACTOR_NAME, W, read_word

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"


def read(name: str, **options: Any) -> Extraction:
    data = (FIXTURES / name).read_bytes()
    return read_word(
        data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001", **options
    )


class TestTheExampleLog:
    @pytest.fixture
    def run(self) -> Extraction:
        return read("example-dcb0129.docx")

    def test_every_row_is_a_candidate_or_an_unreadable_item(self, run: Extraction) -> None:
        assert run.rows_seen == 3
        assert [item.id for item in run.candidates] == ["C-001", "C-002"]
        assert [item.id for item in run.unreadable] == ["U-001"]
        assert sorted(item.row or 0 for item in run.items) == [1, 2, 3]

    def test_a_candidate_keeps_its_cells_word_for_word(self, run: Extraction) -> None:
        first = run.candidates[0]
        assert first.location == {"table": 1, "row": 1}
        assert first.cells[:2] == ["H-01", "Wrong patient record displayed"]
        assert first.cells[-1] == "High"
        assert first.supplier_id == "H-01"
        assert first.title == "Wrong patient record displayed"
        assert first.cause == "Two patients share a name and date of birth"
        assert first.controls == "NHS number shown on every screen"

    def test_a_score_is_kept_only_when_it_is_exactly_1_to_5(self, run: Extraction) -> None:
        first, second = run.candidates
        assert (first.severity, first.likelihood) == (4, 2)
        # "Moderate" is a word, not a score: kept in the cells, never converted.
        assert second.severity is None
        assert second.likelihood == 3
        assert second.problems == ["severity_not_integer"]
        assert "Moderate" in second.cells

    def test_the_supplier_risk_column_is_never_a_structured_value(self, run: Extraction) -> None:
        assert "risk" not in run.column_map
        assert all(
            set(candidate.to_dict()) & {"risk", "risk_level"} == set()
            for candidate in run.candidates
        )

    def test_merged_cells_are_unreadable_with_what_they_said(self, run: Extraction) -> None:
        [merged] = run.unreadable
        assert merged.reason == "merged_cells"
        assert merged.location == {"table": 1, "row": 3}
        assert "H-03 / H-04 (see appendix)" in merged.excerpt

    def test_the_run_records_how_it_read(self, run: Extraction) -> None:
        assert run.extractor_name == EXTRACTOR_NAME
        assert run.table["headers"][0] == "Ref"
        assert run.column_map["title"] == 1

    def test_the_run_saves_and_reads_back_unchanged(self, run: Extraction) -> None:
        assert Extraction.from_dict(run.to_dict()).to_dict() == run.to_dict()


class TestOtherLogs:
    def test_an_extra_column_and_other_headings_still_map(self) -> None:
        run = read("extra-column.docx")
        assert run.column_map == {
            "supplier_id": 0,
            "title": 1,
            "cause": 3,
            "effect": 4,
            "harm": 5,
            "controls": 6,
            "severity": 7,
            "likelihood": 8,
        }
        assert run.candidates[0].supplier_id == "RS-1"
        assert run.candidates[0].cells[2] == "Integration team"

    def test_a_missing_score_is_named(self) -> None:
        run = read("extra-column.docx")
        delayed = run.candidates[1]
        assert delayed.severity is None
        assert delayed.problems == ["severity_missing"]

    def test_a_cell_holding_a_table_is_unreadable(self) -> None:
        run = read("extra-column.docx")
        assert run.rows_seen == 3
        [nested] = run.unreadable
        assert nested.reason == "unsupported_construct"
        assert nested.row == 3

    def test_rejected_case_8_a_document_with_no_hazard_table_is_never_an_empty_success(
        self,
    ) -> None:
        run = read("no-hazard-table.docx")
        assert run.candidates == []
        [item] = run.unreadable
        assert item.reason == "outside_table"
        assert "1 table" in item.excerpt
        assert run.rows_seen == 1

    def test_the_cso_s_column_map_replaces_the_guess(self) -> None:
        guessed = read("example-dcb0129.docx")
        corrected = read(
            "example-dcb0129.docx",
            column_map={**guessed.column_map, "cause": 3, "effect": 2},
        )
        assert corrected.candidates[0].cause == guessed.candidates[0].effect
        assert corrected.column_map["cause"] == 3


class TestUntrustedInput:
    @pytest.mark.parametrize(
        "name",
        ["truncated.docx", "renamed-legacy.docx", "macro-enabled.docx", "password-protected.docx"],
    )
    def test_an_unacceptable_document_is_refused_before_it_is_opened(self, name: str) -> None:
        with pytest.raises(UnacceptableDocumentError):
            read(name)

    def test_a_pdf_is_not_read_as_word(self) -> None:
        with pytest.raises(ValidationError, match="Word document only"):
            read("example-dcb0129.pdf")

    def test_an_external_entity_is_not_resolved(self) -> None:
        # A Word package whose document declares an entity naming a local
        # file. python-docx must not expand it into the cells.
        source = zipfile.ZipFile(FIXTURES / "example-dcb0129.docx")
        parts = {info.filename: source.read(info.filename) for info in source.infolist()}
        document = parts["word/document.xml"].decode()
        document = document.replace(
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
            '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE w:document '
            '[<!ENTITY secret SYSTEM "file:///etc/hostname">]>',
        ).replace("H-01", "&secret;", 1)
        parts["word/document.xml"] = document.encode()
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            for name, content in parts.items():
                package.writestr(name, content)
        data = buffer.getvalue()

        try:
            run = read_word(
                data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
            )
        except Exception:  # noqa: BLE001 - refusing the document is also safe
            return
        hostname = (
            Path("/etc/hostname").read_text(encoding="utf-8").strip()
            if Path("/etc/hostname").exists()
            else "\0"
        )
        assert all(hostname not in cell for item in run.candidates for cell in item.cells)


def test_headings_are_compared_loosely_but_each_column_feeds_one_field() -> None:
    assert guess_column_map(
        ["Hazard ID", "Hazard", "Severity (1-5)", "Likelihood", "Notes", "Likelihood"]
    ) == {
        "supplier_id": 0,
        "title": 1,
        "cause": None,
        "effect": None,
        "harm": None,
        "controls": None,
        "severity": 2,
        "likelihood": 3,
    }


class TestTwoScorePairs:
    """A log that scores each hazard before and after the supplier's controls."""

    HEADINGS = [
        "Ref",
        "Hazard",
        "Initial risk Severity",
        "Initial risk Likelihood",
        "Residual risk Severity",
        "Residual risk Likelihood",
    ]

    def test_the_residual_pair_is_proposed(self) -> None:
        # Decided by Mark Bailey, as CSO, on 9 December 2026.
        column_map = guess_column_map(self.HEADINGS)

        assert (column_map["severity"], column_map["likelihood"]) == (4, 5)

    def test_the_residual_pair_is_proposed_wherever_it_sits(self) -> None:
        column_map = guess_column_map([*self.HEADINGS[:2], *self.HEADINGS[4:], *self.HEADINGS[2:4]])

        assert (column_map["severity"], column_map["likelihood"]) == (2, 3)

    def test_a_single_pair_under_a_heading_is_still_found(self) -> None:
        column_map = guess_column_map(self.HEADINGS[:4])

        assert (column_map["severity"], column_map["likelihood"]) == (2, 3)

    def test_a_heading_merely_containing_a_score_word_is_not_taken(self) -> None:
        # Only a heading starting or ending with the word names the score.
        column_map = guess_column_map(["Hazard", "Notes on severity of harm", "Likelihood"])

        assert column_map["severity"] is None

    @pytest.mark.parametrize(
        ("above", "below", "joined"),
        [
            ("Initial risk", "Severity", "Initial risk Severity"),
            ("Ref", "", "Ref"),
            ("", "Severity", "Severity"),
            ("Risk", "Risk", "Risk"),
        ],
    )
    def test_two_heading_rows_join_into_one_heading(
        self, above: str, below: str, joined: str
    ) -> None:
        assert join_heading(above, below) == joined


class TestReviewFindings:
    """Found in the Phase 6 review."""

    def test_a_log_continued_in_a_second_table_keeps_every_row(self) -> None:
        run = read("continued-table.docx")
        assert run.rows_seen == 2
        assert [(item.location["table"], item.row) for item in run.items] == [(1, 1), (2, 2)]
        assert run.table["locator"] == {"tables": [1, 2]}

    def test_a_line_break_and_a_tab_in_a_cell_are_kept(self) -> None:
        run = read("continued-table.docx")
        assert run.candidates[1].title == "Reminder\nnot sent\t(overnight)"

    def test_rows_that_do_not_line_up_with_the_headings_are_never_mapped(self) -> None:
        # The heading row merges two cells, and the second row skips one, so
        # no value can be trusted to sit under the right heading.
        run = read("misaligned-headings.docx")
        assert run.candidates == []
        assert [item.reason for item in run.unreadable] == ["unsupported_construct"] * 2
        assert run.rows_seen == 2


# ------------------------------------------------------------ built in the test

LOG_HEADINGS = ["Ref", "Hazard", "Cause", "Effect", "Severity", "Likelihood"]
NAMESPACE = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'


def a_log(document: docx.document.Document, rows: list[list[str]]) -> Table:
    """A hazard log with the plain headings and these rows."""
    table: Table = document.add_table(rows=1 + len(rows), cols=len(LOG_HEADINGS))
    for row, texts in enumerate([LOG_HEADINGS, *rows]):
        for column, text in enumerate(texts):
            table.cell(row, column).text = text

    return table


def wrap(element: Any) -> None:
    """Put a row or cell inside a content control, where Word puts a form field."""
    control = element.makeelement(f"{W}sdt", {})
    content = control.makeelement(f"{W}sdtContent", {})
    control.append(content)
    element.addprevious(control)
    content.append(element)


def runs_in(cell: Any, xml: str) -> None:
    """Replace a cell's text with these runs, written as Word stores them."""
    paragraph = cell.paragraphs[0]._p
    for run in paragraph.findall(f"{W}r"):
        paragraph.remove(run)
    for element in parse_xml(f"<w:p {NAMESPACE}>{xml}</w:p>"):
        paragraph.append(element)


def read_built(document: docx.document.Document) -> Extraction:
    buffer = io.BytesIO()
    document.save(buffer)
    data = buffer.getvalue()

    return read_word(
        data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
    )


class TestContentControls:
    def test_a_row_inside_a_content_control_is_read_in_its_place(self) -> None:
        document = docx.Document()
        table = a_log(
            document,
            [
                ["H-01", "First", "", "", "3", "2"],
                ["H-02", "Wrapped", "", "", "4", "1"],
                ["H-03", "Last", "", "", "2", "2"],
            ],
        )
        wrap(table.rows[2]._tr)

        run = read_built(document)

        assert [(item.supplier_id, item.row) for item in run.candidates] == [
            ("H-01", 1),
            ("H-02", 2),
            ("H-03", 3),
        ]
        assert run.rows_seen == 3

    def test_a_cell_inside_a_content_control_keeps_its_column(self) -> None:
        document = docx.Document()
        table = a_log(document, [["H-01", "Wrapped scores", "", "", "4", "2"]])
        wrap(table.rows[1].cells[4]._tc)

        [candidate] = read_built(document).candidates

        assert (candidate.severity, candidate.likelihood) == (4, 2)


class TestCharactersStoredAsElements:
    def title_of(self, xml: str) -> str:
        document = docx.Document()
        table = a_log(document, [["H-01", "", "", "", "3", "2"]])
        runs_in(table.cell(1, 1), xml)

        [candidate] = read_built(document).candidates

        return candidate.title

    def test_a_non_breaking_hyphen_is_kept_as_one(self) -> None:
        title = self.title_of("<w:r><w:t>co</w:t><w:noBreakHyphen/><w:t>prescribing</w:t></w:r>")

        assert title == "co‑prescribing"

    @pytest.mark.parametrize("code", ["F0A3", "A3", "f0a3"])
    def test_a_symbol_font_character_is_read_as_its_character(self, code: str) -> None:
        title = self.title_of(
            f'<w:r><w:t xml:space="preserve">eGFR is </w:t><w:sym w:font="Symbol" w:char="{code}"/>'
            '<w:t xml:space="preserve"> 30</w:t></w:r>'
        )

        assert title == "eGFR is ≤ 30"

    @pytest.mark.parametrize(
        "symbol",
        [
            '<w:sym w:font="Wingdings" w:char="F0FC"/>',
            '<w:sym w:font="Symbol" w:char="F0FF"/>',
            '<w:sym w:font="Symbol" w:char="not hex"/>',
            '<w:sym w:font="Symbol"/>',
        ],
    )
    def test_a_symbol_turva_cannot_name_is_shown_not_dropped(self, symbol: str) -> None:
        title = self.title_of(f'<w:r><w:t xml:space="preserve">Tick </w:t>{symbol}</w:r>')

        assert title == "Tick �"


class TestTrackedChanges:
    def test_moved_text_is_read_only_where_it_went(self) -> None:
        document = docx.Document()
        table = a_log(document, [["H-01", "", "", "", "3", "2"], ["H-02", "", "", "", "3", "2"]])
        runs_in(table.cell(1, 1), '<w:moveTo w:id="1"><w:r><w:t>Moved here</w:t></w:r></w:moveTo>')
        runs_in(
            table.cell(2, 1),
            '<w:r><w:t>Stays</w:t></w:r><w:moveFrom w:id="2"><w:r><w:t>Moved here</w:t></w:r></w:moveFrom>',
        )

        run = read_built(document)

        assert [item.title for item in run.candidates] == ["Moved here", "Stays"]

    def test_a_deleted_tab_or_line_break_is_not_read(self) -> None:
        document = docx.Document()
        table = a_log(document, [["H-01", "", "", "", "3", "2"]])
        runs_in(
            table.cell(1, 1),
            '<w:r><w:t>Kept</w:t></w:r><w:del w:id="1"><w:r><w:tab/><w:br/><w:delText>gone</w:delText></w:r></w:del>',
        )

        [candidate] = read_built(document).candidates

        assert candidate.title == "Kept"


class TestChoosingTheLog:
    def test_a_smaller_table_ahead_of_the_log_is_not_taken_for_it(self) -> None:
        document = docx.Document()
        defects = document.add_table(rows=2, cols=4)
        for column, text in enumerate(["ID", "Title", "Severity", "Status"]):
            defects.cell(0, column).text = text
        for column, text in enumerate(["DEF-1", "Slow search", "2", "Open"]):
            defects.cell(1, column).text = text
        a_log(document, [["H-01", "Wrong patient", "", "", "4", "1"]])

        run = read_built(document)

        assert [item.supplier_id for item in run.candidates] == ["H-01"]
        assert run.table["locator"] == {"table": 2}

    def test_of_two_equal_logs_the_first_is_taken_and_a_repeat_continues_it(self) -> None:
        log = [heading(text) for text in LOG_HEADINGS]
        defects = [heading(text) for text in ["ID", "Title", "Severity", "Status"]]

        assert choose_log([defects, log, None, log]) == [1, 3]
        assert choose_log([log, defects]) == [0]
        assert choose_log([defects[:2], None]) == []

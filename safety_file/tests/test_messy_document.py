"""TH-010: reading a realistic, untidy supplier report, every hazard accounted for.

`messy-dcb0129.docx` and `messy-dcb0129.pdf` are one fictional report, as a
supplier would send it: prose around everything, tables that are not the
hazard log, a log with a two-row heading and merged cells, tracked changes,
pictures, a watermark and a scanned page. `make_fixtures.py` builds both.

These tests state what Turva must make of each copy:

- every hazard row of the log is a candidate with the right cells, or an
  unreadable item, and none is passed over;
- nothing outside the log is read as a hazard;
- struck-out text is never read, and added text is;
- a score that cannot be read is never guessed.

The reading pinned here is the same for both copies, because it is the same
report: a plain row is a candidate, and a row with merged cells, a table in
a cell or a picture in a cell is unreadable for that reason. Where a reader
does something else, the test fails, and a Clinical Safety Officer decides
what the reader should do. No test here is skipped or loosened to pass.
"""

from __future__ import annotations

import io
import re
import zipfile
from pathlib import Path

import pytest

from safety_file.sources import Candidate, Extraction, Unreadable
from safety_file.sources.originals import sha256_of
from safety_file.sources.pdf import read_pdf
from safety_file.sources.word import read_word

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"
COPIES = ("word", "pdf")

# Characters in the supplier's own text, written as escapes so this file
# holds none of them.
NBSP = "\u00a0"
SOFT_HYPHEN = "\u00ad"
NB_HYPHEN = "\u2011"
EN_DASH = "\u2013"
EM_DASH = "\u2014"
MINUS = "\u2212"
LEFT_QUOTE = "\u201c"
RIGHT_QUOTE = "\u201d"
APOSTROPHE = "\u2019"
BULLET = "\u2022"
LESS_OR_EQUAL = "\u2264"

CANDIDATE = "candidate"


#: What the readers still get wrong, by the phase of the supplier ingestion
#: plan that fixes it. Each test here is expected to fail, strictly: one that
#: starts passing fails the run, so its entry goes with the fix, and a gap is
#: never left unseen. This empties as Phases 21 to 23 land, and then goes.
KNOWN_GAPS: dict[str, str] = {
    "test_no_hazard_row_is_silently_dropped[word]": "Phase 21: a row or cell inside a Word content control is lost",
    "test_a_hazard_row_is_a_candidate_or_unreadable_for_the_right_reason[word-H-11]": "Phase 21: a row or cell inside a Word content control is lost",
    "test_a_hazard_row_is_a_candidate_or_unreadable_for_the_right_reason[word-H-12]": "Phase 21: a row or cell inside a Word content control is lost",
    "test_every_row_of_the_log_is_counted_once[word]": "Phase 21: a row or cell inside a Word content control is lost",
    "test_the_whole_reading_is_as_pinned[word]": "Phase 21: a row or cell inside a Word content control is lost",
    "test_a_candidate_keeps_its_cells_word_for_word[word-H-11]": "Phase 21: a row or cell inside a Word content control is lost",
    "test_a_candidate_keeps_its_cells_word_for_word[word-H-12]": "Phase 21: a row or cell inside a Word content control is lost",
    "test_a_candidate_keeps_its_cells_word_for_word[word-H-13]": "Phase 21: a row or cell inside a Word content control is lost",
    "test_a_cell_inside_a_content_control_is_not_lost": "Phase 21: a row or cell inside a Word content control is lost",
    "test_a_row_inside_a_content_control_is_not_lost": "Phase 21: a row or cell inside a Word content control is lost",
    "test_a_non_breaking_hyphen_is_still_a_hyphen": "Phase 21: Word characters stored as elements, and moved text, are misread",
    "test_a_character_from_a_symbol_font_is_not_silently_dropped": "Phase 21: Word characters stored as elements, and moved text, are misread",
    "test_text_moved_by_a_tracked_change_is_read_only_where_it_went[word]": "Phase 21: Word characters stored as elements, and moved text, are misread",
    "test_a_table_of_defects_ahead_of_the_log_is_not_taken_for_the_log": "Phase 21: a table of defects ahead of the log is taken for it",
    "test_no_hazard_row_is_silently_dropped[pdf]": "Phase 22: the PDF log's last page and the scanned page are passed over",
    "test_a_hazard_row_is_a_candidate_or_unreadable_for_the_right_reason[pdf-H-12]": "Phase 22: the PDF log's last page and the scanned page are passed over",
    "test_a_hazard_row_is_a_candidate_or_unreadable_for_the_right_reason[pdf-H-13]": "Phase 22: the PDF log's last page and the scanned page are passed over",
    "test_every_row_of_the_log_is_counted_once[pdf]": "Phase 22: the PDF log's last page and the scanned page are passed over",
    "test_the_pdf_log_is_found_on_every_page_it_runs_over": "Phase 22: the PDF log's last page and the scanned page are passed over",
    "test_the_scanned_page_among_the_log_s_pages_is_reported": "Phase 22: the PDF log's last page and the scanned page are passed over",
    "test_a_candidate_keeps_its_cells_word_for_word[pdf-H-12]": "Phase 22: the PDF log's last page and the scanned page are passed over",
    "test_a_candidate_keeps_its_cells_word_for_word[pdf-H-13]": "Phase 22: the PDF log's last page and the scanned page are passed over",
    "test_every_candidate_is_a_hazard_row_of_the_log[pdf]": "Phase 22: the PDF's watermark letters are read into cells",
    "test_the_draft_watermark_is_not_read_into_a_row[pdf]": "Phase 22: the PDF's watermark letters are read into cells",
    "test_a_candidate_keeps_its_cells_word_for_word[pdf-H-01]": "Phase 22: the PDF's watermark letters are read into cells",
    "test_a_candidate_keeps_its_cells_word_for_word[pdf-H-11]": "Phase 22: the PDF's watermark letters are read into cells",
    "test_a_hazard_row_is_a_candidate_or_unreadable_for_the_right_reason[pdf-H-05]": "Phase 23: merged-down cells, tables and pictures in PDF cells are not seen",
    "test_a_hazard_row_is_a_candidate_or_unreadable_for_the_right_reason[pdf-H-07]": "Phase 23: merged-down cells, tables and pictures in PDF cells are not seen",
    "test_a_hazard_row_is_a_candidate_or_unreadable_for_the_right_reason[pdf-H-08]": "Phase 23: merged-down cells, tables and pictures in PDF cells are not seen",
    "test_a_hazard_row_is_a_candidate_or_unreadable_for_the_right_reason[pdf-H-10]": "Phase 23: merged-down cells, tables and pictures in PDF cells are not seen",
    "test_the_whole_reading_is_as_pinned[pdf]": "Phase 23: merged-down cells, tables and pictures in PDF cells are not seen",
}


@pytest.fixture(autouse=True)
def _known_gap(request: pytest.FixtureRequest) -> None:
    """Mark a test in `KNOWN_GAPS` as expected to fail until its phase lands."""
    reason = KNOWN_GAPS.get(request.node.name)
    if reason is not None:
        request.applymarker(pytest.mark.xfail(reason=reason, strict=True))


#: What each hazard row of the log must come out as, in both copies: a
#: candidate, or unreadable for this reason. H-03 and H-04 share one row.
EXPECTED = {
    "H-01": CANDIDATE,
    "H-02": CANDIDATE,
    # Its first two cells are merged across.
    "H-03 / H-04": "merged_cells",
    # These two share one Harm cell, merged down.
    "H-05": "merged_cells",
    "H-06": "merged_cells",
    # A table inside its Controls cell.
    "H-07": "unsupported_construct",
    # A warning icon beside the hazard's name.
    "H-08": "image_only",
    "H-09": CANDIDATE,
    # Its severity is only a picture.
    "H-10": "image_only",
    "H-11": CANDIDATE,
    "H-12": CANDIDATE,
    "H-13": CANDIDATE,
}

#: The supplier's residual severity and likelihood, where the cell is exactly
#: a number from 1 to 5. The log scores each hazard twice, under "Initial
#: risk" and "Residual risk", and Turva proposes the residual pair, as Mark
#: Bailey decided as CSO on 9 December 2026. Anything else, such as "Major",
#: "3 - Moderate", "L", "N/A", "TBC", "Choose an item.", a blank or a
#: picture, is not a score Turva may record.
EXACT_SCORES: dict[str, tuple[int | None, int | None]] = {
    "H-01": (4, 1),
    "H-02": (None, 2),
    "H-03 / H-04": (3, 1),
    "H-05": (2, 2),
    "H-06": (3, 1),
    "H-07": (4, 1),
    "H-08": (None, None),
    "H-09": (None, None),
    "H-10": (5, 1),
    "H-11": (5, None),
    "H-12": (3, 1),
    "H-13": (2, 3),
}

#: Every row of the Word log after its first heading row, in order: its row
#: number, what it must come out as, and the hazard it holds, if any.
WORD_READING = [
    (1, "merged_cells", ""),  # the second heading row
    (2, "merged_cells", ""),  # "Section 1: Records and results"
    (3, CANDIDATE, "H-01"),
    (4, CANDIDATE, "H-02"),
    (5, "merged_cells", "H-03 / H-04"),
    (6, "unsupported_construct", ""),  # an empty spacer row
    (7, "merged_cells", "H-05"),
    (8, "merged_cells", "H-06"),
    (9, "unsupported_construct", "H-07"),
    (10, "unsupported_construct", ""),  # a row struck out by a tracked change
    (11, "merged_cells", ""),  # the second table's second heading row
    (12, "merged_cells", ""),  # "Section 2: Prescribing"
    (13, "image_only", "H-08"),
    (14, CANDIDATE, "H-09"),
    (15, "merged_cells", ""),  # the headings pasted in again, two rows
    (16, "merged_cells", ""),
    (17, "image_only", "H-10"),
    (18, CANDIDATE, "H-11"),
    (19, CANDIDATE, "H-12"),
    (20, CANDIDATE, "H-13"),
    (21, "merged_cells", ""),  # "End of hazard log"
]

#: The same for the PDF. Its log runs over four pages, each starting with the
#: headings again, and it has no struck-out row.
PDF_READING = [
    (1, "merged_cells", ""),  # page 5: the second heading row
    (2, "merged_cells", ""),  # "Section 1: Records and results"
    (3, CANDIDATE, "H-01"),
    (4, CANDIDATE, "H-02"),
    (5, "merged_cells", "H-03 / H-04"),
    (6, "unsupported_construct", ""),  # an empty spacer row
    (7, "merged_cells", "H-05"),
    (8, "merged_cells", "H-06"),
    (9, "merged_cells", ""),  # page 7: the second heading row
    (10, "unsupported_construct", "H-07"),
    (11, "merged_cells", ""),  # the second table's second heading row
    (12, "merged_cells", ""),  # "Section 2: Prescribing"
    (13, "image_only", "H-08"),
    (14, CANDIDATE, "H-09"),
    (15, "merged_cells", ""),  # page 8: the second heading row
    (16, "image_only", "H-10"),
    (17, "merged_cells", ""),  # the headings pasted in again, two rows
    (18, "merged_cells", ""),
    (19, CANDIDATE, "H-11"),
    (20, "merged_cells", ""),  # page 9: the second heading row
    (21, CANDIDATE, "H-12"),
    (22, CANDIDATE, "H-13"),
    (23, "merged_cells", ""),  # "End of hazard log"
]
READINGS = {"word": WORD_READING, "pdf": PDF_READING}

#: Words that appear in the report only outside its hazard log: in the other
#: tables, the prose, the running header and footer, a footnote and a comment.
OUTSIDE_THE_LOG = [
    "DEF-1",
    "Print preview",
    "Search is slow",
    "EXR-",
    "Commercial in confidence",
    "Example Supplier",
    "Page ",
    "DRAFT",
    "Version",
    "Issued for release",
    "Very high",
    "Catastrophic",
    "Considerable",
    "Interpretation",
    "Signature",
    "Head of Product",
    "Definition",
    "potential source of harm",
    "A-07",
    "A-08",
    "Target date",
    "Contents",
    "Introduction",
    "long-term condition review",
    "service desk before issue",
    "customers of the supplier",
    "supplier portal",
    "relate to prescribing",
    "Table 4",
    "release 9",
]

#: The Word copy's cells for the rows that must be candidates, word for word.
#: H-09's Cause cell is left to its own tests below.
WORD_CELLS: dict[str, list[str | None]] = {
    "H-01": [
        "H-01",
        "Wrong patient record displayed",
        "Two patients share a name and date of birth (see the identity matching specification)",
        f"{LEFT_QUOTE}A clinician reads another patient{APOSTROPHE}s results{RIGHT_QUOTE}",
        f"Treatment based on the wrong results within 24{NBSP}hours",
        "NHS number shown on every screen.\n"
        "Banner turns amber when two open records share a surname\n"
        "Second identifier asked for before results open\n"
        "Reviewed at the hazard workshop on 14 April 2026",
        *("4", "3", "High", "4", "1", "Medium"),
    ],
    "H-02": [
        "H-02",
        "Reminder not sent",
        "The reminder service is paused during planned maintenance",
        "A patient misses a review",
        "Delayed treatment",
        "Upgrade checklist confirms reminders resume (see section 4.2)",
        *(f"3 {EN_DASH} Moderate", "3", "Medium", f"3 {EN_DASH} Moderate", "2", "Low"),
    ],
    "H-09": [
        "H-09",
        "Anticoagulant dose not adjusted",
        None,
        f"The dose stays at the full rate {EM_DASH} not the reduced one {EM_DASH} for a "
        f"long{NB_HYPHEN}term patient",
        f"Major bleed (re{SOFT_HYPHEN}admission likely); INR change of {MINUS}0.5 missed",
        "Renal function shown beside the dose. Pharmacist reviews every new prescription.",
        *("High (4)", "", "", "N/A", "TBC", ""),
    ],
    "H-11": [
        "H-11",
        "Duplicate prescription issued",
        "The Issue button is pressed twice",
        "Two prescriptions reach the pharmacy",
        "Double dose taken",
        "The button is disabled after the first press",
        *("5", "1", "Medium", "5", "Choose an item.", "Low"),
    ],
    "H-12": [
        "H-12",
        "Repeat prescription issued after the stop date",
        "Stop date held in a note, not in the stop date field",
        "A stopped medicine is issued again",
        "Avoidable side effects",
        "Stop date field is mandatory on new prescriptions",
        *("3", "3", "Medium", "3", "1", "Low"),
    ],
    "H-13": [
        "H-13",
        "Interaction warning overridden without a reason",
        "The reason box is optional",
        "No record of why a warning was overridden",
        "An avoidable interaction",
        "Override reasons are audited monthly.",
        *("2", "5", "Medium", "2", "3", "Low"),
    ],
}

#: The PDF copy's cells for the same rows, with the line breaks the page has.
#: A bullet and a footnote marker are characters like any other in a PDF, and
#: its non-breaking space is drawn, and read, as a space.
PDF_CELLS: dict[str, list[str | None]] = {
    "H-01": [
        "H-01",
        "Wrong patient record displayed",
        "Two patients share a name and date\nof birth (see the identity matching\nspecification)",
        f"{LEFT_QUOTE}A clinician reads another patient{APOSTROPHE}s\nresults{RIGHT_QUOTE}",
        "Treatment based on the wrong\nresults within 24 hours",
        "NHS number shown on every screen.\n"
        f"{BULLET} Banner turns amber when two open\nrecords share a surname\n"
        f"{BULLET} Second identifier asked for before results\nopen\n"
        "Reviewed at the hazard workshop on 14\nApril 2026",
        *("4", "3", "High", "4", "1", "Medium"),
    ],
    "H-02": [
        "H-02",
        "Reminder not sent",
        "The reminder service is paused during\nplanned maintenance",
        # The footnote's marker, a small raised 1, follows the last word.
        "A patient misses a review1",
        "Delayed treatment",
        "Upgrade checklist confirms reminders\nresume (see section 4.2)",
        *(f"3 {EN_DASH}\nModerate", "3", "Medium", f"3 {EN_DASH}\nModerate", "2", "Low"),
    ],
    "H-09": [
        "H-09",
        # A word hyphenated where its line breaks, kept as the page has it.
        "Anticoagu-\nlant dose not adjusted",
        f"Renal function result is 2{EN_DASH}4 days old\n(co-prescribing not checked), so the\n"
        f"dose is not reduced when eGFR is {LESS_OR_EQUAL}\n30",
        f"The dose stays at the full rate {EM_DASH}\nnot the reduced one {EM_DASH} for a\n"
        "long-term patient",
        f"Major bleed (readmission\nlikely); INR change of {EN_DASH}0.5\nmissed",
        "Renal function shown beside the dose.\nPharmacist reviews every new\nprescription.",
        *("High (4)", "", "", "N/A", "TBC", ""),
    ],
    "H-11": [
        "H-11",
        "Duplicate prescription issued",
        "The Issue button is pressed twice",
        "Two prescriptions reach the\npharmacy",
        "Double dose taken",
        "The button is disabled after the first press",
        *("5", "1", "Medium", "5", "Choose an\nitem.", "Low"),
    ],
    "H-12": [
        "H-12",
        "Repeat prescription issued after\nthe stop date",
        "Stop date held in a note, not in the\nstop date field",
        "A stopped medicine is issued\nagain",
        "Avoidable side effects",
        "Stop date field is mandatory on new\nprescriptions",
        *("3", "3", "Medium", "3", "1", "Low"),
    ],
    "H-13": [
        "H-13",
        "Interaction warning overridden\nwithout a reason",
        "The reason box is optional",
        "No record of why a warning was\noverridden",
        "An avoidable interaction",
        "Override reasons are audited monthly.",
        *("2", "5", "Medium", "2", "3", "Low"),
    ],
}
CELLS = {"word": WORD_CELLS, "pdf": PDF_CELLS}

Item = Candidate | Unreadable


def read_copy(copy: str) -> Extraction:
    """One run over the Word or the PDF copy of the messy report."""
    name = "messy-dcb0129.docx" if copy == "word" else "messy-dcb0129.pdf"
    data = (FIXTURES / name).read_bytes()
    reader = read_word if copy == "word" else read_pdf

    return reader(data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001")


@pytest.fixture(scope="module")
def runs() -> dict[str, Extraction]:
    return {copy: read_copy(copy) for copy in COPIES}


def kind(item: Item) -> str:
    """What a row came out as: a candidate, or the reason it is unreadable."""
    return CANDIDATE if isinstance(item, Candidate) else item.reason


def parts(item: Item) -> list[str]:
    """The pieces of text Turva kept of a row: its cells, or the cells in its excerpt."""
    return list(item.cells) if isinstance(item, Candidate) else item.excerpt.split(" / ")


def kept(item: Item) -> str:
    """Everything Turva kept of a row, as one text with its cells set apart."""
    return " / ".join(item.cells) if isinstance(item, Candidate) else item.excerpt


def plain(text: str) -> str:
    """Text with its line breaks and runs of spaces as single spaces."""
    return " ".join(text.split())


def hazard(item: Item) -> str:
    """The hazard reference a row starts with, or "" for a row that holds none."""
    found = re.match(r"H-\d\d(?: / H-\d\d)?", kept(item).lstrip())

    return found.group() if found else ""


def rows_for(run: Extraction, reference: str) -> list[Item]:
    return [item for item in run.items if hazard(item) == reference]


def row_for(run: Extraction, reference: str) -> Item:
    """The one row holding a hazard, however it came out."""
    found = rows_for(run, reference)
    assert len(found) == 1, (
        f"{reference} is in the hazard log once, and in the run {len(found)} times"
    )

    return found[0]


def everything_kept(run: Extraction) -> str:
    return "\n".join(kept(item) for item in run.items)


class TestEveryHazardRowIsAccountedFor:
    @pytest.mark.parametrize("copy", COPIES)
    def test_no_hazard_row_is_silently_dropped(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        run = runs[copy]

        dropped = [reference for reference in EXPECTED if not rows_for(run, reference)]

        assert dropped == []

    @pytest.mark.parametrize("copy", COPIES)
    def test_no_hazard_row_is_read_twice(self, runs: dict[str, Extraction], copy: str) -> None:
        run = runs[copy]

        repeated = [reference for reference in EXPECTED if len(rows_for(run, reference)) > 1]

        assert repeated == []

    @pytest.mark.parametrize("reference", EXPECTED)
    @pytest.mark.parametrize("copy", COPIES)
    def test_a_hazard_row_is_a_candidate_or_unreadable_for_the_right_reason(
        self, runs: dict[str, Extraction], copy: str, reference: str
    ) -> None:
        row = row_for(runs[copy], reference)

        assert kind(row) == EXPECTED[reference]

    @pytest.mark.parametrize("copy", COPIES)
    def test_every_row_of_the_log_is_counted_once(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        run = runs[copy]

        assert run.rows_seen == len(READINGS[copy])
        assert sorted(item.row or 0 for item in run.items) == list(range(1, run.rows_seen + 1))

    @pytest.mark.parametrize("copy", COPIES)
    def test_the_whole_reading_is_as_pinned(self, runs: dict[str, Extraction], copy: str) -> None:
        run = runs[copy]

        reading = sorted((item.row or 0, kind(item), hazard(item)) for item in run.items)

        assert reading == READINGS[copy]

    def test_the_word_log_is_found_in_its_two_tables_and_no_other(
        self, runs: dict[str, Extraction]
    ) -> None:
        # Five tables come before the log, and four after it.
        assert runs["word"].table["locator"] == {"tables": [6, 7]}

    def test_the_pdf_log_is_found_on_every_page_it_runs_over(
        self, runs: dict[str, Extraction]
    ) -> None:
        # The log is drawn as five tables on four pages, each starting with
        # the headings again. The other numbers are each page's running
        # header, and the table inside H-07's Controls cell.
        assert runs["pdf"].table["locator"] == {
            "pages": [5, 7, 8, 9],
            "tables": [11, 13, 15, 17, 19],
        }

    def test_the_scanned_page_among_the_log_s_pages_is_reported(
        self, runs: dict[str, Extraction]
    ) -> None:
        # Page 6 of the PDF is only a picture, between two pages of the log.
        # Turva cannot read it, and whatever it holds must not pass unmentioned.
        assert any(item.location.get("page") == 6 for item in runs["pdf"].unreadable)

    @pytest.mark.parametrize("copy", COPIES)
    def test_the_run_saves_and_reads_back_unchanged(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        run = runs[copy]

        assert Extraction.from_dict(run.to_dict()).to_dict() == run.to_dict()


class TestTheHeadings:
    @pytest.mark.parametrize("copy", COPIES)
    def test_the_text_columns_are_found_from_the_first_heading_row(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        column_map = runs[copy].column_map

        assert [
            column_map[field]
            for field in ("supplier_id", "title", "cause", "effect", "harm", "controls")
        ] == [0, 1, 2, 3, 4, 5]

    @pytest.mark.parametrize("copy", COPIES)
    def test_the_score_columns_under_the_two_row_heading_are_found(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        # "Severity" and "Likelihood" are in the second heading row, once
        # under "Initial risk" (columns 6 and 7) and once under "Residual
        # risk" (columns 9 and 10). The residual pair is proposed, as Mark
        # Bailey decided as CSO on 9 December 2026.
        run = runs[copy]
        column_map = run.column_map

        assert (column_map["severity"], column_map["likelihood"]) == (9, 10)
        assert [run.table["headers"][index] for index in (6, 9, 10)] == [
            "Initial risk Severity",
            "Residual risk Severity",
            "Residual risk Likelihood",
        ]

    @pytest.mark.parametrize("copy", COPIES)
    def test_the_residual_scores_are_the_ones_read(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        # H-01's initial risk is 4 and 3, and its residual 4 and 1.
        row = row_for(runs[copy], "H-01")

        assert isinstance(row, Candidate)
        assert (row.severity, row.likelihood) == EXACT_SCORES["H-01"]


class TestNothingElseIsRead:
    @pytest.mark.parametrize("copy", COPIES)
    def test_every_candidate_is_a_hazard_row_of_the_log(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        # Not a heading row, a section heading, a spacer, the closing row, a
        # row of another table, or anything from the prose.
        strays = [kept(item) for item in runs[copy].candidates if hazard(item) not in EXPECTED]

        assert strays == []

    @pytest.mark.parametrize("copy", COPIES)
    def test_nothing_from_outside_the_log_is_read(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        # The other tables, the prose, the running header and footer with its
        # page numbers, the footnotes and the reviewer's comment.
        everything = plain(everything_kept(runs[copy]))

        read = [words for words in OUTSIDE_THE_LOG if words in everything]

        assert read == []

    @pytest.mark.parametrize("copy", COPIES)
    def test_the_draft_watermark_is_not_read_into_a_row(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        # The watermark's letters lie across the page behind the log. None
        # may turn up as a line of a cell: no cell of the log has a line
        # that is one of those letters alone.
        marked = [
            part
            for item in runs[copy].items
            for part in parts(item)
            if any(line.strip() in set("DRAFT") for line in part.split("\n") if line.strip())
        ]

        assert marked == []

    @pytest.mark.parametrize("copy", COPIES)
    def test_a_hazard_only_in_the_prose_or_an_appendix_is_beyond_the_table_reader(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        # H-14 is described only in section 4, and H-15 only in a table of
        # open actions. Turva reads the hazard log's table and nothing else,
        # so it finds neither: the page tells the reviewer it may have missed
        # some. Pinned so a change to that is a decision, not an accident.
        everything = everything_kept(runs[copy])

        assert "H-14" not in everything
        assert "H-15" not in everything


def test_a_table_of_defects_ahead_of_the_log_is_not_taken_for_the_log() -> None:
    # Appendix C lists software defects under "ID", "Title", "Severity" and
    # "Status", with a number from 1 to 5 for each. In the report it comes
    # after the hazard log. Here the same table is moved to just before
    # section 5, where a supplier might as easily put it.
    source = zipfile.ZipFile(FIXTURES / "messy-dcb0129.docx")
    package = {info.filename: source.read(info.filename) for info in source.infolist()}
    document = package["word/document.xml"].decode()
    start, end = document.rindex("<w:tbl>"), document.rindex("</w:tbl>") + len("</w:tbl>")
    defects, rest = document[start:end], document[:start] + document[end:]
    log = rest.rindex("<w:p>", 0, rest.rindex("5 Hazard log</w:t>"))
    package["word/document.xml"] = (rest[:log] + defects + rest[log:]).encode()
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as moved:
        for name, content in package.items():
            moved.writestr(name, content)
    data = buffer.getvalue()

    run = read_word(
        data, source_id="SRC-001", source_sha256=sha256_of(data), extraction_id="EXT-001"
    )

    assert "DEF-101" in defects
    assert [kept(item) for item in run.candidates if "DEF-" in kept(item)] == []
    assert rows_for(run, "H-01") != []


class TestTrackedChanges:
    @pytest.mark.parametrize("copy", COPIES)
    def test_inserted_text_is_read(self, runs: dict[str, Extraction], copy: str) -> None:
        row = row_for(runs[copy], "H-02")

        assert "The reminder service is paused during planned maintenance" in plain(kept(row))

    @pytest.mark.parametrize("copy", COPIES)
    def test_deleted_text_is_never_read(self, runs: dict[str, Extraction], copy: str) -> None:
        everything = plain(everything_kept(runs[copy]))

        # Words struck out of H-02's Cause.
        assert "an upgrade" not in everything
        # A whole row struck out of the log.
        assert "H-16" not in everything
        assert "Duplicate reminder" not in everything

    @pytest.mark.parametrize("copy", COPIES)
    def test_text_moved_by_a_tracked_change_is_read_only_where_it_went(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        # A control was moved from H-13 to H-09 with tracked changes on. It
        # is H-09's control now, and no longer H-13's.
        holding = [
            hazard(item)
            for item in runs[copy].items
            if "Pharmacist reviews every new prescription." in plain(kept(item))
        ]

        assert holding == ["H-09"]


class TestScores:
    @pytest.mark.parametrize("copy", COPIES)
    def test_a_score_that_cannot_be_read_is_never_guessed(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        # A candidate's score is the supplier's exact number or nothing:
        # never a number worked out from "Major", "M", "3 - Moderate",
        # "High (4)", "N/A", "TBC", a blank, a colour or a picture, and never
        # a number from another column.
        guessed = []

        for candidate in runs[copy].candidates:
            severity, likelihood = EXACT_SCORES.get(hazard(candidate), (None, None))
            if candidate.severity not in (None, severity):
                guessed.append((hazard(candidate), "severity", candidate.severity))
            if candidate.likelihood not in (None, likelihood):
                guessed.append((hazard(candidate), "likelihood", candidate.likelihood))

        assert guessed == []

    @pytest.mark.parametrize("copy", COPIES)
    def test_a_risk_shown_only_by_a_colour_gives_no_text(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        # H-09's initial risk is a red cell with nothing written in it. After
        # its severity, "High (4)", the row has a blank likelihood, that
        # cell, then "N/A" and "TBC": no risk word may appear among them.
        after_severity = kept(row_for(runs[copy], "H-09")).split("High (4)")[1]

        assert not re.search(r"Low|Medium|High|Red|red|FF0000|\d", after_severity)

    @pytest.mark.parametrize("copy", COPIES)
    def test_a_supplier_risk_is_never_a_structured_value(
        self, runs: dict[str, Extraction], copy: str
    ) -> None:
        run = runs[copy]

        assert "risk" not in run.column_map
        assert all(
            set(candidate.to_dict()) & {"risk", "risk_level"} == set()
            for candidate in run.candidates
        )


class TestCellsWordForWord:
    @pytest.mark.parametrize("reference", WORD_CELLS)
    @pytest.mark.parametrize("copy", COPIES)
    def test_a_candidate_keeps_its_cells_word_for_word(
        self, runs: dict[str, Extraction], copy: str, reference: str
    ) -> None:
        row = row_for(runs[copy], reference)
        expected = CELLS[copy][reference]

        assert isinstance(row, Candidate), f"{reference} is unreadable: {row.reason}"
        assert len(row.cells) == len(expected)
        # A cell pinned as None is left to a test of its own.
        assert [
            cell for cell, pinned in zip(row.cells, expected, strict=True) if pinned is not None
        ] == [pinned for pinned in expected if pinned is not None]


class TestWordFormattingNoise:
    """What the Word copy's formatting must not do to a row's text.

    Each checks the text Turva kept of the row, whether the row came out as a
    candidate or as unreadable, so one finding does not hide another.
    """

    @pytest.fixture
    def run(self, runs: dict[str, Extraction]) -> Extraction:
        return runs["word"]

    def test_a_word_split_across_runs_by_its_formatting_is_one_word(self, run: Extraction) -> None:
        # "Wrong" and "displayed" are each two runs: bold red, italic,
        # highlighted, and in three fonts.
        assert "Wrong patient record displayed" in parts(row_for(run, "H-01"))

    def test_the_text_of_a_hyperlink_is_read(self, run: Extraction) -> None:
        assert (
            "Two patients share a name and date of birth (see the identity matching specification)"
            in parts(row_for(run, "H-01"))
        )

    def test_smart_quotes_and_a_non_breaking_space_are_kept_as_typed(self, run: Extraction) -> None:
        row = parts(row_for(run, "H-01"))

        assert (
            f"{LEFT_QUOTE}A clinician reads another patient{APOSTROPHE}s results{RIGHT_QUOTE}"
            in row
        )
        assert f"Treatment based on the wrong results within 24{NBSP}hours" in row

    def test_paragraphs_and_a_bullet_list_in_one_cell_are_kept_as_lines(
        self, run: Extraction
    ) -> None:
        # The smart tag around the date is read too.
        assert (
            "NHS number shown on every screen.\n"
            "Banner turns amber when two open records share a surname\n"
            "Second identifier asked for before results open\n"
            "Reviewed at the hazard workshop on 14 April 2026"
        ) in parts(row_for(run, "H-01"))

    def test_a_field_gives_its_result_and_not_its_code(self, run: Extraction) -> None:
        row = kept(row_for(run, "H-02"))

        assert "Upgrade checklist confirms reminders resume (see section 4.2)" in row
        assert "REF" not in row

    def test_a_comment_and_a_footnote_are_not_read_into_the_cell(self, run: Extraction) -> None:
        row = parts(row_for(run, "H-02"))

        assert "The reminder service is paused during planned maintenance" in row
        assert "A patient misses a review" in row

    def test_a_line_break_and_a_tab_in_a_cell_are_kept(self, run: Extraction) -> None:
        assert "Allergy recorded as free text\n(not coded)\tlegacy records only" in parts(
            row_for(run, "H-08")
        )

    def test_a_picture_s_description_is_not_read_as_text(self, run: Extraction) -> None:
        everything = everything_kept(run)

        assert "Warning icon" not in everything
        assert "Severity block" not in everything

    def test_an_optional_hyphen_does_not_break_its_word(self, run: Extraction) -> None:
        assert "Anticoagulant dose not adjusted" in parts(row_for(run, "H-09"))

    def test_a_non_breaking_hyphen_is_still_a_hyphen(self, run: Extraction) -> None:
        # Typed as the hyphen that keeps "co-prescribing" on one line. Either
        # hyphen will do; the word run together will not.
        row = kept(row_for(run, "H-09"))

        assert "co-prescribing" in row or f"co{NB_HYPHEN}prescribing" in row

    def test_a_character_from_a_symbol_font_is_not_silently_dropped(self, run: Extraction) -> None:
        # The Cause reads "when eGFR is [less than or equal to] 30", the sign
        # set in the Symbol font. Without it the cell says something else.
        row = kept(row_for(run, "H-09"))

        assert "eGFR is  30" not in row
        assert "eGFR is 30" not in row

    def test_dashes_and_hyphens_the_supplier_typed_are_kept(self, run: Extraction) -> None:
        row = parts(row_for(run, "H-09"))

        assert (
            f"The dose stays at the full rate {EM_DASH} not the reduced one {EM_DASH} for a "
            f"long{NB_HYPHEN}term patient"
        ) in row
        assert (
            f"Major bleed (re{SOFT_HYPHEN}admission likely); INR change of {MINUS}0.5 missed" in row
        )
        assert f"3 {EN_DASH} Moderate" in parts(row_for(run, "H-02"))

    def test_text_inside_a_content_control_is_read(self, run: Extraction) -> None:
        row = parts(row_for(run, "H-11"))

        # Around a paragraph, around a few words, and around a drop-down's choice.
        assert "Duplicate prescription issued" in row
        assert "The Issue button is pressed twice" in row
        # A drop-down nobody filled in shows its prompt, which is what the page says.
        assert "Choose an item." in row

    def test_a_cell_inside_a_content_control_is_not_lost(self, run: Extraction) -> None:
        # H-11's initial likelihood, "1", is a cell wrapped whole in a content
        # control. The scores must all be there, in order.
        assert parts(row_for(run, "H-11"))[-6:] == [
            "5",
            "1",
            "Medium",
            "5",
            "Choose an item.",
            "Low",
        ]

    def test_a_row_inside_a_content_control_is_not_lost(self, run: Extraction) -> None:
        # H-12's whole row is wrapped in a content control, as a repeating
        # section of a form is.
        assert "Repeat prescription issued after the stop date" in everything_kept(run)

    def test_the_two_row_heading_is_recorded_as_the_headers(self, run: Extraction) -> None:
        # One heading per column: each score heading joined to the one above.
        assert run.table["headers"] == [
            "Ref",
            "Hazard",
            "Cause",
            "Effect",
            "Harm",
            "Existing\ncontrols",
            "Initial risk Severity",
            "Initial risk Likelihood",
            "Initial risk Risk",
            "Residual risk Severity",
            "Residual risk Likelihood",
            "Residual risk Risk",
        ]


class TestPdfLayoutNoise:
    """What the PDF copy's layout must not do to a row's text."""

    @pytest.fixture
    def run(self, runs: dict[str, Extraction]) -> Extraction:
        return runs["pdf"]

    def test_a_word_hyphenated_over_a_line_break_is_kept_as_the_page_has_it(
        self, run: Extraction
    ) -> None:
        # Not joined up: Turva cannot tell a line-break hyphen from a real one.
        assert "Anticoagu-\nlant dose not adjusted" in parts(row_for(run, "H-09"))

    def test_a_character_from_a_symbol_font_is_read(self, run: Extraction) -> None:
        assert f"eGFR is {LESS_OR_EQUAL} 30" in plain(kept(row_for(run, "H-09")))

    def test_a_footnote_marker_is_read_as_the_page_has_it(self, run: Extraction) -> None:
        # The marker is a small raised 1 straight after "review". A PDF holds
        # it as a character like any other, so it is read as one: pinned so a
        # change to that is noticed.
        assert "A patient misses a review1" in parts(row_for(run, "H-02"))

    def test_a_table_inside_a_cell_keeps_its_words(self, run: Extraction) -> None:
        row = plain(kept(row_for(run, "H-07")))

        for words in (
            "Reference ranges",
            "Laboratory lead",
            "Monthly audit",
            "Clinical safety team",
        ):
            assert words in row

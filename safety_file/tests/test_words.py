"""Tests for which typed words a safety file can store as typed."""

from __future__ import annotations

import pytest

from safety_file.words import (
    Markdown,
    Words,
    as_markdown,
    as_paragraphs,
    as_words,
    many_lines_problem,
    one_line_problem,
)


class TestOneLine:
    @pytest.mark.parametrize(
        "text", ["BP@Home", 'BP "Home" *beta* | <div>', "R&D \\ Unit_1", "BP «Home»", ""]
    )
    def test_words_on_one_line_are_stored(self, text: str) -> None:
        assert one_line_problem(text) is None

    @pytest.mark.parametrize(
        ("text", "problem"),
        [
            ("BP\nHome", "a line break"),
            ("BP\r\nHome", "a line break"),
            ("BP\x85Home", "a next-line character (U+0085)"),
            ("BP\u2028Home", "a line separator (U+2028)"),
            ("BP\u2029Home", "a paragraph separator (U+2029)"),
            ("BP\tHome", "a tab"),
            ("BP\x00Home", "a control character (U+0000)"),
            ("BP\x7fHome", "a control character (U+007F)"),
        ],
    )
    def test_each_character_that_breaks_a_line_is_named(self, text: str, problem: str) -> None:
        assert one_line_problem(text) == problem


class TestManyLines:
    def test_line_breaks_and_tabs_a_text_box_sends_are_stored(self) -> None:
        assert many_lines_problem("Used by nurses.\r\nNot for children.\n\tAt home.") is None

    @pytest.mark.parametrize(
        ("text", "problem"),
        [
            ("Used\u2028here", "a line separator (U+2028)"),
            ("Used\u2029here", "a paragraph separator (U+2029)"),
            ("Used\x85here", "a next-line character (U+0085)"),
            ("Used\x07here", "a control character (U+0007)"),
        ],
    )
    def test_other_line_ends_and_control_characters_are_named(
        self, text: str, problem: str
    ) -> None:
        assert many_lines_problem(text) == problem


class TestWrittenAsWords:
    """Each rule is the one the document editor follows when it writes words.

    These check the text written. `app/safetyfiles/tests/test_words_reading.py`
    checks that every reader reads it back as typed.
    """

    @pytest.mark.parametrize(
        ("typed", "written"),
        [
            ("BP@Home", "BP@Home"),
            ("R&D <div> a > b", "R&amp;D &lt;div&gt; a &gt; b"),
            (
                "*beta* _x_ `code` [link] {: .hidden }",
                r"\*beta\* \_x\_ \`code\` \[link\] \{: .hidden }",
            ),
            (r"BP\Home", r"BP\\Home"),
            ("a | b", r"a \| b"),
            ("~small~", "&#126;small&#126;"),
            ("^^big^^ 2^3", "&#94;&#94;big&#94;&#94; 2&#94;3"),
            ("C#", r"C\#"),
            ("BP #2 and 3. here", "BP #2 and 3. here"),
        ],
    )
    def test_marks_anywhere_in_a_line(self, typed: str, written: str) -> None:
        assert as_words(typed) == written

    @pytest.mark.parametrize(
        ("typed", "written"),
        [
            ("# Not a heading", r"\# Not a heading"),
            ("#1 priority", r"\#1 priority"),
            ("> not a quote", "&gt; not a quote"),
            ("- not a bullet", r"\- not a bullet"),
            ("+ not a bullet", r"\+ not a bullet"),
            ("---", r"\---"),
            ("-1 degrees", "-1 degrees"),
            ("1. Not a list", r"1\. Not a list"),
            ("2) Not a list", r"2\) Not a list"),
            ("2026.", r"2026\."),
            ("!!! not a box", "&#33;!! not a box"),
            ("??? not a box", "&#63;?? not a box"),
            ("===", "&#61;=="),
            ("= sign", "= sign"),
        ],
    )
    def test_marks_at_the_start_of_a_line(self, typed: str, written: str) -> None:
        assert as_words(typed) == written

    def test_spaces_at_either_end_are_dropped(self) -> None:
        # Four spaces would start a code block, and two at the end a line break.
        assert as_words("    indented  ") == "indented"
        assert as_words("\u00a0BP@Home\u00a0") == "BP@Home"

    @pytest.mark.parametrize("line_break", ["\n", "\r\n", "\r", "\u2028", "\u2029", "\x85"])
    def test_one_line_writes_a_line_break_as_a_space(self, line_break: str) -> None:
        assert as_words(f"Ann{line_break}Smith") == "Ann Smith"

    def test_each_line_typed_is_its_own_paragraph(self) -> None:
        typed = "Used by nurses.\r\nNot for children.\n\n\n  # At home\n"

        assert as_paragraphs(typed) == "Used by nurses.\n\nNot for children.\n\n\\# At home"

    def test_the_date_and_identifier_written_as_words_are_unchanged(self) -> None:
        assert as_words("2026-12-21") == "2026-12-21"
        assert (
            as_words("6f1c2b0e-8a5d-4c1e-9b7a-2d3e4f5a6b7c")
            == "6f1c2b0e-8a5d-4c1e-9b7a-2d3e4f5a6b7c"
        )


class TestPlacedValues:
    def test_markdown_is_placed_as_it_is(self) -> None:
        assert as_markdown(Markdown("*To be completed.*")) == "*To be completed.*"

    def test_words_are_escaped(self) -> None:
        assert as_markdown(Words("*beta*")) == r"\*beta\*"
        assert as_markdown(Words("a\nb", paragraphs=True)) == "a\n\nb"

    def test_a_value_nobody_marked_is_escaped_as_one_line_of_words(self) -> None:
        assert as_markdown("*beta*\nnext") == r"\*beta\* next"

    def test_an_empty_value_is_false_so_a_fallback_can_take_its_place(self) -> None:
        assert not Words("")
        assert not Markdown("")
        assert (Words("") or Markdown("<a@example.org>")) == Markdown("<a@example.org>")

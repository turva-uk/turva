"""Tests for which typed words a safety file can store as typed."""

from __future__ import annotations

import pytest

from safety_file.words import many_lines_problem, one_line_problem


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

"""Typed fields are written into the hazard log to read back as typed.

These check what `log_words()` and `log_paragraphs()` write. That every
reader of the log then shows it as typed, an older safety file's own site
included, is proven in `app/safetyfiles/tests/test_plain_fields.py`, which
has the Markdown readers this storage layer does not import.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from safety_file.render import log_paragraphs, log_words
from safety_file.words import as_paragraphs, as_words

DEMO = Path(__file__).resolve().parents[2] / "demo" / "riverbank-bp-at-home.yaml"


@pytest.mark.parametrize(
    ("typed", "written"),
    [
        # Issue #279.
        ("Check *before* the weekly batch", "Check \\*before\\* the weekly batch"),
        ("See [the report](https://example.org)", "See \\[the report\\](https://example.org)"),
        ("<s>Weekly batch</s>", "&lt;s&gt;Weekly batch&lt;/s&gt;"),
        # What the editor's words escape, as `as_words()` does.
        ("Tom &amp; Jerry", "Tom &amp;amp; Jerry"),
        ("A | B", "A \\| B"),
        ("~~gone~~", "&#126;&#126;gone&#126;&#126;"),
        ("__init__ file", "\\_\\_init\\_\\_ file"),
        ("`code`", "\\`code\\`"),
        # The marks only Zensical's default settings read.
        ("(c) 2026 (TM)", "&#40;c) 2026 &#40;TM)"),
        ("1/2 dose", "1&#47;2 dose"),
        ("c/o the ward", "c&#47;o the ward"),
        ("+/- 5", "&#43;/- 5"),
        (":warning: alert", "&#58;warning: alert"),
        ("$x$ and $y", "&#36;x&#36; and &#36;y"),
        ("==marked==", "&#61;&#61;marked&#61;&#61;"),
        ("++ctrl+alt++", "&#43;+ctrl+alt&#43;+"),
    ],
)
def test_what_a_reader_would_act_on_is_escaped(typed: str, written: str) -> None:
    assert log_words(typed) == written


@pytest.mark.parametrize("typed", ["$5 and a = b", "Time: 10:30", "3 / 4 wards", "a + b"])
def test_one_of_a_paired_mark_is_left_as_typed(typed: str) -> None:
    """Maths, highlighting and keys each need two marks, so one alone is left."""
    assert log_words(typed) == typed


@pytest.mark.parametrize("typed", ["(c) 2026", "$x$", "==marked==", ":warning:"])
def test_the_editors_words_are_unchanged(typed: str) -> None:
    """Only the log writes the older site's marks: the editor's words stay as they were."""
    assert as_words(typed) == typed
    assert as_paragraphs(typed) == typed


@pytest.mark.parametrize(
    ("typed", "written"),
    [
        ("# not a heading", "\\# not a heading"),
        ("> not a quote", "&gt; not a quote"),
        ("- not a list", "\\- not a list"),
        ("1. not a list", "1\\. not a list"),
        ("!!! note", "&#33;!! note"),
        ("??? note", "&#63;?? note"),
        (": not a definition", "&#58; not a definition"),
    ],
)
def test_the_start_of_each_line_is_escaped(typed: str, written: str) -> None:
    assert log_paragraphs(typed) == written


def test_each_line_of_longer_text_is_its_own_paragraph() -> None:
    """As on the hazard's own page, so two numbered lines never become a list."""
    typed = "1. First cause\n2. Second cause\n\n\nA new paragraph  \r\n  indented"

    assert log_paragraphs(typed) == (
        "1\\. First cause\n\n2\\. Second cause\n\nA new paragraph\n\nindented"
    )


def test_a_line_joins_its_line_breaks_with_spaces() -> None:
    """A table cell has no room for a line break, as the log has always written it."""
    assert log_words("  Two\nlines  ") == "Two lines"
    assert log_words("Windows\r\nline ends") == "Windows line ends"


def _demo_fields() -> list[tuple[str, bool]]:
    """Every typed field in the demo safety file, and whether it is longer text."""
    definition = yaml.safe_load(DEMO.read_text(encoding="utf-8"))
    fields: list[tuple[str, bool]] = []

    for hazard in definition["hazards"]:
        fields += [(hazard["title"], False), (hazard["owner"], False)]
        fields += [
            (hazard[key], True)
            for key in ("cause", "effect", "harm", "justification")
            if hazard.get(key)
        ]
    fields += [(mitigation["title"], False) for mitigation in definition["mitigations"]]

    return fields


@pytest.mark.parametrize(("typed", "longer"), _demo_fields())
def test_the_demo_safety_files_fields_are_written_as_before(typed: str, longer: bool) -> None:
    """The demo log is byte for byte what the log wrote before escaping.

    Its fields hold nothing to escape, so its log, and the copies of it in
    the editor's corpus, are unchanged.
    """
    if longer:
        assert log_paragraphs(typed) == typed.strip()
    else:
        assert log_words(typed) == typed.replace("|", "\\|").replace("\n", " ").strip()

"""Plain text fields are written into the hazard log to read back as typed.

These check what `plain_markdown()` writes. That every reader of the log
then shows it as typed is proven in `app/safetyfiles/tests/test_plain_fields.py`,
which has the Markdown readers this storage layer does not import.
"""

from __future__ import annotations

from pathlib import Path

import pytest
import yaml

from safety_file.plain_text import Place, plain_markdown

DEMO = Path(__file__).resolve().parents[2] / "demo" / "riverbank-bp-at-home.yaml"


@pytest.mark.parametrize(
    ("typed", "written"),
    [
        ("Check *before* the weekly batch", "Check \\*before\\* the weekly batch"),
        ("See [the report](https://example.org)", "See \\[the report](https://example.org)"),
        ("<s>Weekly batch</s>", "&lt;s>Weekly batch&lt;/s>"),
        ("Tom &amp; Jerry", "Tom &amp;amp; Jerry"),
        ("A | B", "A \\| B"),
        ("~~gone~~", "&#126;&#126;gone&#126;&#126;"),
        ("(c) 2026", "\\(c) 2026"),
        ("1/2 dose", "1&#47;2 dose"),
        ("a --> b", "a \\--> b"),
        (":warning: alert", "&#58;warning: alert"),
        ("__init__ file", "\\_\\_init\\_\\_ file"),
        ("ends with \\", "ends with \\\\"),
        ("`code`", "\\`code\\`"),
    ],
)
def test_what_a_reader_would_act_on_is_escaped(typed: str, written: str) -> None:
    """The examples in issue #279, and one of each kind of thing escaped."""
    assert plain_markdown(typed, "line") == written


@pytest.mark.parametrize(
    "typed",
    [
        "Plain text, with a full stop. And a spaced hyphen - like this.",
        "first_last@example.org",
        "snake_case_name",
        "5 x 3 readings",
        "A < B and C > D",
        "AT&T and R&D",
        "~5 minutes, at 10:30",
        "Monitor issued 1st March; 2nd reading at 09:00",
        "C:\\temp is a path",
    ],
)
def test_text_with_nothing_to_escape_is_unchanged(typed: str) -> None:
    """A log whose fields need no escaping is written exactly as it was."""
    assert plain_markdown(typed, "line") == typed
    assert plain_markdown(typed, "block") == typed


@pytest.mark.parametrize(
    ("typed", "written"),
    [
        ("# not a heading", "\\# not a heading"),
        ("> not a quote", "\\> not a quote"),
        ("- not a list", "\\- not a list"),
        ("+ not a list", "\\+ not a list"),
        ("1. not a list", "1\\. not a list"),
        ("---", "\\---"),
        ("!!! note", "\\!!! note"),
        ("??? note", "&#63;?? note"),
        (": not a definition", "&#58; not a definition"),
    ],
)
def test_the_start_of_each_line_of_a_block_is_escaped(typed: str, written: str) -> None:
    assert plain_markdown(typed, "block") == written


def test_a_line_start_is_not_escaped_within_a_line() -> None:
    """In a table cell or after a label, nothing can start a heading or a list."""
    assert plain_markdown("# 1 priority", "line") == "# 1 priority"
    assert plain_markdown("1. first", "line") == "1. first"


def test_a_block_keeps_its_line_breaks_and_paragraphs() -> None:
    typed = "1. First cause\n2. Second cause\n\n\nA new paragraph  \n  indented"

    assert plain_markdown(typed, "block") == (
        "1\\. First cause<br>\n2\\. Second cause\n\nA new paragraph<br>\nindented"
    )


def test_a_line_joins_its_line_breaks_with_spaces() -> None:
    """A table cell has no room for a line break, as the log has always written it."""
    assert plain_markdown("  Two\nlines  ", "line") == "Two lines"
    assert plain_markdown("Windows\r\nline ends", "line") == "Windows line ends"


def test_an_underscore_inside_a_word_is_left_alone() -> None:
    """No reader emphasises it there, and owners' addresses often hold one."""
    assert plain_markdown("a_b _c d_ e__f", "line") == "a_b \\_c d\\_ e\\_\\_f"


def test_one_of_a_paired_character_is_left_alone() -> None:
    """Struck, raised and highlighted text each need two marks."""
    assert plain_markdown("~5 and ^6 and =7", "line") == "~5 and ^6 and =7"
    assert plain_markdown("~5 and ~6", "line") == "&#126;5 and &#126;6"


def _demo_fields() -> list[tuple[str, Place]]:
    """Every plain field in the demo safety file, and where the log writes it."""
    definition = yaml.safe_load(DEMO.read_text(encoding="utf-8"))
    fields: list[tuple[str, Place]] = []

    for hazard in definition["hazards"]:
        fields += [(hazard["title"], "line"), (hazard["owner"], "line")]
        fields += [
            (hazard[key], "block")
            for key in ("cause", "effect", "harm", "justification")
            if hazard.get(key)
        ]
    fields += [(mitigation["title"], "line") for mitigation in definition["mitigations"]]

    return fields


@pytest.mark.parametrize(("typed", "place"), _demo_fields())
def test_the_demo_safety_files_fields_are_written_as_before(typed: str, place: Place) -> None:
    """The demo log is byte for byte what the log wrote before escaping existed.

    Before, a block field was written trimmed, and a field within a line was
    trimmed with its line breaks as spaces and `|` escaped. A committed log
    that differs from what Turva now writes is refused as out of date, so a
    change here would stop every such safety file exporting until its next
    save.
    """
    if place == "block":
        before = typed.strip()
    else:
        before = typed.replace("|", "\\|").replace("\n", " ").strip()

    assert plain_markdown(typed, place) == before

"""Every reader of the hazard log shows a plain text field as it was typed.

`log_words()` and `log_paragraphs()` escape the field as the log writes it;
these read the result back with every reading of the PDF download, Turva's
document page and a safety file's own site, and compare it with what was
typed. The
examples are those in issue #279 and one of each construct a reader acts
on. Generated text then tries combinations nobody thought to write down.
"""

from __future__ import annotations

import pytest
from hypothesis import assume, given, settings
from hypothesis import strategies as st

import app.safetyfiles.plain_fields as plain_fields
from app.safetyfiles.plain_fields import READINGS, Context, Shown, differences, expected, read_back

CONTEXTS: tuple[Context, ...] = ("block", "cell", "strong", "item")

EXAMPLES = [
    # Issue #279.
    "Check *before* the weekly batch",
    "1. First cause\n2. Second cause",
    "See [the report](https://example.org)",
    "<s>Weekly batch</s>",
    # Each kind of thing a reader acts on.
    "A | B",
    "# not a heading",
    "    indented four spaces",
    "Tom &amp; Jerry",
    "~~gone~~",
    "==marked==",
    "H~2~O and x^2^",
    "(c) 2026 (tm) (r)",
    "1/2 dose then 3/4",
    "a --> b <-- c <--> d",
    "+/- 5 =/= 6 c/o the ward",
    ":warning: alert",
    "$x$ and $$y$$",
    "__init__ file",
    "back\\slash \\* star \\(x\\) \\[y\\]",
    "ends with \\",
    "!!! note",
    "??? details",
    '=== "Tab"',
    ": definition",
    "---",
    "===",
    "- item",
    "+ item",
    "> quote",
    "*[HTML]: Hyper Text",
    "[^1]: a footnote",
    "Text {: #id .class}",
    "++ctrl+alt++",
    "`code`",
    "```\nfenced\n```",
    "~~~\nfenced\n~~~",
    "Text\n===",
    "Text\n---",
    "<!-- a comment -->",
    "<http://example.org>",
    "&#63; and &copy;",
    "a__b__c and _x_",
    "- [ ] task",
    "Term\n: definition",
    "| a | b |\n| --- | --- |\n| c | d |",
    # Ordinary text, which must come back unchanged as well as read as typed.
    "first_last@example.org",
    "https://example.org/path",
    "1st and 2nd readings",
    "AT&T and R&D, A < B > C",
    "Plain text, with a full stop. And a spaced hyphen - like this.",
    "Line one\nline two\n\n\nA new paragraph",
]


@pytest.mark.parametrize("context", CONTEXTS)
@pytest.mark.parametrize("typed", EXAMPLES)
def test_every_reader_shows_the_field_as_typed(typed: str, context: Context) -> None:
    assert differences(typed, context) == []


@pytest.mark.parametrize("typed", ["Check *before* the weekly batch", "<s>Weekly batch</s>"])
def test_the_proof_catches_a_field_written_without_escaping(
    typed: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Without escaping, the issue's examples read differently: the proof can fail."""
    monkeypatch.setattr(plain_fields, "log_paragraphs", lambda text: text)

    found = differences(typed, "block")

    assert {difference.reader for difference in found} == set(READINGS)
    assert all(difference.shown.formatting for difference in found)


def test_each_line_of_a_block_is_its_own_paragraph_in_every_reader() -> None:
    """As on the hazard's own page, a line typed is a line shown, never a list item."""
    for reading in READINGS.values():
        assert read_back("1. First\n2. Second\n\n\nThird", "block", reading) == Shown(
            "1. First\n\n2. Second\n\nThird"
        )


def test_a_site_link_to_an_address_reads_as_typed() -> None:
    """The site links a bare address to itself, which changes no character."""
    shown = read_back(
        "Owner first_last@example.org", "item", READINGS["an older safety file's own site"]
    )

    assert shown == Shown(expected("Owner first_last@example.org", "item"))


@pytest.mark.parametrize("control", ["\x00", "\x02", "\x03", "\x1b", "\x7f"])
def test_a_control_character_is_reported(control: str) -> None:
    """No reader shows one, so the proof reports it rather than passing it."""
    assert differences(f"Before{control}after", "block") != []


#: Characters some reader acts on, somewhere, so generated text meets them
#: far more often than chance would.
ACTIVE = "\\`*_{}[]()<>#+-.!|~^=$:&/?%@ \t\n0123456789"

#: Any other printable character. Control characters other than a tab or a
#: line break are left out: no reader shows them, so no escaping can, and
#: `test_a_control_character_is_reported` covers them.
PRINTABLE = st.characters(codec="utf-8", exclude_categories=("Cc",))

FIELDS = st.text(
    alphabet=st.sampled_from(ACTIVE) | st.sampled_from("abcrtmos") | PRINTABLE,
    max_size=40,
)


@settings(database=None, max_examples=600, deadline=None)
@given(typed=FIELDS, context=st.sampled_from(CONTEXTS))
def test_generated_text_reads_as_typed_in_every_reader(typed: str, context: Context) -> None:
    # Only a title is written in bold, and a title is never blank.
    assume(context != "strong" or typed.strip())

    assert differences(typed, context) == []

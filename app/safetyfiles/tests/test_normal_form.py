"""When two readings show a person the same thing, on the server.

`shows_the_same()` is a port of the browser's `sameReading()`, and these are
the cases of `frontend/src/components/markdown-editor/structure.normal.test.ts`,
read with Turva's own reader. The browser sends a save's structures in the
normal form, so the server must reach the same answer on every one.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.safetyfiles.documents import structure_of
from app.safetyfiles.normal_form import normalised, shows_the_same, stable


def same(left: str, right: str) -> bool:
    return shows_the_same(structure_of(left), structure_of(right))


def text(value: str) -> dict:
    return {"type": "text", "text": value}


def paragraph_of(*children: dict) -> list[dict]:
    return [{"type": "paragraph", "children": list(children)}]


def strong(value: str) -> dict:
    return {"type": "strong", "children": [text(value)]}


class TestReadingsThatShowTheSameThing:
    def test_it_does_not_mind_which_way_round_strong_text_and_emphasis_nest(self):
        strong_outside = paragraph_of(
            {"type": "strong", "children": [{"type": "emphasis", "children": [text("both")]}]}
        )
        emphasis_outside = paragraph_of(
            {"type": "emphasis", "children": [{"type": "strong", "children": [text("both")]}]}
        )

        assert shows_the_same(strong_outside, emphasis_outside)

    def test_it_does_not_mind_a_headings_identifier_which_follows_from_its_words(self):
        [heading] = structure_of("## Review")

        assert shows_the_same([{**heading, "id": "review_1"}], [heading])

    def test_it_does_not_mind_how_formatting_is_split_into_pieces(self):
        assert shows_the_same(
            paragraph_of(strong("one"), strong("two")), paragraph_of(strong("onetwo"))
        )
        assert not shows_the_same(
            paragraph_of(strong("one"), text("two")), paragraph_of(strong("onetwo"))
        )

    def test_it_does_not_mind_whether_a_line_break_sits_inside_the_formatting(self):
        assert same("**One  \nTwo**", "**One**  \n**Two**")
        assert not same("**One  \nTwo**", "**One** **Two**")

    def test_it_counts_a_space_once_where_two_readings_put_it_on_either_side_of_an_edge(self):
        assert same(
            "See [ the plan](https://example.org/plan).",
            "See [the plan](https://example.org/plan).",
        )

    def test_it_does_not_mind_how_the_source_is_wrapped_over_lines(self):
        assert same("One line\nand the next.", "One line and the next.")


@pytest.mark.parametrize(
    ("left", "right"),
    [
        pytest.param("Take 5 mg daily.", "Take 50 mg daily.", id="a word"),
        pytest.param(
            "See [the plan ](https://e.org/p)today.",
            "See [the plan](https://e.org/p)today.",
            id="a space inside a link",
        ),
        pytest.param("the plan today", "the plantoday", id="a space between words"),
        pytest.param("5 mg", "5 mg", id="a non-breaking space"),
        pytest.param("**Do not** give it.", "Do not give it.", id="what is strong"),
        pytest.param("**Do not** give it.", "**Do not give** it.", id="where strong text ends"),
        pytest.param("*Do not* give it.", "Do not give it.", id="what is emphasised"),
        pytest.param(
            "[plan](https://example.org/a)", "[plan](https://example.org/b)", id="where a link goes"
        ),
        pytest.param(
            '[plan](https://example.org/a "One")',
            '[plan](https://example.org/a "Two")',
            id="a link's title",
        ),
        pytest.param(
            "[the plan](https://e.org/p) today",
            "[the plan today](https://e.org/p)",
            id="what the link covers",
        ),
        pytest.param("Run `rm -rf` now.", "Run rm -rf now.", id="code or text"),
        pytest.param("`a  b`", "`a b`", id="a space inside code"),
        pytest.param("One  \ntwo", "One two", id="a line break"),
        pytest.param("## Scope", "### Scope", id="a heading's level"),
        pytest.param("## Scope", "Scope", id="a heading or a paragraph"),
        pytest.param("One.\n\nTwo.", "Two.\n\nOne.", id="the order of two blocks"),
        pytest.param("One.\n\nTwo.", "One. Two.", id="one paragraph or two"),
        pytest.param("- a\n- b", "- a b", id="a list's items"),
        pytest.param("- a\n- b", "1. a\n2. b", id="bullets or numbers"),
        pytest.param("- a\n    - b", "- a\n- b", id="how deep an item sits"),
        pytest.param("- a\n\n- b", "- a\n- b", id="items spaced apart"),
        pytest.param(
            "| a | b |\n| - | - |\n| 1 | 2 |",
            "| a | b |\n| - | - |\n| 1 | 3 |",
            id="a table's cell",
        ),
        pytest.param("| a |\n| :- |\n| 1 |", "| a |\n| -: |\n| 1 |", id="a table's alignment"),
        pytest.param("| a |\n| - |\n| 1 |\n| 2 |", "| a |\n| - |\n| 1 |", id="a table's rows"),
        pytest.param("> Quoted.", "Quoted.", id="a quote or a paragraph"),
        pytest.param("```\na  b\n```", "```\na b\n```", id="a code block's text"),
        pytest.param("```python\nx\n```", "```text\nx\n```", id="a code block's language"),
        pytest.param("<!-- one -->", "<!-- two -->", id="a comment's body"),
        pytest.param("Text.\n\n<!-- note -->", "Text.", id="a comment being there"),
        pytest.param("One.\n\n---\n\nTwo.", "One.\n\nTwo.", id="a rule"),
    ],
)
def test_it_never_treats_a_visible_difference_as_nothing(left: str, right: str):
    assert not same(left, right)
    assert same(left, left)


def test_it_gives_the_same_normal_form_however_often_it_is_applied():
    reading = structure_of("A **bold [link ](https://e.org)** and `code`.\n\n- one\n- two\n")

    assert normalised(normalised(reading)) == normalised(reading)


def test_it_compares_as_json_so_true_never_equals_one():
    ordered = [{"type": "list", "ordered": True, "items": []}]
    numbered = [{"type": "list", "ordered": 1, "items": []}]

    assert not shows_the_same(ordered, numbered)


def test_a_malformed_reading_never_matches_a_real_one_and_never_raises():
    real = structure_of("Take 5 mg daily.")

    for malformed in (None, "text", [1, None, "x"], [{"type": "paragraph", "children": 7}]):
        assert not shows_the_same(malformed, real)


def test_it_never_treats_where_a_list_starts_as_nothing():
    """The browser's case "where a list starts", with readings built by hand.

    Turva's reader, like Python-Markdown's default, numbers every list from
    one, so it reads "3. a" as it reads "1. a". The site's reader does not,
    and the normal form must still tell the two apart.
    """
    [from_one] = structure_of("1. a\n2. b")
    from_three = {**from_one, "start": 3}

    assert not shows_the_same([from_one], [from_three])
    assert shows_the_same([from_three], [dict(from_three)])


def test_it_writes_a_links_mark_exactly_as_the_browser_does():
    """The browser names a link from `JSON.stringify([href, title ?? null])`.

    A save's structure arrives with that name already in it, so the server
    must write the very same text, quotes, escapes and all, or every edited
    link would be refused.
    """
    reading = structure_of(
        "[plan](https://e.org/a 'Say \"hi\" at the café')\n\n[b](https://e.org/b)"
    )
    [titled] = normalised(reading)[0]["children"]
    [untitled] = normalised(reading)[1]["children"]

    assert titled["marks"] == ['link ["https://e.org/a","Say \\"hi\\" at the café"]']
    assert untitled["marks"] == ['link ["https://e.org/b",null]']


DIALECT = (
    Path(__file__).resolve().parents[3] / "frontend/src/components/markdown-editor/fixtures/dialect"
)


@pytest.mark.parametrize("name", ["commonmark", "gfm"])
def test_it_writes_every_dialect_example_in_the_very_form_the_browser_does(name: str):
    """The port, held to the browser over every example of both specifications.

    `*.normal.json` is the browser's `normalised()` of its own reading and
    of the server's, recorded by `dialect.test.ts`. A save's structure is
    sent in that form, so a difference here would refuse a sound save, or
    pass one that is not.
    """
    browser = json.loads((DIALECT / f"{name}.browser.json").read_text(encoding="utf-8"))
    server = json.loads((DIALECT / f"{name}.server.json").read_text(encoding="utf-8"))
    recorded = json.loads((DIALECT / f"{name}.normal.json").read_text(encoding="utf-8"))
    compared = 0

    for reading, served, record in zip(browser, server, recorded, strict=True):
        for structure, expected in (
            (reading["structure"], record["browser"]),
            (served["structure"], record["server"]),
        ):
            if structure is None:
                continue
            assert stable(normalised(structure)) == stable(expected), record["example"]
            assert stable(normalised(expected)) == stable(expected), record["example"]
            compared += 1

    assert compared > len(recorded)


# Found by mutation testing in Phase 6.


class TestCallouts:
    """Callouts are not in either specification's examples, so they are tested here."""

    def test_a_callout_does_not_mind_how_its_title_formatting_nests(self):
        [callout] = structure_of('!!! note "Read **this**"\n    Body.')
        nested = {
            **callout,
            "title": [
                {"type": "text", "text": "Read "},
                {"type": "strong", "children": [strong("th"), strong("is")]},
            ],
        }

        assert shows_the_same([callout], [nested])

    def test_a_callout_does_not_mind_how_its_body_formatting_nests(self):
        [callout] = structure_of('!!! note "Read"\n    Both here.')
        strong_outside = {
            **callout,
            "children": paragraph_of(
                {"type": "strong", "children": [{"type": "emphasis", "children": [text("Both")]}]},
                text(" here."),
            ),
        }
        emphasis_outside = {
            **callout,
            "children": paragraph_of(
                {"type": "emphasis", "children": [{"type": "strong", "children": [text("Both")]}]},
                text(" here."),
            ),
        }

        assert shows_the_same([strong_outside], [emphasis_outside])
        assert not shows_the_same([strong_outside], [callout])

    @pytest.mark.parametrize(
        "other",
        [
            pytest.param('!!! note "Read that"\n    Body.', id="its title"),
            pytest.param('!!! note "Read this"\n    Other body.', id="its body"),
            pytest.param('!!! warning "Read this"\n    Body.', id="its kind"),
        ],
    )
    def test_a_callout_never_treats_a_visible_difference_as_nothing(self, other: str):
        assert not same('!!! note "Read this"\n    Body.', other)


def test_the_order_keys_were_written_in_never_matters():
    one = [{"type": "code", "language": None, "text": "x"}]
    other = [{"text": "x", "language": None, "type": "code"}]

    assert shows_the_same(one, other)


def test_a_space_beside_a_line_break_counts_as_nothing_however_the_runs_are_built():
    spaced = paragraph_of(text("One "), {"type": "break"}, text(" two"))
    tight = paragraph_of(text("One"), {"type": "break"}, text("two"))

    assert shows_the_same(spaced, tight)
    assert not shows_the_same(spaced, paragraph_of(text("One two")))


def test_a_space_after_inline_code_still_shows():
    with_space = paragraph_of({"type": "inline_code", "text": "x"}, text(" y"))
    without = paragraph_of({"type": "inline_code", "text": "x"}, text("y"))

    assert not shows_the_same(with_space, without)


@pytest.mark.parametrize(
    "malformed",
    [
        pytest.param(
            [{"type": "paragraph", "children": [strong("a"), {"type": "strong", "children": [5]}]}],
            id="a number inside strong text",
        ),
        pytest.param(
            [{"type": "list", "ordered": False, "items": [5, None]}],
            id="list items that are not items",
        ),
        pytest.param(
            [{"type": "table", "align": [], "header": 5, "rows": 5}],
            id="a table that is not a table",
        ),
        pytest.param(
            [{"type": "table", "align": [], "header": [], "rows": [5]}],
            id="a row that is not a row",
        ),
    ],
)
def test_a_malformed_reading_is_compared_never_raises(malformed):
    assert not shows_the_same(malformed, structure_of("Take 5 mg daily."))
    assert shows_the_same(malformed, malformed)


def marked(left: str, right: str) -> bool:
    return shows_the_same(structure_of(left, marks=True), structure_of(right, marks=True))


# Found in the walk through on 21 December 2026: an underline inside bold
# words was refused, because the check described the bold two ways. An
# editor cannot record which of two marks is outermost.
@pytest.mark.parametrize(
    ("left", "right"),
    [
        ("**^^Checked^^** twice.", "^^**Checked**^^ twice."),
        ("*~~Withdrawn~~* now.", "~~*Withdrawn*~~ now."),
        ("[^^the plan^^](https://example.org/plan).", "^^[the plan](https://example.org/plan)^^."),
        ("^^~~Checked~~^^ twice.", "~~^^Checked^^~~ twice."),
    ],
)
def test_formatting_around_an_underline_or_strikethrough_reads_as_inside_it(left: str, right: str):
    assert marked(left, right)


@pytest.mark.parametrize(
    ("left", "right"),
    [
        ("**^^Checked^^** twice.", "^^Checked^^ twice."),
        ("**^^Checked^^** twice.", "**Checked** twice."),
        ("**^^Checked^^** twice.", "**~~Checked~~** twice."),
        ("Not *~~withdrawn~~ yet*.", "Not ~~withdrawn~~ *yet*."),
        ("^^~~Checked~~^^ twice.", "^^Checked^^ twice."),
        ("~~Checked~~ twice.", "^^Checked^^ twice."),
    ],
)
def test_underline_and_strikethrough_still_count(left: str, right: str):
    assert not marked(left, right)


def test_an_html_underline_with_an_attribute_stays_an_element():
    # Only the plain elements the editor makes become formatting.
    reading = normalised(
        [
            {
                "type": "paragraph",
                "children": [
                    {
                        "type": "element",
                        "tag": "ins",
                        "attrs": {"class": "x"},
                        "children": [text("a")],
                    }
                ],
            }
        ]
    )

    assert reading[0]["children"][0]["type"] == "element"


def test_the_normal_form_of_carried_formatting_is_itself():
    once = normalised(structure_of("*a ~~**b**~~ c* and [^^d^^](https://example.org)", marks=True))

    assert normalised(once) == once


def test_the_editors_reading_of_underline_inside_bold_is_the_stored_texts():
    # As the browser describes what the editor shows: the underline holds
    # bold words. The stored text reads as a bold underline.
    shown = paragraph_of(
        {**text("Walk-through "), "marks": ["strong"]},
        {
            "type": "element",
            "tag": "ins",
            "attrs": {},
            "children": [{**text("check"), "marks": ["strong"]}],
            "marks": [],
        },
        {**text(" fictional"), "marks": ["strong"]},
        {**text(", deployed."), "marks": []},
    )

    assert shows_the_same(
        shown, structure_of("**Walk-through ^^check^^ fictional**, deployed.", marks=True)
    )

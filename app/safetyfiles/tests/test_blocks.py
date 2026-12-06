"""Tests for the document splitter in `app/safetyfiles/blocks.py`.

The splitter decides where each block of a safety document starts and ends,
and puts a document back together after a save. These tests hold it to the
byte policy at the top of that module: every byte in exactly one range, a
kept block copied byte for byte, and a change that touches only its own block.
"""

from __future__ import annotations

from dataclasses import replace

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.safetyfiles.blocks import (
    BYTE_ORDER_MARK,
    Block,
    BlockKind,
    Entry,
    Kept,
    Split,
    Written,
    new_invisible_characters,
    place,
    splice,
    split_blocks,
    tiles,
)
from safety_file.errors import DocumentIntegrityError

PLAN = """# Clinical risk management plan

This plan sets out how clinical risk is managed.
It runs over two lines.

| Role | Name |
| ---- | ---- |
| Clinical Safety Officer | Dr A. Example |

<!-- Replace the names above before sign-off. -->

- First point
- Second point

Closing paragraph.
"""

LOOSE_LIST = """- First item

- Second item

    A second paragraph inside the second item.

- Third item
"""

QUOTE = """> A first paragraph of the quote.

> A second paragraph of the quote.
"""

FENCE = """```python
first = 1

second = 2


third = 3
```
"""

ADMONITION = """!!! warning "Check the dose"
    The first paragraph of the body.

    The second paragraph of the body.

    - A list inside it
"""

DETAILS = """??? note "More"
    Hidden until opened.

    Still hidden.
"""

TABS = """=== "First"
    One.

=== "Second"
    Two.
"""

HTML = """<div class="note">

A paragraph inside the element.

<div>Nested</div>

</div>
"""

LONG_COMMENT = """<!--
A template note.

It has a blank line in it.
-->
"""

#: Each of these is one block, however many blank lines it holds.
ONE_BLOCK = {
    "a list with blank lines between its items": (LOOSE_LIST, BlockKind.LIST),
    "a quote of two paragraphs": (QUOTE, BlockKind.QUOTE),
    "a fence holding blank lines": (FENCE, BlockKind.CODE),
    "an admonition with an indented body": (ADMONITION, BlockKind.ADMONITION),
    "a details block": (DETAILS, BlockKind.DETAILS),
    "a set of content tabs": (TABS, BlockKind.TABS),
    "an HTML block with blank lines inside": (HTML, BlockKind.HTML),
    "a comment with a blank line inside": (LONG_COMMENT, BlockKind.COMMENT),
}

SAMPLES = {
    "plan": PLAN,
    "front matter": "---\ntitle: Overview\n---\n\n# Overview\n\nText.\n",
    "setext heading": "Overview\n========\n\nText under it.\n",
    "link definitions": "See [the plan][plan].\n\n[plan]: https://example.org/plan\n[other]: <https://example.org>\n",
    "footnote": "A claim.[^1]\n\n[^1]: The source.\n",
    "rule": "Above.\n\n---\n\nBelow.\n",
    "tabs in the text": "Before.\n\n\tindented with a tab\n\nAfter.\n",
    "trailing spaces": "A line with a break  \nand its second line.\n\nNext.   \n",
    "decomposed accents": "Cafe\u0301 and caf\u00e9 are spelt two ways.\n\nNext.\n",
    "non-breaking space": "Take 5\u00a0mg daily.\n\nNext.\n",
    "zero-width space": "A hidden\u200b space.\n\nNext.\n",
    "leading blank lines": "\n\n# Late start\n\nText.\n",
    "trailing blank lines": "# Title\n\nText.\n\n\n",
    "only blank lines": "\n\n  \n",
    "empty": "",
    **{name: source for name, (source, _kind) in ONE_BLOCK.items()},
}


def byte_variants(source: str) -> dict[str, bytes]:
    """The same document, stored the ways a real file can be."""
    lines = source.split("\n")
    half = len(lines) // 2
    mixed = "\r\n".join(lines[:half]) + ("\r\n" if half else "") + "\n".join(lines[half:])

    return {
        "line feeds": source.encode(),
        "Windows line endings": source.replace("\n", "\r\n").encode(),
        "mixed line endings": mixed.encode(),
        "old Mac line endings": source.replace("\n", "\r").encode(),
        "a byte-order mark": BYTE_ORDER_MARK + source.encode(),
        "no final newline": source.rstrip("\n").encode(),
    }


EVERY_FILE = [
    pytest.param(data, id=f"{name}, {variant}")
    for name, source in SAMPLES.items()
    for variant, data in byte_variants(source).items()
]


def block_texts(data: bytes) -> list[str]:
    split = split_blocks(data)

    return [data[block.start : block.end].decode() for block in split.blocks]


def keep_all(split: Split) -> list[Entry]:
    return [Kept(block.id) for block in split.blocks]


@pytest.mark.parametrize("data", EVERY_FILE)
def test_every_byte_of_a_file_is_in_exactly_one_range(data: bytes) -> None:
    tiles(data, split_blocks(data))


@pytest.mark.parametrize("data", EVERY_FILE)
def test_keeping_every_block_gives_back_the_same_bytes(data: bytes) -> None:
    split = split_blocks(data)

    assert splice(data, split, keep_all(split)) == data


@pytest.mark.parametrize("data", EVERY_FILE)
def test_no_block_starts_or_ends_with_a_blank_line(data: bytes) -> None:
    for text in block_texts(data):
        lines = text.splitlines()

        assert lines[0].strip()
        assert lines[-1].strip()


def test_a_document_splits_into_its_top_level_pieces() -> None:
    data = PLAN.encode()

    assert block_texts(data) == [
        "# Clinical risk management plan",
        "This plan sets out how clinical risk is managed.\nIt runs over two lines.",
        "| Role | Name |\n| ---- | ---- |\n| Clinical Safety Officer | Dr A. Example |",
        "<!-- Replace the names above before sign-off. -->",
        "- First point\n- Second point",
        "Closing paragraph.",
    ]
    assert [block.kind for block in split_blocks(data).blocks] == [
        BlockKind.HEADING,
        BlockKind.PARAGRAPH,
        BlockKind.TABLE,
        BlockKind.COMMENT,
        BlockKind.LIST,
        BlockKind.PARAGRAPH,
    ]


@pytest.mark.parametrize(
    ("source", "kind"), [pytest.param(*case, id=name) for name, case in ONE_BLOCK.items()]
)
def test_a_container_is_one_block_however_many_blank_lines_it_holds(
    source: str, kind: BlockKind
) -> None:
    blocks = split_blocks(source.encode()).blocks

    assert len(blocks) == 1
    assert blocks[0].kind is kind


@pytest.mark.parametrize(
    ("source", "kinds"),
    [
        pytest.param(
            "Overview\n========\n\nText.\n",
            [BlockKind.HEADING, BlockKind.PARAGRAPH],
            id="a heading underlined with equals signs",
        ),
        pytest.param(
            "Above.\n\n---\n\nBelow.\n",
            [BlockKind.PARAGRAPH, BlockKind.RULE, BlockKind.PARAGRAPH],
            id="a rule",
        ),
        pytest.param(
            "[plan]: https://example.org\n\n[^1]: A note.\n\n*[CSO]: Clinical Safety Officer\n",
            [BlockKind.DEFINITION, BlockKind.DEFINITION, BlockKind.DEFINITION],
            id="link, footnote and abbreviation definitions",
        ),
        pytest.param(
            "<div>one</div>\n\n<br>\nText.\n",
            [BlockKind.HTML, BlockKind.HTML],
            id="HTML that closes on its own line, and an element with no closing tag",
        ),
        pytest.param(
            "1. One\n2. Two\n\nAfter.\n",
            [BlockKind.LIST, BlockKind.PARAGRAPH],
            id="a numbered list, then text that is not indented",
        ),
        pytest.param(
            "<!-- one --> and <!-- two -->\n",
            [BlockKind.HTML],
            id="two comments on a line are not one comment",
        ),
    ],
)
def test_a_block_is_named_from_how_it_starts(source: str, kinds: list[BlockKind]) -> None:
    assert [block.kind for block in split_blocks(source.encode()).blocks] == kinds


def test_text_indented_after_a_blank_line_stays_with_the_block_before_it() -> None:
    # Python-Markdown reads four spaces as carrying on the item above, so a
    # cut there would change what both halves mean.
    data = b"- Item\n\n    Still the item.\n\nNot the item.\n"

    assert block_texts(data) == ["- Item\n\n    Still the item.", "Not the item."]


def test_a_new_list_marker_after_a_blank_line_stays_in_the_same_list() -> None:
    # Python-Markdown joins a list to the list beside it, even where the
    # markers differ, so both are one block.
    data = b"- One\n\n* Two\n\n1. Three\n"

    assert len(split_blocks(data).blocks) == 1


def test_a_fence_that_never_closes_takes_the_rest_of_the_file() -> None:
    data = b"Before.\n\n```\ncode\n\nmore\n"

    assert block_texts(data) == ["Before.", "```\ncode\n\nmore"]


def test_an_html_tag_split_across_lines_still_holds_its_block_open() -> None:
    data = b'<div\n  class="note">\n\nInside.\n\n</div>\n\nAfter.\n'

    assert block_texts(data) == ['<div\n  class="note">\n\nInside.\n\n</div>', "After."]


def test_an_html_element_closed_in_its_own_tag_opens_no_region() -> None:
    data = b'<div class="spacer" />\n\nAfter.\n'

    assert len(split_blocks(data).blocks) == 2


def test_html_that_opens_part_way_through_a_block_still_holds_it_open() -> None:
    # Python-Markdown reads the element as raw HTML up to its closing tag,
    # blank lines included, wherever in the block it opens.
    data = b"Text above.\n<div>\n\nInside.\n\n</div>\n\nAfter.\n"

    assert block_texts(data) == ["Text above.\n<div>\n\nInside.\n\n</div>", "After."]


def test_a_closing_tag_inside_a_comment_does_not_close_the_element() -> None:
    data = b"<div>\n<!-- </div> -->\n\nStill inside.\n\n</div>\n\nAfter.\n"

    assert len(split_blocks(data).blocks) == 2


def test_a_list_that_starts_under_a_heading_keeps_its_later_items() -> None:
    # The list starts on the block's second line, so the block's first line
    # alone does not say that a list item after a blank line belongs to it.
    data = b"# Heading\n- One\n\n- Two\n\nAfter.\n"

    assert block_texts(data) == ["# Heading\n- One\n\n- Two", "After."]


def test_a_quote_that_starts_under_other_text_keeps_its_later_paragraphs() -> None:
    data = b"# Heading\n> One\n\n> Two\n"

    assert len(split_blocks(data).blocks) == 1


def test_a_web_address_in_angle_brackets_is_text_not_html() -> None:
    data = b"<https://example.org/plan> is the plan.\n\n<someone@example.org>\n"

    assert [block.kind for block in split_blocks(data).blocks] == [
        BlockKind.PARAGRAPH,
        BlockKind.PARAGRAPH,
    ]


def test_front_matter_is_only_what_the_site_reads_as_page_settings() -> None:
    # Two rules with text between them are not page settings, so the text
    # stays where a person can see and edit it.
    data = b"---\n\nText between two rules.\n\n---\n\nMore.\n"

    assert block_texts(data) == ["---", "Text between two rules.", "---", "More."]


def test_front_matter_that_is_not_valid_settings_is_not_hidden() -> None:
    data = b"---\ntitle: [unclosed\n---\n\nText.\n"

    assert data[: split_blocks(data).preamble_end] == b""


def test_inline_code_with_three_backticks_does_not_open_a_fence() -> None:
    data = b"```not a fence``` on one line.\n\nNext.\n"

    assert len(split_blocks(data).blocks) == 2


def test_a_byte_order_mark_stays_in_the_preamble() -> None:
    data = BYTE_ORDER_MARK + b"# Title\n\nText.\n"
    split = split_blocks(data)

    assert split.preamble_end == len(BYTE_ORDER_MARK)
    assert block_texts(data) == ["# Title", "Text."]


def test_front_matter_stays_in_the_preamble() -> None:
    data = b"---\ntitle: Overview\n---\n\n# Overview\n"
    split = split_blocks(data)

    assert data[: split.preamble_end] == b"---\ntitle: Overview\n---\n\n"
    assert block_texts(data) == ["# Overview"]


def test_a_rule_at_the_top_with_no_closing_line_is_not_front_matter() -> None:
    data = b"---\n\nText.\n"

    assert block_texts(data) == ["---", "Text."]


def test_a_file_that_is_not_utf_8_is_refused() -> None:
    with pytest.raises(DocumentIntegrityError, match="not valid UTF-8"):
        split_blocks(b"Caf\xe9 in Latin-1.\n")


@pytest.mark.parametrize("position", [0, 2, 5])
def test_changing_one_block_changes_only_that_block(position: int) -> None:
    data = PLAN.encode()
    split = split_blocks(data)
    block = split.blocks[position]
    entries = keep_all(split)
    entries[position] = Written("Rewritten text.")

    result = splice(data, split, entries)

    assert result == data[: block.start] + b"Rewritten text." + data[block.end :]


def test_a_block_added_at_the_start_is_followed_by_one_blank_line() -> None:
    data = b"# Title\n\nText.\n"
    split = split_blocks(data)

    result = splice(data, split, [Written("New first."), *keep_all(split)])

    assert result == b"New first.\n\n# Title\n\nText.\n"


def test_a_block_added_in_the_middle_is_followed_by_one_blank_line() -> None:
    data = b"# Title\n\n\n\nText.\n"
    split = split_blocks(data)

    result = splice(data, split, [Kept(0), Written("New middle."), Kept(1)])

    # The three blank lines after the title are its own separator, copied.
    assert result == b"# Title\n\n\n\nNew middle.\n\nText.\n"


def test_a_block_added_at_the_end_goes_before_the_tail() -> None:
    data = b"# Title\n\nText.\n\n\n"
    split = split_blocks(data)

    result = splice(data, split, [*keep_all(split), Written("New last.")])

    assert result == b"# Title\n\nText.\n\nNew last.\n\n\n"


def test_a_file_with_no_final_newline_still_has_none_after_a_block_is_added() -> None:
    data = b"# Title\n\nText."
    split = split_blocks(data)

    result = splice(data, split, [*keep_all(split), Written("New last.")])

    assert result == b"# Title\n\nText.\n\nNew last."


def test_a_deleted_block_takes_its_separator_with_it() -> None:
    data = b"One.\n\n\nTwo.\n\nThree.\n"
    split = split_blocks(data)

    assert splice(data, split, [Kept(1), Kept(2)]) == b"Two.\n\nThree.\n"
    assert splice(data, split, [Kept(0), Kept(2)]) == b"One.\n\n\nThree.\n"


def test_deleting_the_last_block_also_removes_the_separator_before_it() -> None:
    data = b"One.\n\n\nTwo.\n\nThree.\n"
    split = split_blocks(data)

    assert splice(data, split, [Kept(0), Kept(1)]) == b"One.\n\n\nTwo.\n"


def test_deleting_every_block_leaves_the_preamble_and_the_tail() -> None:
    data = b"---\ntitle: T\n---\n\nOne.\n\nTwo.\n"
    split = split_blocks(data)

    assert splice(data, split, []) == b"---\ntitle: T\n---\n\n\n"


def test_two_blocks_written_where_one_stood_take_its_separator_once() -> None:
    data = b"One.\n\n\nTwo.\n"
    split = split_blocks(data)

    result = splice(data, split, [Written("First."), Written("Second."), Kept(1)])

    assert result == b"First.\n\n\nSecond.\n\nTwo.\n"


def test_a_written_block_uses_the_documents_own_line_ending() -> None:
    data = b"One.\r\n\r\nTwo.\r\n"
    split = split_blocks(data)

    result = splice(data, split, [Kept(0), Written("Line one\nline two"), Written("Three.")])

    assert result == b"One.\r\n\r\nLine one\r\nline two\r\n\r\nThree.\r\n"


def test_a_written_block_loses_only_the_line_breaks_round_it() -> None:
    data = b"One.\n"
    split = split_blocks(data)

    result = splice(data, split, [Written("\n\n  Indented, with a break  \nafter it.\n\n")])

    assert result == b"  Indented, with a break  \nafter it.\n"


def test_a_block_written_into_an_empty_document_ends_with_a_line_ending() -> None:
    assert splice(b"", split_blocks(b""), [Written("First words.")]) == b"First words.\n"


@pytest.mark.parametrize(
    "entries",
    [
        pytest.param([Kept(0), Kept(0)], id="a repeated id"),
        pytest.param([Kept(1), Kept(0)], id="ids out of order"),
        pytest.param([Kept(7)], id="an unknown id"),
        pytest.param([Kept(-1)], id="a negative id"),
        pytest.param([Kept(0), Written("  \n ")], id="a written block with no text"),
    ],
)
def test_a_save_that_cannot_be_trusted_is_refused(entries: list[Entry]) -> None:
    data = b"One.\n\nTwo.\n"

    with pytest.raises(DocumentIntegrityError):
        splice(data, split_blocks(data), entries)


def test_a_written_block_loses_blank_lines_round_it_even_ones_holding_spaces() -> None:
    data = b"One.\n\nTwo.\n"
    split = split_blocks(data)

    result = splice(data, split, [Kept(0), Written("  \n\t\nNew text.\n   \n")])

    assert result == b"One.\n\nNew text.\n"


def test_a_written_block_that_cannot_be_stored_as_utf_8_is_refused() -> None:
    data = b"One.\n"

    with pytest.raises(DocumentIntegrityError, match="cannot be stored"):
        splice(data, split_blocks(data), [Written("Half a character: \ud83d")])


def test_a_first_block_written_after_a_lone_byte_order_mark_starts_on_the_first_line() -> None:
    data = BYTE_ORDER_MARK

    assert splice(data, split_blocks(data), [Written("First.")]) == BYTE_ORDER_MARK + b"First.\n"


def test_a_save_never_runs_on_a_split_that_has_not_been_proven() -> None:
    # A split that claims the file has no blocks would otherwise let a save
    # drop every word in it.
    data = b"One.\n\nTwo.\n"
    nothing = Split(preamble_end=0, blocks=(), tail_start=0)

    with pytest.raises(DocumentIntegrityError):
        splice(data, nothing, [])


def test_a_split_that_cuts_a_line_in_two_is_refused() -> None:
    data = b"One two.\n\nThree.\n"
    split = split_blocks(data)
    first, second = split.blocks
    cut = Split(
        preamble_end=0,
        blocks=(
            replace(first, end=3, separator_end=4),
            Block(id=1, kind=first.kind, start=4, end=first.end, separator_end=second.start),
            replace(second, id=2),
        ),
        tail_start=split.tail_start,
    )

    with pytest.raises(DocumentIntegrityError, match="end of a line"):
        tiles(data, cut)


def test_placing_a_save_says_where_each_entry_landed() -> None:
    data = b"One.\n\n\nTwo.\n\nThree.\n"
    split = split_blocks(data)

    spliced = place(data, split, [Written("New."), Kept(0), Written("Changed."), Kept(2)])

    assert spliced.data == b"New.\n\nOne.\n\n\nChanged.\n\nThree.\n"
    assert spliced.kept == {0: 6, 2: 23}
    assert [spliced.data[start:end] for start, end in spliced.written] == [b"New.", b"Changed."]
    assert all(
        spliced.data[offset:].startswith(
            data[split.blocks[kept_id].start : split.blocks[kept_id].end]
        )
        for kept_id, offset in spliced.kept.items()
    )


def test_placing_a_save_gives_the_same_bytes_as_splicing_it() -> None:
    data = PLAN.encode()
    split = split_blocks(data)
    entries = [Kept(0), Written("Rewritten."), Kept(3), Kept(5)]

    assert place(data, split, entries).data == splice(data, split, entries)


def forced(split: Split, position: int, **changes: int) -> Split:
    """The same split with one block's range changed, as a faulty splitter might."""
    blocks = list(split.blocks)
    blocks[position] = replace(blocks[position], **changes)

    return replace(split, blocks=tuple(blocks))


def test_a_split_with_a_gap_is_refused() -> None:
    data = b"One.\n\nTwo.\n\nThree.\n"
    split = split_blocks(data)
    gap = forced(split, 1, start=split.blocks[1].start + 1)

    with pytest.raises(DocumentIntegrityError, match="gap or overlap"):
        tiles(data, gap)


def test_a_split_with_an_overlap_is_refused() -> None:
    data = b"One.\n\nTwo.\n\nThree.\n"
    split = split_blocks(data)
    overlap = forced(split, 1, start=split.blocks[1].start - 3)

    with pytest.raises(DocumentIntegrityError, match="gap or overlap"):
        tiles(data, overlap)


def test_a_separator_that_holds_text_is_refused() -> None:
    data = b"One.\n\nTwo.\n\nThree.\n"
    split = split_blocks(data)
    short = forced(split, 0, end=split.blocks[0].end - 2)

    with pytest.raises(DocumentIntegrityError, match="separator between blocks holds text"):
        tiles(data, short)


def test_a_split_that_stops_short_of_the_file_is_refused() -> None:
    data = b"One.\n\nTwo.\n"
    split = split_blocks(data)

    with pytest.raises(DocumentIntegrityError):
        tiles(data + b"\nThree.\n", split)


def test_a_split_that_runs_past_the_file_is_refused() -> None:
    data = b"One.\n\nTwo.\n"
    split = split_blocks(data)

    with pytest.raises(DocumentIntegrityError):
        tiles(data[:-4], split)


def test_blocks_numbered_out_of_order_are_refused() -> None:
    data = b"One.\n\nTwo.\n"
    split = split_blocks(data)
    renumbered = forced(split, 1, id=5)

    with pytest.raises(DocumentIntegrityError, match="out of order"):
        tiles(data, renumbered)


def test_an_invisible_character_a_block_gains_is_named() -> None:
    assert new_invisible_characters("Take 5 mg.", "Take 5\u200b mg.") == [
        "zero-width space (U+200B)"
    ]
    assert new_invisible_characters("", "abc\u202edef") == ["right-to-left override (U+202E)"]


def test_an_invisible_character_a_block_already_held_is_left_alone() -> None:
    assert new_invisible_characters("A\u200bB", "A\u200bB changed") == []
    assert new_invisible_characters("A\u200bB", "AB") == []


def test_a_second_copy_of_an_invisible_character_counts_as_gained() -> None:
    assert new_invisible_characters("A\u200bB", "A\u200bB\u200b") == ["zero-width space (U+200B)"]


def test_spaces_and_joiners_people_need_are_not_counted() -> None:
    # A non-breaking space keeps a dose and its unit together, and some
    # scripts and emoji need the zero-width joiner and non-joiner.
    assert new_invisible_characters("", "5\u00a0mg \u200d \u200c") == []


#: Lines chosen to open, close and confuse every kind of block.
TRICKY_LINES = st.sampled_from(
    [
        "",
        "  ",
        "\t",
        "Text.",
        "- item",
        "* item",
        "1. item",
        "    indented",
        "\tindented",
        "  two spaces",
        "> quote",
        "```",
        "````",
        "~~~",
        "```python",
        "| a | b |",
        "| - | - |",
        "# Heading",
        "===",
        "---",
        "...",
        "<!-- note -->",
        "<!--",
        "-->",
        "<div>",
        "</div>",
        "<br>",
        "<span>half",
        "!!! note",
        "??? note",
        '=== "Tab"',
        "[a]: https://example.org",
        "[^1]: note",
        "caf\u00e9 cafe\u0301",
        "5\u00a0mg\u200b",
        "line break  ",
    ]
)
ANY_LINE = TRICKY_LINES | st.text(
    alphabet=st.characters(exclude_categories=("Cs",), exclude_characters="\r\n"), max_size=12
)
LINE_ENDINGS = st.sampled_from(["\n", "\r\n", "\r"])


@st.composite
def stored_files(draw: st.DrawFn) -> bytes:
    """A file as it might be stored: any lines, any line endings, any ending."""
    lines = draw(st.lists(st.tuples(ANY_LINE, LINE_ENDINGS), max_size=25))
    text = "".join(line + ending for line, ending in lines)
    if draw(st.booleans()):
        text = text.rstrip("\r\n")
    mark = BYTE_ORDER_MARK if draw(st.booleans()) else b""

    return mark + text.encode()


@settings(database=None, max_examples=400, deadline=None)
@given(stored_files())
def test_any_file_tiles_and_comes_back_the_same_when_every_block_is_kept(data: bytes) -> None:
    split = split_blocks(data)

    tiles(data, split)
    assert splice(data, split, keep_all(split)) == data


@settings(database=None, max_examples=400, deadline=None)
@given(stored_files(), st.data())
def test_any_single_change_touches_only_its_own_block(data: bytes, choice: st.DataObject) -> None:
    split = split_blocks(data)
    if not split.blocks:
        return

    block: Block = choice.draw(st.sampled_from(split.blocks))
    entries = keep_all(split)
    entries[block.id] = Written("Rewritten.")

    result = splice(data, split, entries)

    assert result == data[: block.start] + b"Rewritten." + data[block.end :]

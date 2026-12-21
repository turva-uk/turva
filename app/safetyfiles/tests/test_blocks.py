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

from app.safetyfiles import blocks as blocks_module
from app.safetyfiles.blocks import (
    BYTE_ORDER_MARK,
    Block,
    BlockKind,
    Entry,
    Kept,
    Split,
    Written,
    align_blocks,
    block_hashes,
    new_invisible_characters,
    open_blocks,
    place,
    same_reading,
    shown_source,
    splice,
    split_blocks,
    tiles,
)
from app.safetyfiles.documents import MARKED_SITE, STRICT_SITE
from safety_file.errors import DocumentIntegrityError, DocumentTooLargeError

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


def test_each_written_block_takes_the_place_and_separator_of_the_block_it_replaces() -> None:
    """Every separator differs, so a block placed one slot out shows in the bytes.

    `replaced` names the stored block each written block took the place of,
    which the save's invisible character check compares against.
    """
    data = b"One.\n\n\nTwo.\n\n\n\nThree.\n\nFour.\n"
    split = split_blocks(data)

    spliced = place(data, split, [Kept(0), Written("Zwei."), Kept(2), Written("Vier.")])

    assert spliced.data == b"One.\n\n\nZwei.\n\n\n\nThree.\n\nVier.\n"
    assert spliced.replaced == (1, 3)


def test_a_written_block_between_two_kept_ones_with_none_removed_is_new() -> None:
    data = b"One.\n\n\nTwo.\n\n\n\nThree.\n"
    split = split_blocks(data)

    spliced = place(data, split, [Kept(0), Kept(1), Written("New."), Kept(2)])

    assert spliced.data == b"One.\n\n\nTwo.\n\n\n\nNew.\n\nThree.\n"
    assert spliced.replaced == (None,)


def test_written_blocks_after_several_kept_ones_replace_in_order() -> None:
    data = b"A.\n\nB.\n\n\nC.\n\n\n\nD.\n\n\n\n\nE.\n"
    split = split_blocks(data)

    spliced = place(
        data, split, [Kept(0), Kept(1), Written("c."), Written("d."), Kept(4), Written("f.")]
    )

    assert spliced.data == b"A.\n\nB.\n\n\nc.\n\n\n\nd.\n\n\n\n\nE.\n\nf.\n"
    assert spliced.replaced == (2, 3, None)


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


# Found by mutation testing in Phase 6: each test below catches a change to
# the code that every test before it let through.


def test_a_written_block_keeps_its_lines_whatever_line_endings_it_arrives_with() -> None:
    data = b"One.\n\nTwo.\n"
    split = split_blocks(data)

    for text in ("First line\r\nsecond line", "First line\rsecond line"):
        result = splice(data, split, [Written(text), Kept(1)])
        assert result == b"First line\nsecond line\n\nTwo.\n", repr(text)


def test_a_line_ending_in_the_letter_x_keeps_its_last_letter() -> None:
    data = b"Box X\n\nTwo X\n"

    assert block_texts(data) == ["Box X", "Two X"]


def test_a_block_written_after_front_matter_with_no_final_line_ending_starts_a_line() -> None:
    data = b"---\ntitle: T\n---"
    split = split_blocks(data)

    assert splice(data, split, [Written("New.")]) == b"---\ntitle: T\n---\nNew.\n"


def test_front_matter_may_close_with_three_dots() -> None:
    data = b"---\ntitle: T\n...\nText.\n"
    split = split_blocks(data)

    assert data[: split.preamble_end] == b"---\ntitle: T\n...\n"
    assert block_texts(data) == ["Text."]


def test_an_indented_rule_at_the_top_is_not_front_matter() -> None:
    data = b" ---\ntitle: T\n---\n\nText.\n"

    assert split_blocks(data).preamble_end == 0


def test_an_indented_closing_rule_does_not_close_front_matter() -> None:
    data = b"---\ntitle: T\n ---\n\nText.\n"

    assert split_blocks(data).preamble_end == 0


def test_a_line_break_element_does_not_hold_the_next_blank_line_open() -> None:
    data = b"<br>\n\nText.\n"

    assert block_texts(data) == ["<br>", "Text."]


def test_a_second_comment_is_a_comment_too() -> None:
    data = b"<!-- one -->\n\n<!-- two -->\n"

    assert [block.kind for block in split_blocks(data).blocks] == [
        BlockKind.COMMENT,
        BlockKind.COMMENT,
    ]


def test_a_split_with_an_empty_block_is_refused() -> None:
    """Every other range here adds up, so only the empty block can be refused."""
    data = b"\nOne.\n"
    split = Split(
        preamble_end=0,
        blocks=(
            Block(id=0, kind=BlockKind.PARAGRAPH, start=0, end=0, separator_end=1),
            Block(id=1, kind=BlockKind.PARAGRAPH, start=1, end=5, separator_end=5),
        ),
        tail_start=5,
    )

    with pytest.raises(DocumentIntegrityError, match="empty"):
        tiles(data, split)


@pytest.mark.parametrize("character", [b"\x0c", b"\x0b"])
@pytest.mark.parametrize("where", ["separator", "tail"])
def test_a_form_feed_or_vertical_tab_between_blocks_or_after_them_is_refused(
    character: bytes, where: str
) -> None:
    """Neither is white space to the splitter, so neither may sit between blocks."""
    # Both cases are the same length, so only the one character differs.
    between = b"\n" + character + b"\n" if where == "separator" else b"\n\n\n"
    after = b"\n" + character if where == "tail" else b"\n"
    data = b"One." + between + b"Two." + after
    split = Split(
        preamble_end=0,
        blocks=(
            Block(id=0, kind=BlockKind.PARAGRAPH, start=0, end=4, separator_end=7),
            Block(id=1, kind=BlockKind.PARAGRAPH, start=7, end=11, separator_end=11),
        ),
        tail_start=11,
    )

    with pytest.raises(DocumentIntegrityError, match="holds text"):
        tiles(data, split)


def test_a_kept_id_one_past_the_end_is_refused_by_place_and_same_reading() -> None:
    data = b"One.\n\nTwo.\n"
    split = split_blocks(data)

    with pytest.raises(DocumentIntegrityError, match="does not exist"):
        place(data, split, [Kept(2)])
    with pytest.raises(DocumentIntegrityError, match="does not exist"):
        same_reading(data, data, {2: 0})


def test_a_heading_that_reads_differently_alone_is_locked() -> None:
    """Its link resolves only inside the document, which an editor never sees."""
    data = b"## See [the plan][plan]\n\n[plan]: https://example.org/plan\n"

    heading, _definition = open_blocks(data)

    assert not heading.editable


def test_a_document_exactly_at_each_limit_opens(monkeypatch: pytest.MonkeyPatch) -> None:
    data = b"One.\n\nTwo.\n"
    monkeypatch.setattr(blocks_module, "MAX_SOURCE_BYTES", len(data))
    monkeypatch.setattr(blocks_module, "MAX_BLOCKS", 2)

    assert len(open_blocks(data)) == 2

    monkeypatch.setattr(blocks_module, "MAX_BLOCKS", 1)
    with pytest.raises(DocumentTooLargeError, match="too many parts"):
        open_blocks(data)

    monkeypatch.setattr(blocks_module, "MAX_BLOCKS", 2)
    monkeypatch.setattr(blocks_module, "MAX_SOURCE_BYTES", len(data) - 1)
    with pytest.raises(DocumentTooLargeError, match="too large"):
        open_blocks(data)


# --------------------------------------------------- matching two versions


def test_block_hashes_are_those_open_blocks_gives() -> None:
    data = PLAN.encode("utf-8")

    assert block_hashes(data) == [block.sha256 for block in open_blocks(data)]


def test_block_hashes_refuse_a_document_too_large(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(blocks_module, "MAX_SOURCE_BYTES", 10)

    with pytest.raises(DocumentIntegrityError, match="too large"):
        block_hashes(PLAN.encode("utf-8"))


def test_a_part_added_at_the_top_moves_every_number_but_matches_by_content() -> None:
    assert align_blocks(["a", "b", "c"], ["new", "a", "b", "c"]) == [(0, 1), (1, 2), (2, 3)]


def test_a_changed_part_is_unmatched_and_its_neighbours_match() -> None:
    assert align_blocks(["a", "b", "c"], ["a", "B", "c"]) == [(0, 0), (2, 2)]


def test_a_deleted_part_is_unmatched() -> None:
    assert align_blocks(["a", "b", "c"], ["a", "c"]) == [(0, 0), (2, 1)]


def test_repeated_parts_match_in_order() -> None:
    assert align_blocks(["x", "a", "x"], ["x", "x"]) == [(0, 0), (2, 1)]


def test_a_tie_skips_an_earlier_part_before_a_later_one() -> None:
    # "a" and "b" swapped: one stays matched. The rule in align_blocks()
    # skips a block of the earlier version first, so "b" is the match, and
    # conflict.ts must choose the same.
    assert align_blocks(["a", "b"], ["b", "a"]) == [(1, 0)]


def test_two_versions_too_different_to_compare_are_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(blocks_module, "MAX_ALIGNMENT", 3)

    with pytest.raises(DocumentIntegrityError, match="Too much"):
        align_blocks(["a", "b"], ["c", "d"])


hashes = st.lists(st.sampled_from(["a", "b", "c", "d"]), max_size=12)


@settings(max_examples=300)
@given(hashes)
def test_a_version_matches_itself_entirely(version: list[str]) -> None:
    assert align_blocks(version, version) == [(i, i) for i in range(len(version))]


@settings(max_examples=300)
@given(hashes, hashes)
def test_every_pair_is_equal_in_order_and_as_long_as_possible(
    before: list[str], after: list[str]
) -> None:
    pairs = align_blocks(before, after)

    assert all(before[i] == after[j] for i, j in pairs)
    assert all(a < c and b < d for (a, b), (c, d) in zip(pairs, pairs[1:], strict=False))
    assert len(pairs) == _longest_common_run(before, after)


def _longest_common_run(before: list[str], after: list[str]) -> int:
    """The length of a longest common run, worked out the plain way."""
    previous = [0] * (len(after) + 1)
    for item in before:
        current = [0]
        for j, other in enumerate(after):
            current.append(previous[j] + 1 if item == other else max(previous[j + 1], current[j]))
        previous = current

    return previous[-1]


# Turva draws only what a person can edit, and shows a locked part only as
# its raw text: `shown_source()` is what a page and the PDF read.


def test_a_locked_part_is_read_as_its_raw_text_and_the_rest_as_it_is():
    source = (
        "A paragraph with **bold** words.\n\n"
        '!!! note "Check the dose"\n    Before every fictional clinic.\n\n'
        '<div class="sign-off">Signed</div>\n\n'
        "| Role | Name |\n| --- | --- |\n| Officer | Dr A. Example |\n"
    )

    shown = shown_source(source, MARKED_SITE)

    assert shown == (
        "A paragraph with **bold** words.\n\n"
        '```\n!!! note "Check the dose"\n    Before every fictional clinic.\n```\n\n'
        '```\n<div class="sign-off">Signed</div>\n```\n\n'
        "| Role | Name |\n| --- | --- |\n| Officer | Dr A. Example |\n"
    )


def test_a_locked_code_sample_is_fenced_longer_than_any_run_of_backticks_in_it():
    source = "Before.\n\n```python\nprint('````')\n```\n\nAfter.\n"

    shown = shown_source(source, STRICT_SITE)

    assert "`````\n```python\nprint('````')\n```\n`````" in shown
    assert shown.startswith("Before.\n\n") and shown.endswith("\n\nAfter.\n")


def test_a_document_whose_site_turva_cannot_read_is_shown_whole_as_raw_text():
    source = "# Overview\n\nA paragraph.\n"

    assert shown_source(source, None) == "```\n# Overview\n\nA paragraph.\n```\n"


def test_a_document_with_nothing_locked_is_read_exactly_as_stored():
    source = "# Overview\n\nA paragraph with a [link](index.md).\n\n- One\n- Two\n"

    assert shown_source(source, MARKED_SITE) == source

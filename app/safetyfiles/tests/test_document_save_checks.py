"""The checks a document save must pass, without a repository or a request.

`checked_save()` is where the guarantee is kept, so each check here is
shown to fire on its own, and to let a sound save through.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.safetyfiles import document_saves
from app.safetyfiles.blocks import open_blocks
from app.safetyfiles.document_saves import KeptPart, SaveRefused, WrittenPart, checked_save
from app.safetyfiles.documents import PLAIN_MARKED_SITE, _UnrepresentedFormatting, structure_of
from app.safetyfiles.normal_form import normalised


def kept(block) -> KeptPart:
    return KeptPart(block.id, block.sha256, normalised(block.structure) if block.editable else None)


def written(text: str, shown: str | None = None) -> WrittenPart:
    return WrittenPart(text, normalised(structure_of(shown or text)))


def refused(base: bytes, parts, *, says: str) -> SaveRefused:
    with pytest.raises(SaveRefused) as caught:
        checked_save(base, parts, source_path="index.md")

    assert says in str(caught.value)

    return caught.value


def test_every_part_kept_gives_back_the_stored_bytes_exactly():
    base = "﻿# Title\r\n\r\nText  \r\n\r\n<!-- note -->".encode()

    assert checked_save(base, [kept(b) for b in open_blocks(base)], source_path="index.md") == base


def test_a_changed_part_keeps_every_other_byte():
    base = b"# Title\r\n\r\nOld.\r\n\r\nKept  \r\n"
    title, _old, last = open_blocks(base)

    result = checked_save(base, [kept(title), written("New."), kept(last)], source_path="index.md")

    assert result == b"# Title\r\n\r\nNew.\r\n\r\nKept  \r\n"


def test_two_changed_lists_that_would_join_are_refused():
    base = b"One.\n\nTwo.\n"

    error = refused(base, [written("- a"), written("- b")], says="run into the part next to it")

    assert error.entries == (0,)


def test_a_part_written_as_markdown_may_become_several_blocks():
    base = b"One.\n"

    result = checked_save(
        base, [WrittenPart("First.\n\nSecond.", markdown=True)], source_path="index.md"
    )

    assert result == b"First.\n\nSecond.\n"


def test_a_formatted_part_that_becomes_two_blocks_is_refused():
    base = b"One.\n"

    error = refused(base, [written("First.\n\nSecond.", shown="First.")], says="as you see it")

    assert error.entries == (0,)


def test_a_bare_address_the_site_makes_a_link_is_refused():
    """Turva shows the address as text, the file's own site as a link.

    The structure sent is Turva's own reading, so only the comparison with
    the site's reading can refuse it.
    """
    base = b"One.\n"

    refused(base, [written("Write to https://example.org today.")], says="as you see it")


def test_deleting_every_part_leaves_only_the_final_line_ending():
    base = b"One.\n\nTwo.\n"

    assert checked_save(base, [], source_path="index.md") == b"\n"


def test_a_document_turva_cannot_split_is_refused_before_anything_else():
    base = b"\xff\xfe not text"

    refused(base, [], says="cannot divide the stored document")


def test_a_written_part_must_say_what_it_shows_unless_it_is_markdown():
    base = b"One.\n"

    assert refused(base, [WrittenPart("Two.")], says="must say what it shows").entries == (0,)
    error = refused(
        base,
        [WrittenPart("Two.", normalised(structure_of("Two.")), markdown=True)],
        says="must say what it shows",
    )
    assert error.entries == (0,)


def test_a_lone_surrogate_is_refused():
    error = refused(b"One.\n", [WrittenPart("Bad \ud800.", markdown=True)], says="cannot be stored")

    assert error.entries == (0,)


def test_a_document_turva_could_not_display_is_refused(monkeypatch):
    """The last check, a backstop: the whole result must pass Turva's own display."""

    def cannot(*args, **kwargs):
        raise _UnrepresentedFormatting

    monkeypatch.setattr(document_saves, "render_document", cannot)

    refused(b"One.\n", [written("Two.")], says="could not display")


def test_a_kept_part_that_no_longer_starts_where_it_did_is_refused():
    """A changed quote above a kept quote joins it, and the kept part is named."""
    base = b"One.\n\n> Two.\n"
    _one, quote = open_blocks(base)

    error = refused(base, [written("> One."), kept(quote)], says="would join the part next to it")

    assert error.entries == (1,)


def test_a_link_inside_a_callout_title_is_checked_too():
    base = b"One.\n"

    refused(
        base,
        [WrittenPart('!!! note "[Go](javascript:alert(1))"\n    Body.', markdown=True)],
        says="does not follow",
    )


@pytest.mark.parametrize(
    "href",
    [
        "https://example.org/a",
        "http://example.org",
        "mailto:cso@example.org",
        "#scope",
        "hazards/index.md",
    ],
)
def test_the_links_turva_follows_are_saved(href: str):
    base = b"One.\n"
    text = f"[Link]({href})"

    assert checked_save(base, [written(text)], source_path="index.md") == f"{text}\n".encode()


@pytest.mark.parametrize(
    "href",
    [
        "javascript:alert(1)",
        "data:text/html,x",
        "ftp://example.org",
        "https:no-host",
        "page.md?v=2",
        "//example.org",
    ],
)
def test_the_links_turva_does_not_follow_are_refused(href: str):
    refused(b"One.\n", [WrittenPart(f"[Link]({href})", markdown=True)], says="does not follow")


class TestKeptParts:
    """The checks on parts left alone, each shown to fire on its own."""

    BASE = b"One.\n\nTwo.\n\nThree.\n"

    def blocks(self):
        return open_blocks(self.BASE)

    def test_a_wrong_hash_is_refused_and_the_part_named(self):
        one, two, three = self.blocks()
        wrong = KeptPart(two.id, one.sha256, normalised(two.structure))

        error = refused(self.BASE, [kept(one), wrong, kept(three)], says="not the part stored")

        assert error.entries == (1,)

    def test_a_structure_that_shows_something_else_is_refused(self):
        one, two, three = self.blocks()
        edited = KeptPart(two.id, two.sha256, normalised(structure_of("Changed.")))

        error = refused(self.BASE, [kept(one), edited, kept(three)], says="does not show")

        assert error.entries == (1,)

    def test_a_locked_part_may_be_kept_with_no_structure(self):
        one, two, three = self.blocks()
        parts = [kept(one), KeptPart(two.id, two.sha256), kept(three)]

        assert checked_save(self.BASE, parts, source_path="index.md") == self.BASE

    @pytest.mark.parametrize(
        ("ids", "position", "says"),
        [
            pytest.param([0, 3], 1, "does not exist", id="past the end"),
            pytest.param([-1], 0, "does not exist", id="below zero"),
            pytest.param([0, 0], 1, "twice or out of order", id="repeated"),
            pytest.param([1, 0], 1, "twice or out of order", id="out of order"),
        ],
    )
    def test_ids_must_exist_ascend_and_not_repeat(self, ids, position, says):
        blocks = self.blocks()
        parts = [KeptPart(i, blocks[i].sha256 if 0 <= i < 3 else "0" * 64) for i in ids]

        error = refused(self.BASE, parts, says=says)

        assert error.entries == (position,)

    def test_the_first_and_last_ids_are_accepted(self):
        one, _two, three = self.blocks()

        result = checked_save(self.BASE, [kept(one), kept(three)], source_path="index.md")

        assert result == b"One.\n\nThree.\n"


class TestChangedText:
    @pytest.mark.parametrize(
        ("text", "says"),
        [
            pytest.param("", "has no text", id="empty"),
            pytest.param(" \t\n", "has no text", id="white space"),
            pytest.param("A \x00 B", "cannot be stored", id="a NUL"),
        ],
    )
    def test_text_that_cannot_be_stored_is_refused_and_named(self, text, says):
        error = refused(
            b"One.\n\nTwo.\n",
            [kept(open_blocks(b"One.\n\nTwo.\n")[0]), WrittenPart(text, markdown=True)],
            says=says,
        )

        assert error.entries == (1,)

    def test_an_invisible_character_gained_is_refused_and_named(self):
        base = b"One.\n\nTake 5 mg.\n"
        one, _dose = open_blocks(base)

        error = refused(
            base,
            [kept(one), written("Take 5​ mg.", shown="Take 5 mg.")],
            says="zero-width space (U+200B)",
        )

        assert error.entries == (1,)

    def test_an_invisible_character_counts_against_the_part_it_replaced(self):
        """One held by the part replaced is kept; one held only elsewhere is not."""
        base = b"Joined\xe2\x80\x8bword.\n\nPlain.\n"
        joined, plain = open_blocks(base)

        kept_in_place = checked_save(
            base, [written("Joined​words."), kept(plain)], source_path="index.md"
        )
        assert kept_in_place == "Joined​words.\n\nPlain.\n".encode()

        refused(base, [kept(joined), written("Pl​ain.")], says="nobody can see")

    def test_a_new_part_may_hold_no_invisible_character(self):
        base = b"One.\n"
        (one,) = open_blocks(base)

        refused(base, [kept(one), written("New​.")], says="nobody can see")

    def test_a_document_larger_than_turva_reads_is_refused(self):
        base = b"One.\n"
        big = "Words. " * 80_000

        refused(base, [WrittenPart(big, markdown=True)], says="larger than Turva")

    def test_a_document_exactly_at_the_limit_is_saved(self, monkeypatch):
        monkeypatch.setattr(document_saves, "MAX_SOURCE_BYTES", len(b"Two.\n"))

        assert checked_save(b"One.\n", [written("Two.")], source_path="index.md") == b"Two.\n"

    def test_a_part_that_turva_and_the_site_cannot_divide_is_refused(self, monkeypatch):
        base = b"One.\n"
        calls: list[bytes] = []
        real = document_saves.open_blocks

        def fails_on_the_result(data: bytes, **reading):
            calls.append(data)
            if len(calls) > 1:
                raise document_saves.DocumentIntegrityError("Cannot divide.")
            return real(data, **reading)

        monkeypatch.setattr(document_saves, "open_blocks", fails_on_the_result)

        error = refused(base, [written("Two.")], says="could not divide")

        assert error.entries == (0,)


def test_every_part_that_would_join_names_only_itself():
    base = b"Intro.\n\nOne.\n\nTwo.\n"
    intro, _one, _two = open_blocks(base)

    error = refused(base, [kept(intro), written("- a"), written("- b")], says="run into")

    assert error.entries == (1,)


def test_a_kept_part_retargeted_by_a_change_is_named():
    base = b"See [the plan][plan].\n\nOther.\n\n[plan]: https://example.org/plan\n"
    link, other, definition = open_blocks(base)

    error = refused(
        base,
        [
            kept(link),
            kept(other),
            kept(definition),
            WrittenPart("[plan]: https://example.org/elsewhere", markdown=True),
        ],
        says="alter how a part you did not edit reads",
    )

    assert error.entries == (0,)


def test_a_changed_part_written_as_markdown_skips_only_the_structure_comparison():
    base = b"One.\n"

    result = checked_save(
        base, [WrittenPart("Two  \nlines.", markdown=True)], source_path="index.md"
    )

    assert result == b"Two  \nlines.\n"


# Found by mutation testing in Phase 6.


@pytest.mark.parametrize(
    ("text", "named"),
    [
        pytest.param("![Chart](https://example.org/chart.png)", "an image", id="an image"),
        pytest.param("<div>Text.</div>", "HTML", id="HTML in both readings"),
        pytest.param(
            "[Plan](https://example.org/plan){: onclick=alert(1) }",
            "HTML",
            id="HTML only the site makes",
        ),
    ],
)
def test_what_turva_does_not_show_is_refused_and_named(text: str, named: str):
    base = b"One.\n"
    (one,) = open_blocks(base)

    error = refused(base, [kept(one), WrittenPart(text, markdown=True)], says=named)

    assert error.entries == (1,)


FOOTNOTED = b"A claim.[^1]\n\n[^1]: The source.\n\nOld.\n"


@pytest.mark.parametrize(
    "change",
    [
        pytest.param(lambda claim, note, old: [kept(claim), kept(old)], id="deleting the source"),
        pytest.param(
            lambda claim, note, old: [
                kept(claim),
                kept(note),
                WrittenPart("[^1]: Another.", markdown=True),
            ],
            id="a second definition of the footnote",
        ),
        pytest.param(
            lambda claim, note, old: [
                kept(claim),
                kept(note),
                WrittenPart("*[claim]: A word.", markdown=True),
            ],
            id="an abbreviation the site would mark the claim with",
        ),
        pytest.param(
            lambda claim, note, old: [kept(claim), kept(note), written("New.")],
            id="an ordinary change",
        ),
    ],
)
def test_a_document_the_site_reads_whole_cannot_be_changed(change):
    """The site moves a footnote to the end of the page, so its reading cannot be divided.

    Turva then cannot prove that a part left alone reads on the site as it
    did: deleting the source would turn the claim's footnote into plain
    text, with every byte of the claim kept. So any change is refused.
    """
    opened = open_blocks(FOOTNOTED)
    assert all(block.site_structure is None for block in opened)

    refused(FOOTNOTED, change(*opened), says="arranged as a whole")


def test_a_document_the_site_reads_whole_can_still_be_saved_unchanged():
    assert (
        checked_save(
            FOOTNOTED, [kept(block) for block in open_blocks(FOOTNOTED)], source_path="index.md"
        )
        == FOOTNOTED
    )


@pytest.mark.parametrize("href", ["", "https://[not-a-host"])
def test_an_empty_or_malformed_link_address_is_refused(href: str):
    refused(b"One.\n", [WrittenPart(f"[Link](<{href}>)", markdown=True)], says="does not follow")


def test_underline_inside_bold_saves_as_the_editor_shows_it():
    # Found in the walk through on 21 December 2026. The browser describes
    # what the editor shows as an underline holding bold words; the stored
    # text reads as a bold underline. Both show the same, so the save goes.
    base = b"**Walk-through check fictional**, deployed.\n"
    text = "**Walk-through ^^check^^ fictional**, deployed."
    shown = [
        {
            "type": "paragraph",
            "children": [
                {"type": "text", "text": "Walk-through ", "marks": ["strong"]},
                {
                    "type": "element",
                    "tag": "ins",
                    "attrs": {},
                    "children": [{"type": "text", "text": "check", "marks": ["strong"]}],
                    "marks": [],
                },
                {"type": "text", "text": " fictional", "marks": ["strong"]},
                {"type": "text", "text": ", deployed.", "marks": []},
            ],
        }
    ]

    saved = checked_save(
        base, [WrittenPart(text, normalised(shown))], source_path="index.md", site=PLAIN_MARKED_SITE
    )

    assert saved == f"{text}\n".encode()


# Mixes of formatting made in the editor, as a person makes them, and what
# the person saw. `formatting.test.ts` records them and keeps the record
# current.
FORMATTING_RECORD = (
    Path(__file__).resolve().parents[3]
    / "frontend/src/components/markdown-editor/fixtures/formatting.json"
)


def _formatting_records() -> list[dict[str, object]]:
    records: list[dict[str, object]] = json.loads(FORMATTING_RECORD.read_text(encoding="utf-8"))

    return records


@pytest.mark.parametrize("record", _formatting_records(), ids=lambda record: str(record["text"]))
def test_every_mix_of_formatting_the_editor_makes_saves_as_shown(
    record: dict[str, object],
) -> None:
    text = str(record["text"])
    shown = record["shown"]
    assert isinstance(shown, list)

    saved = checked_save(
        b"One.\n", [WrittenPart(text, shown)], source_path="index.md", site=PLAIN_MARKED_SITE
    )

    assert saved == f"{text}\n".encode()

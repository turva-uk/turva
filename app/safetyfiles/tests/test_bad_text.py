"""The server's side of the plan's "Bad text to try".

`frontend/src/components/markdown-editor/badText.test.ts` puts every string
from that section of the safety document editing plan into the editor, as a
person would, and records what each saving string is stored as in
`fixtures/bad-text.json`. The browser's test fails when the record and the
plan differ, so every string in the plan is here too.

These tests check that the server reads each stored text as the browser
did, that a new safety file's website reads it the same, and that the part
opens for editing again rather than locked.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal, TypedDict

import pytest

from app.safetyfiles.blocks import open_blocks
from app.safetyfiles.documents import STRICT_SITE, site_structure_of, structure_of

RECORD = (
    Path(__file__).resolve().parents[3]
    / "frontend"
    / "src"
    / "components"
    / "markdown-editor"
    / "fixtures"
    / "bad-text.json"
)


class Recorded(TypedDict):
    """One string from the plan, as the browser's test saved it."""

    title: str
    typed: str
    context: str
    outcome: Literal["saves", "refused"]
    stored: str | None
    words: str | None
    reason: str | None


def _records() -> list[Recorded]:
    records: list[Recorded] = json.loads(RECORD.read_text(encoding="utf-8"))

    return records


RECORDS = _records()
SAVED = [record for record in RECORDS if record["outcome"] == "saves"]


# The kinds of node whose text a person reads: words, and code as typed.
_HOLDS_WORDS = frozenset({"text", "code", "inline_code"})


def _words(reading: object) -> str:
    """The words of a reading, in order, as the browser's test counts them."""
    if isinstance(reading, list):
        return "".join(_words(each) for each in reading)
    if not isinstance(reading, dict):
        return ""
    if reading.get("type") in _HOLDS_WORDS and isinstance(reading.get("text"), str):
        return reading["text"]

    return "".join(_words(value) for value in reading.values())


def _name(record: Recorded) -> str:
    return f"{record['title']} {record['typed']!r}"


def test_the_record_holds_every_string_and_an_outcome_for_each() -> None:
    assert RECORDS, "fixtures/bad-text.json holds no strings"
    for record in RECORDS:
        assert record["outcome"] in ("saves", "refused")
        assert (record["stored"] is None) == (record["outcome"] == "refused")


@pytest.mark.parametrize("record", SAVED, ids=_name)
def test_turva_reads_the_stored_text_as_the_browser_did(record: Recorded) -> None:
    stored = record["stored"]
    assert stored is not None

    assert _words(structure_of(stored)) == record["words"]


@pytest.mark.parametrize("record", SAVED, ids=_name)
def test_a_new_safety_files_website_reads_it_as_turva_does(record: Recorded) -> None:
    stored = record["stored"]
    assert stored is not None

    assert site_structure_of(stored, STRICT_SITE) == structure_of(stored)


@pytest.mark.parametrize("record", SAVED, ids=_name)
def test_it_opens_for_editing_again(record: Recorded) -> None:
    stored = record["stored"]
    assert stored is not None

    opened = open_blocks(f"{stored}\n".encode(), site=STRICT_SITE)

    assert opened
    assert [block.id for block in opened if not block.editable] == []

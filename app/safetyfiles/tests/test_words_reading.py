"""Tests that what a person typed reads back as typed, in every reader.

`safety_file/words.py` writes the details typed when a safety file is created
as Markdown words. A `*` must stay a star, `<div>` must stay text, and a `#`
at the start must not make a heading, in Turva's own reader, which the PDF
shares, and in the reading a new safety file's own site has.

The site's older, default settings are left out on purpose. They read
`$x$` as maths and more besides, and no reader escapes those marks, so the
editor cannot write them as words there either. A new safety file's
`mkdocs.yml` names a strict reading that shows underline and strikethrough
and draws no callout, which the first test here checks.
"""

from __future__ import annotations

import json
from pathlib import Path

import markdown
import pytest
from bs4 import BeautifulSoup
from hypothesis import given, settings
from hypothesis import strategies as st

from app.safetyfiles.documents import (
    MARKDOWN_EXTENSIONS,
    PLAIN_MARKED_SITE,
    READER_EXTENSION_CONFIGS,
    site_reading_of,
)
from safety_file.words import as_paragraphs, as_words

REPO_ROOT = Path(__file__).resolve().parents[3]
CORPUS = REPO_ROOT / "frontend" / "src" / "components" / "markdown-editor" / "fixtures"
SITE_SETTINGS = REPO_ROOT / "safety-file-templates" / "dcb0160-deployment" / "mkdocs.yml"

#: Turva's reader, which the PDF shares, then a new safety file's own site.
READERS = {
    "turva": (list(MARKDOWN_EXTENSIONS), READER_EXTENSION_CONFIGS),
    "site": (list(PLAIN_MARKED_SITE.extensions), PLAIN_MARKED_SITE.configs),
}

#: Any character a person could type on one line. Control characters and
#: line breaks are refused at the form, and a surrogate is not text.
ONE_LINE = st.text(
    alphabet=st.characters(blacklist_categories=("Cc", "Cs", "Zl", "Zp")),
    min_size=1,
    max_size=40,
).filter(lambda text: text.strip())


def _html(source: str, reader: str) -> BeautifulSoup:
    extensions, configs = READERS[reader]

    return BeautifulSoup(
        markdown.markdown(source, extensions=extensions, extension_configs=configs),
        "html.parser",
    )


def _read_as(source: str, reader: str, element: str) -> list[str]:
    """The text of each *element* a reader makes of *source*, and nothing else."""
    html = _html(source, reader)
    found = html.find_all(element)
    other = [
        tag.name
        for tag in html.find_all(True)
        if tag.name not in {element, "table", "thead", "tbody", "tr", "th"}
    ]

    assert other == [], f"{reader} read {source!r} with {other}"

    return [tag.get_text() for tag in found]


def test_a_new_safety_file_site_reads_with_underline_and_strikethrough() -> None:
    assert site_reading_of(SITE_SETTINGS.read_text(encoding="utf-8")) == PLAIN_MARKED_SITE


@pytest.mark.parametrize("reader", list(READERS))
@settings(database=None, max_examples=300, deadline=None)
@given(typed=ONE_LINE)
def test_one_line_reads_as_typed_in_a_paragraph(reader: str, typed: str) -> None:
    assert _read_as(as_words(typed), reader, "p") == [typed.strip()]


@pytest.mark.parametrize("reader", list(READERS))
@pytest.mark.parametrize("typed", ["a ^^b^^ c", "x ~~y~~ z", "^^", "2^3"])
def test_underline_and_strikethrough_marks_read_as_typed(reader: str, typed: str) -> None:
    # A new safety file's site reads ^^words^^ as underlined and ~~words~~
    # as struck through, so a typed caret or tilde must never pair.
    assert _read_as(as_words(typed), reader, "p") == [typed]


@pytest.mark.parametrize("reader", list(READERS))
@settings(database=None, max_examples=300, deadline=None)
@given(typed=ONE_LINE)
def test_one_line_reads_as_typed_in_a_heading(reader: str, typed: str) -> None:
    assert _read_as(f"# {as_words(typed)}\n", reader, "h1") == [typed.strip()]


@pytest.mark.parametrize("reader", list(READERS))
@settings(database=None, max_examples=300, deadline=None)
@given(typed=ONE_LINE)
def test_one_line_reads_as_typed_in_bold_mid_sentence(reader: str, typed: str) -> None:
    # As the templates name the system: "the deployment of **{{ name }}** by".
    html = _html(f"The deployment of **{as_words(typed)}** by Riverbank.", reader)

    assert [tag.name for tag in html.find_all(True)] == ["p", "strong"]
    assert html.find("strong").get_text() == typed.strip()
    assert html.get_text() == f"The deployment of {typed.strip()} by Riverbank."


@pytest.mark.parametrize("reader", list(READERS))
@settings(database=None, max_examples=300, deadline=None)
@given(typed=ONE_LINE)
def test_one_line_reads_as_typed_in_a_table_cell(reader: str, typed: str) -> None:
    source = f"| | |\n| --- | --- |\n| Organisation | {as_words(typed)} |\n"

    assert _read_as(source, reader, "td") == ["Organisation", typed.strip()]


@pytest.mark.parametrize("reader", list(READERS))
@settings(database=None, max_examples=300, deadline=None)
@given(lines=st.lists(ONE_LINE, min_size=1, max_size=4))
def test_each_line_of_intended_use_is_its_own_paragraph(reader: str, lines: list[str]) -> None:
    typed = "\r\n".join(lines)

    assert _read_as(as_paragraphs(typed), reader, "p") == [line.strip() for line in lines]


@settings(database=None, max_examples=300, deadline=None)
@given(typed=ONE_LINE)
def test_every_backslash_written_is_before_a_character_every_reader_escapes(typed: str) -> None:
    escaped = set(json.loads((CORPUS / "escaped-characters.json").read_text(encoding="utf-8")))
    written = as_words(typed)

    position = 0
    while position < len(written):
        if written[position] == "\\":
            assert written[position + 1] in escaped, written
            position += 2
        else:
            position += 1

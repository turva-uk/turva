"""Proof that a plain text field reads back as typed, in every reader.

`safety_file.plain_text.plain_markdown()` escapes a hazard's or a
mitigation's plain fields as it writes them into the generated hazard log.
This module reads the result back with each of the three readers that read
the log, and says whether what a person would see is what was typed:

- **the PDF download**, and a new safety file's own site, which read with
  `STRICT_EXTENSIONS` (`STRICT_SITE`);
- **Turva's document page**, which reads with `MARKDOWN_EXTENSIONS`
  (`READER`);
- **an older safety file's own site**, which reads with Zensical's defaults
  (`DEFAULT_SITE`).

"Reads as typed" means the same characters with no formatting: no
emphasis, link text, code, struck or highlighted text, heading, list or
symbol in place of what was typed, and no control character that no
reader would show. HTML shows a run of spaces as one space
and drops the spaces at either end of a line, so those are not compared. A
line break inside a block field is kept. Two decorations the site adds
change neither the characters nor their meaning, so they are allowed: a web
or email address made into a link to itself, and an ordinal's letters, the
"st" of "1st", raised as a superscript.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

import markdown
from bs4 import BeautifulSoup, NavigableString, Tag

from app.safetyfiles.documents import (
    DEFAULT_SITE,
    MARKDOWN_EXTENSIONS,
    READER_EXTENSION_CONFIGS,
    STRICT_SITE,
    SiteReading,
)
from safety_file.plain_text import Place, plain_markdown

#: Turva's document page reads the log this way.
READER = SiteReading(tuple(MARKDOWN_EXTENSIONS), READER_EXTENSION_CONFIGS)

#: Every reader of the log, by the name a failure reports.
READINGS: dict[str, SiteReading] = {
    "the PDF download": STRICT_SITE,
    "Turva's document page": READER,
    "the safety file's own site": DEFAULT_SITE,
}

#: Where a field sits in the log. A title is in a table cell and in bold;
#: an owner in a table cell and on a list item; a mitigation's title on a
#: list item, after its identifier.
Context = Literal["block", "cell", "strong", "item"]

#: How each context is written, as the log writes it.
PLACES: dict[Context, Place] = {
    "block": "block",
    "cell": "line",
    "strong": "line",
    "item": "line",
}

#: The superscript letters of an ordinal, as the site's symbols raise them.
ORDINAL = re.compile(r"(?:st|nd|rd|th)", re.IGNORECASE)

#: Control characters other than a tab or a line break. No reader shows
#: them: some pass through to HTML, which no browser or PDF draws, and
#: Python-Markdown uses others itself and drops them. So no escaping can
#: show one as typed.
UNSHOWABLE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")

#: A web address the site makes into a link, without its scheme.
SCHEMES = ("", "http://", "https://", "mailto:", "ftp://")


@dataclass(frozen=True)
class Shown:
    """What one reader shows for a field.

    Attributes:
        text: The characters shown, spaced as HTML shows them, with a line
            break as a newline and paragraphs a blank line apart.
        formatting: The first formatting the reader added, such as `em` or
            `h1`, or None when it added none. Kept apart from `text`, so
            formatting can never pass for characters someone typed.
    """

    text: str
    formatting: str | None = None


@dataclass(frozen=True)
class Difference:
    """How one reader shows a field differently from what was typed.

    Attributes:
        reader: Which reader, as `READINGS` names it.
        shown: What it shows.
    """

    reader: str
    shown: Shown


class _Formatted(Exception):
    """A reader added formatting where there should be none."""

    def __init__(self, name: str) -> None:
        super().__init__(name)
        self.name = name


def differences(text: str, context: Context) -> list[Difference]:
    """Every reader that would not show *text*, written in *context*, as typed.

    Args:
        text: The field as recorded.
        context: Where in the log it is written.

    Returns:
        One entry for each reader that shows it differently. Empty when
        every reader shows it as typed.
    """
    wanted = Shown(expected(text, context))
    found: list[Difference] = []

    if UNSHOWABLE.search(text):
        return [Difference(reader, Shown(text, "control character")) for reader in READINGS]

    for reader, reading in READINGS.items():
        shown = read_back(text, context, reading)
        if shown != wanted:
            found.append(Difference(reader, shown))

    return found


def expected(text: str, context: Context) -> str:
    """What a reader should show for *text*: its words, spaced as HTML shows them."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")

    if context != "block":
        return _spaced(text)

    paragraphs: list[list[str]] = [[]]
    for line in text.split("\n"):
        line = _spaced(line)
        if line:
            paragraphs[-1].append(line)
        elif paragraphs[-1]:
            paragraphs.append([])

    return "\n\n".join("\n".join(lines) for lines in paragraphs if lines)


def read_back(text: str, context: Context, reading: SiteReading) -> Shown:
    """What *reading* shows for *text*, written into the log in *context*."""
    written = plain_markdown(text, PLACES[context])
    soup = _rendered(_document(written, context), reading)

    try:
        if context == "block":
            return Shown(_block(soup))

        shown = _inline(_holder(soup, context))
    except _Formatted as formatted:
        return Shown(soup.get_text(), formatted.name)

    if context == "item":
        shown = shown.removeprefix("Item:")

    return Shown(_spaced(shown))


def _document(written: str, context: Context) -> str:
    """A small document holding the field as the log holds it."""
    if context == "cell":
        return f"| Field |\n| --- |\n| {written} |\n"
    if context == "strong":
        return f"**{written}**\n"
    if context == "item":
        return f"- Item: {written}\n"

    return f"{written}\n"


def _rendered(source: str, reading: SiteReading) -> BeautifulSoup:
    html = markdown.markdown(
        source,
        extensions=list(reading.extensions),
        extension_configs=reading.configs,
        output_format="html",
    )

    return BeautifulSoup(html, "html.parser")


def _holder(soup: BeautifulSoup, context: Context) -> Tag:
    """The element that holds the field, which must be alone where the log puts it."""
    blocks = _elements(soup)
    _no_stray_text(soup)
    if len(blocks) != 1:
        raise _Formatted(blocks[1].name if len(blocks) > 1 else "nothing")

    block = blocks[0]
    if context == "cell":
        cells = block.select("tbody td") if block.name == "table" else []
        if len(cells) != 1:
            raise _Formatted(block.name)

        return cells[0]

    if context == "strong":
        inner = _elements(block) if block.name == "p" else []
        _no_stray_text(block)
        if len(inner) != 1 or inner[0].name != "strong":
            raise _Formatted(block.name)

        return inner[0]

    items = block.find_all("li", recursive=False) if block.name == "ul" else []
    if len(items) != 1:
        raise _Formatted(block.name)

    return items[0]


def _block(soup: BeautifulSoup) -> str:
    paragraphs = []

    _no_stray_text(soup)
    for element in _elements(soup):
        if element.name != "p":
            raise _Formatted(element.name)

        lines = [_spaced(line) for line in _inline(element).split("\n")]
        paragraphs.append("\n".join(lines))

    return "\n\n".join(paragraphs)


def _inline(element: Tag) -> str:
    """The text of *element*, with `br` as a line break. Formatting raises."""
    parts: list[str] = []

    for child in element.children:
        if isinstance(child, NavigableString):
            parts.append(str(child).replace("\n", " "))
        elif child.name == "br":
            parts.append("\n")
        elif _decoration(child, parts):
            parts.append(child.get_text())
        else:
            raise _Formatted(child.name)

    return "".join(parts)


def _decoration(child: Tag, before: list[str]) -> bool:
    """Whether *child* adds a decoration that changes no character or meaning."""
    text = child.get_text()
    if _elements(child):
        return False

    if child.name == "a":
        href = str(child.get("href", ""))

        return any(href == f"{scheme}{text}" for scheme in SCHEMES)

    if child.name == "sup":
        preceding = "".join(before)

        return bool(ORDINAL.fullmatch(text)) and preceding[-1:].isdigit()

    return False


def _no_stray_text(parent: Tag) -> None:
    """Text beside the blocks, rather than in one, is not where the log puts it."""
    for child in parent.children:
        if isinstance(child, NavigableString) and str(child).strip():
            raise _Formatted("text outside the field")


def _elements(parent: Tag) -> list[Tag]:
    return [child for child in parent.children if isinstance(child, Tag)]


def _spaced(text: str) -> str:
    """Text as HTML shows it: each run of spaces as one, none at either end."""
    return " ".join(text.split())

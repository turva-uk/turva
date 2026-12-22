"""Proof that a plain text field reads back as typed, in every reader.

`safety_file.render.log_words()` and `log_paragraphs()` escape a hazard's
or a mitigation's plain fields as the generated hazard log writes them.
This module reads the result back with each reading of the log, and says
whether what a person would see is what was typed:

- **the PDF download**, and a safety file's own site where its settings
  name Turva's strict or plain extensions, with or without underline and
  strikethrough (`STRICT_SITE`, `MARKED_SITE`, `PLAIN_SITE` and
  `PLAIN_MARKED_SITE`);
- **Turva's document page**, which reads with `MARKDOWN_EXTENSIONS`, and
  with underline and strikethrough where the file's site shows them;
- **an older safety file's own site**, which reads with Zensical's defaults
  (`DEFAULT_SITE`).

"Reads as typed" means the same characters with no formatting: no
emphasis, link text, code, struck or highlighted text, heading, list or
symbol in place of what was typed, and no control character that no
reader would show. HTML shows a run of spaces as one space
and drops the spaces at either end of a line, so those are not compared. A
block field shows each line typed as its own paragraph, and a blank line
typed as none. Two decorations the site adds
change neither the characters nor their meaning, so they are allowed: a web
or email address made into a link to itself, and an ordinal's letters, the
"st" of "1st", raised as a superscript.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from functools import lru_cache
from typing import Literal

import markdown
from bs4 import BeautifulSoup, NavigableString, Tag

from app.safetyfiles.document_saves import SaveRefused
from app.safetyfiles.documents import (
    CALLOUT_EXTENSIONS,
    DEFAULT_SITE,
    MARKDOWN_EXTENSIONS,
    MARKED_READER_EXTENSION_CONFIGS,
    MARKED_READER_EXTENSIONS,
    MARKED_SITE,
    PLAIN_MARKED_SITE,
    PLAIN_SITE,
    READER_EXTENSION_CONFIGS,
    STRICT_SITE,
    SiteReading,
)
from safety_file.models import Hazard, Mitigation
from safety_file.render import log_paragraphs, log_words

#: Turva's document page reads the log this way, and with underline and
#: strikethrough where the file's own site shows them.
READER = SiteReading(tuple(MARKDOWN_EXTENSIONS), READER_EXTENSION_CONFIGS)
MARKED_READER = SiteReading(tuple(MARKED_READER_EXTENSIONS), MARKED_READER_EXTENSION_CONFIGS)


def _without_callouts(reading: SiteReading) -> SiteReading:
    """Turva's reader for a file whose site draws no callout."""
    return SiteReading(
        tuple(name for name in reading.extensions if name not in CALLOUT_EXTENSIONS),
        reading.configs,
    )


#: The names of the readings below, as `page_readings()` and
#: `pdf_readings()` choose them.
PDF = "the PDF download"
PDF_MARKED = "the PDF download, with underline and strikethrough"
PDF_PLAIN = "the PDF download, with no callouts"
PDF_PLAIN_MARKED = "the PDF download, with no callouts and with underline and strikethrough"
PAGE = "Turva's document page"
PAGE_MARKED = "Turva's document page, with underline and strikethrough"
PAGE_PLAIN = "Turva's document page, with no callouts"
PAGE_PLAIN_MARKED = "Turva's document page, with no callouts and with underline and strikethrough"
OLDER_SITE = "an older safety file's own site"

#: Every reading of the log, by the name a failure reports. The PDF reads
#: as a file's strict or plain site does, with or without the marks.
READINGS: dict[str, SiteReading] = {
    PDF: STRICT_SITE,
    PDF_MARKED: MARKED_SITE,
    PDF_PLAIN: PLAIN_SITE,
    PDF_PLAIN_MARKED: PLAIN_MARKED_SITE,
    PAGE: READER,
    PAGE_MARKED: MARKED_READER,
    PAGE_PLAIN: _without_callouts(READER),
    PAGE_PLAIN_MARKED: _without_callouts(MARKED_READER),
    OLDER_SITE: DEFAULT_SITE,
}


def page_readings(site: SiteReading | None) -> tuple[str, ...]:
    """The reading Turva's document page gives a file whose site reads as *site*.

    Args:
        site: From `site_reading_at()`, or None when Turva cannot tell.

    Returns:
        Its name in `READINGS`, as a tuple for `differences()`.
    """
    marks = site is not None and site.marks
    callouts = site is None or site.callouts
    if callouts:
        return (PAGE_MARKED if marks else PAGE,)

    return (PAGE_PLAIN_MARKED if marks else PAGE_PLAIN,)


def pdf_readings(site: SiteReading | None) -> tuple[str, ...]:
    """The reading the PDF download gives a file whose site reads as *site*.

    Args:
        site: From `site_reading_at()`, or None when Turva cannot tell.

    Returns:
        Its name in `READINGS`, as a tuple for `differences()`.
    """
    marks = site is not None and site.marks
    callouts = site is None or site.callouts
    if callouts:
        return (PDF_MARKED if marks else PDF,)

    return (PDF_PLAIN_MARKED if marks else PDF_PLAIN,)


#: Where a field sits in the log. A title is in a table cell and in bold;
#: an owner in a table cell and on a list item; a mitigation's title on a
#: list item, after its identifier.
Context = Literal["block", "cell", "strong", "item"]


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


def differences(
    text: str, context: Context, readings: Iterable[str] = tuple(READINGS)
) -> list[Difference]:
    """Every reader that would not show *text*, written in *context*, as typed.

    Args:
        text: The field as recorded.
        context: Where in the log it is written.
        readings: Which readings to check, by their names in `READINGS`.
            Every one, unless a caller shows the log only one way.

    Returns:
        One entry for each reader that shows it differently. Empty when
        every reader shows it as typed.
    """
    names = tuple(readings)
    found: list[Difference] = []

    if UNSHOWABLE.search(text):
        return [Difference(reader, Shown(text, "control character")) for reader in names]

    for reader in names:
        shown = _read_back_as(text, context, reader)
        if shown != Shown(expected(text, context)):
            found.append(Difference(reader, shown))

    return found


#: Where the log writes each field of a hazard, with the words a person
#: reads for it. A title is in the summary table and in bold; an owner in
#: the table and on a list item.
HAZARD_FIELDS: dict[str, tuple[str, tuple[Context, ...]]] = {
    "title": ("title", ("cell", "strong")),
    "owner": ("owner", ("cell", "item")),
    "cause": ("cause", ("block",)),
    "effect": ("effect", ("block",)),
    "harm": ("potential harm", ("block",)),
    "justification": ("justification of residual risk", ("block",)),
}

#: Where the log writes each field of a mitigation: its title, on the
#: list item under each hazard it is linked to.
MITIGATION_FIELDS: dict[str, tuple[str, tuple[Context, ...]]] = {
    "title": ("title", ("item",)),
}


@dataclass(frozen=True)
class Unfaithful:
    """A hazard's or mitigation's field that some reading would not show as typed.

    Attributes:
        record: The hazard's or mitigation's identifier, such as "HAZ-001".
        field: The field's name in the record, such as "harm".
        label: The words a person reads for it, such as "potential harm".
        unshowable: Whether it holds a character no reading can show.
        differences: Each reading that shows it differently.
    """

    record: str
    field: str
    label: str
    unshowable: bool
    differences: tuple[Difference, ...]


def unfaithful_fields(
    record: Hazard | Mitigation, readings: Iterable[str] = tuple(READINGS)
) -> list[Unfaithful]:
    """Every field of *record* that the log could not show as typed.

    Args:
        record: A hazard or a mitigation, as saved or about to be.
        readings: Which readings to check, by their names in `READINGS`.

    Returns:
        One entry for each field some reading shows differently, in the
        order the log writes them. Empty when every field reads as typed.
    """
    names = tuple(readings)
    fields = HAZARD_FIELDS if isinstance(record, Hazard) else MITIGATION_FIELDS
    found: list[Unfaithful] = []

    for field, (label, contexts) in fields.items():
        text = getattr(record, field) or ""
        if not text.strip():
            continue

        seen = [
            difference for context in contexts for difference in differences(text, context, names)
        ]
        if seen:
            unshowable = bool(UNSHOWABLE.search(text))
            found.append(Unfaithful(record.id, field, label, unshowable, tuple(seen)))

    return found


def expected(text: str, context: Context) -> str:
    """What a reader should show for *text*: its words, spaced as HTML shows them."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")

    if context != "block":
        return _spaced(text)

    lines = [_spaced(line) for line in text.split("\n")]

    return "\n\n".join(line for line in lines if line)


def first_unfaithful(
    hazards: list[Hazard], mitigations: list[Mitigation], readings: Iterable[str]
) -> str | None:
    """The first field in a hazard log that a view could not show as typed.

    Run wherever a committed log is shown or exported, with the reading
    that view uses, so a reader setting or a Python-Markdown upgrade the
    escaping does not handle is caught before anyone reads the log.

    Args:
        hazards: Every hazard in the safety file.
        mitigations: Every mitigation in the safety file. Only those linked
            to a hazard are in the log, so only those are checked.
        readings: The view's readings, by their names in `READINGS`.

    Returns:
        The field in words, such as "HAZ-003's cause", or None when every
        field reads as typed.
    """
    names = tuple(readings)
    linked = {mitigation_id for hazard in hazards for mitigation_id in hazard.mitigations}
    records: list[Hazard | Mitigation] = [
        *hazards,
        *(mitigation for mitigation in mitigations if mitigation.id in linked),
    ]

    for record in records:
        found = unfaithful_fields(record, names)
        if found:
            return f"{record.id}'s {found[0].label}"

    return None


def check_shown_as_typed(record: Hazard | Mitigation) -> None:
    """Refuse to save *record* when the log could not show a field of it as typed.

    Every reading is checked, not only the ones the file is read with today,
    because a file's site settings can change after the save.

    Args:
        record: The hazard or mitigation about to be saved.

    Raises:
        SaveRefused: A field would read differently somewhere. Nothing was
            saved.
    """
    found = unfaithful_fields(record)
    if not found:
        return

    named = _named([f"the {field.label}" for field in found])
    one = len(found) == 1
    if any(field.unshowable for field in found):
        raise SaveRefused(
            f"Nothing was saved. {named[0].upper()}{named[1:]} {'holds' if one else 'hold'} a "
            "character that cannot be shown, such as one copied from another program. Retype "
            f"{'it' if one else 'them'} and save again."
        )

    raise SaveRefused(
        f"Nothing was saved. Turva cannot show {named} exactly as typed, so the hazard log "
        f"would say something different. Change {'it' if one else 'them'} and save again."
    )


def _named(things: list[str]) -> str:
    """Things in a sentence: "a", "a and b", "a, b and c"."""
    if len(things) == 1:
        return things[0]

    return f"{', '.join(things[:-1])} and {things[-1]}"


@lru_cache(maxsize=2048)
def _read_back_as(text: str, context: Context, reader: str) -> Shown:
    """`read_back()` with the reading named, remembered, since a page checks every field."""
    return read_back(text, context, READINGS[reader])


def read_back(text: str, context: Context, reading: SiteReading) -> Shown:
    """What *reading* shows for *text*, written into the log in *context*."""
    written = log_paragraphs(text) if context == "block" else log_words(text)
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

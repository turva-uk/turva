"""Typed words, which of them a safety file can store, and how they are written.

A safety file is created from the details a person types: the system's name,
the organisation and the intended use. Each lands in a template, in a heading,
a table cell or a quoted YAML value, and the first commit's subject carries the
name. A line break cannot be stored in any of those as typed, so it is refused
before anything is written, here and at the form.

What is stored is written as Markdown words, the way Turva's document editor
writes words, so every reader shows the characters typed: the safety file's
own site, Turva's reader, the editor and the PDF. A `*` stays a star rather
than starting italics, and `<div>` stays text rather than becoming HTML.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

#: The characters that end a line, with the plain name a person is told.
LINE_BREAKS: dict[str, str] = {
    "\n": "a line break",
    "\r": "a line break",
    "\x85": "a next-line character (U+0085)",
    "\u2028": "a line separator (U+2028)",
    "\u2029": "a paragraph separator (U+2029)",
}

#: The line breaks a text box sends, which many-line text may hold.
TYPED_LINE_BREAKS = frozenset({"\n", "\r"})


def _plain_name(character: str) -> str | None:
    """The name of a character that cannot be stored as typed, or None."""
    if character in LINE_BREAKS:
        return LINE_BREAKS[character]
    if character == "\t":
        return "a tab"
    if unicodedata.category(character) == "Cc":
        return f"a control character (U+{ord(character):04X})"

    return None


def one_line_problem(text: str) -> str | None:
    """What stops *text* being stored on one line, or None when nothing does.

    Args:
        text: A value that must sit on one line, such as a safety file's name.

    Returns:
        The plain name of the first character that cannot be stored, such as
        "a line break" or "a tab", or None when every character can be.
    """
    for character in text:
        name = _plain_name(character)
        if name is not None:
            return name

    return None


def many_lines_problem(text: str) -> str | None:
    """What stops *text* being stored as lines of words, or None.

    A text box sends line breaks as `\\n` or `\\r\\n`, and a person types a
    tab with the keyboard, so those are kept. Every other control character,
    and the Unicode line and paragraph separators, are refused: a reader
    splits lines on some of them and not others.

    Args:
        text: A value that may run over several lines, such as intended use.

    Returns:
        The plain name of the first character that cannot be stored, or None.
    """
    for character in text:
        if character in TYPED_LINE_BREAKS or character == "\t":
            continue

        name = _plain_name(character)
        if name is not None:
            return name

    return None


@dataclass(frozen=True)
class Words:
    """Plain text a person typed, written as Markdown words when it is placed.

    Attributes:
        text: The text as typed.
        paragraphs: Whether its lines are kept, each as its own paragraph.
            Otherwise a line break is written as a space, so the words stay
            on the one line a heading or a table cell needs.
    """

    text: str
    paragraphs: bool = False

    def __bool__(self) -> bool:
        return bool(self.text)


@dataclass(frozen=True)
class Markdown:
    """Text already written as Markdown, placed exactly as it is.

    Attributes:
        text: The Markdown, such as `*To be completed.*`.
    """

    text: str

    def __bool__(self) -> bool:
        return bool(self.text)


#: How the editor writes `&`, `<` and `>` in words, as character references.
_ENTITIES = {"&": "&amp;", "<": "&lt;", ">": "&gt;"}

#: The characters the editor writes with a backslash before them, wherever
#: they are. `|` is added, so a value reads the same in a table cell as in a
#: paragraph. A tilde is written as `&#126;` instead, below, and a caret as
#: `&#94;`, so neither pairs into strikethrough or underline on a site that
#: shows them, as the editor's `caretsAsReferences` writes a caret there.
_BACKSLASHED = re.compile(r"([\\`*_\[\]{|])")

#: A hash or an angle bracket, or a dash or plus before a space, a dash or
#: nothing, at the start of a line, which a reader would take for a heading,
#: a quote or a bullet. The editor's `OPENS_A_BLOCK`.
_OPENS_A_BLOCK = re.compile(r"^([#>]|[-+](?=[\s-]|$))")

#: A number then a full stop or bracket before a space or nothing, at the
#: start of a line: a numbered item. The editor's `OPENS_A_NUMBERED_ITEM`.
_OPENS_A_NUMBERED_ITEM = re.compile(r"^(\d+)([.)])(?=\s|$)")

#: Three exclamation or question marks at the start of a line, which open a
#: box, and a line of equals signs, which underlines a heading. The first
#: mark is written as a character reference, as the editor's `AS_TYPED`
#: does: Python-Markdown has no backslash escape for either.
_OPENS_A_BOX = re.compile(r"^(?:!(?=!!)|\?(?=\?\?))")
_UNDERLINES_A_HEADING = re.compile(r"^=(?:(?==*\s*$)|(?===))")
_AS_TYPED = {"!": "&#33;", "?": "&#63;", "=": "&#61;"}

#: Every way a line can end, a text box's and Unicode's own.
_LINE_ENDS = re.compile(r"\r\n|[\r\n\x85\u2028\u2029]")

#: Marks that only Zensical's default settings read, which an older safety
#: file's own site is built with: maths between dollars, highlighting
#: between `==`, an emoji's `:name:`, keys between `++`, a definition's
#: opening colon, and the symbols `(c)`, `(tm)`, `(r)`, `c/o`, `+/-` and
#: fractions such as `1/2`. The editor never writes them as words, so they
#: are written only where `every_site` asks, each as a character reference.
_SITE_MARKS = re.compile(
    r"""
    \((?=(?:c|r|tm)\))          # a symbol: (c), (r) and (tm)
    | (?<=\bc)/(?=o\b)          # care of: c/o
    | (?<=\d)/(?=\d)            # a fraction: 1/2
    | \+(?=/-|\+)               # plus or minus, or keys between ++
    | :(?=[\w+\-]+:)            # an emoji: :name:
    | ^:(?=\s)                  # a definition
    """,
    re.VERBOSE | re.IGNORECASE,
)

#: Marks that work only in pairs, so one alone is left as typed: maths
#: between dollars, and highlighting and `=/=` with equals signs.
_PAIRED_SITE_MARKS = ("$", "=")


def _words(text: str) -> str:
    """One line of words, escaped wherever it sits in the line."""
    written = "".join(_ENTITIES.get(character, character) for character in text)
    written = _BACKSLASHED.sub(r"\\\1", written)
    written = written.replace("~", "&#126;").replace("^", "&#94;")

    # Python-Markdown takes the hashes at the end of a heading for its
    # closing marks and drops them, so "C#" would be a heading "C".
    if written.endswith("#"):
        written = written[:-1] + "\\#"

    return written


def _site_marks(written: str) -> str:
    """*written* with each mark only Zensical's default settings read as a reference."""
    written = _SITE_MARKS.sub(lambda mark: f"&#{ord(mark.group(0))};", written)

    for mark in _PAIRED_SITE_MARKS:
        if written.count(mark) > 1:
            written = written.replace(mark, f"&#{ord(mark)};")

    return written


def _line(text: str, *, every_site: bool = False) -> str:
    """One line of words, as its own line of a paragraph."""
    written = _words(text.strip())
    if every_site:
        written = _site_marks(written)
    written = _OPENS_A_BLOCK.sub(r"\\\1", written)
    written = _OPENS_A_NUMBERED_ITEM.sub(r"\1\\\2", written)
    written = _OPENS_A_BOX.sub(lambda mark: _AS_TYPED[mark.group(0)], written)
    written = _UNDERLINES_A_HEADING.sub(lambda mark: _AS_TYPED[mark.group(0)], written)

    return written


def as_words(text: str, *, every_site: bool = False) -> str:
    """*text* written as Markdown words on one line.

    Every reader shows the result as the characters typed, in a paragraph,
    a heading or a table cell. A line break is written as a space, and
    spaces and other blank characters at either end are dropped, so the
    words cannot start a code block or end in a line break.

    Args:
        text: Plain text, as a person typed it.
        every_site: Also write the marks only Zensical's default settings
            read, such as `$x$` and `(c)`, so an older safety file's own
            site shows them as typed too. Only for text no editor reads
            back, such as the generated hazard log.

    Returns:
        The Markdown source that reads as *text*.
    """
    return _line(_LINE_ENDS.sub(" ", text), every_site=every_site)


def as_paragraphs(text: str, *, every_site: bool = False) -> str:
    """*text* written as Markdown words, one paragraph for each line typed.

    Markdown would join two lines into one paragraph, so each run of line
    breaks becomes one blank line, and each line reads as it did in the box
    it was typed into. Lines with nothing on them are dropped.

    Args:
        text: Plain text over one or more lines, as a person typed it.
        every_site: As for `as_words()`: also write the marks only
            Zensical's default settings read.

    Returns:
        The Markdown source, its paragraphs separated by blank lines.
    """
    lines = [line for line in _LINE_ENDS.split(text) if line.strip()]

    return "\n\n".join(_line(line, every_site=every_site) for line in lines)


def as_markdown(value: object) -> str:
    """Any template value written for a Markdown document.

    `Markdown` is placed as it is, `Words` is escaped, and anything else,
    which nobody marked, is escaped as one line of words: a value read as
    words when it was meant as Markdown shows its marks, which is safer than
    the other way round.

    Args:
        value: The value a template placeholder names.

    Returns:
        The Markdown source to place.
    """
    if isinstance(value, Markdown):
        return value.text
    if isinstance(value, Words):
        return as_paragraphs(value.text) if value.paragraphs else as_words(value.text)

    return as_words(str(value))

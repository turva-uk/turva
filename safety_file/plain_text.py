"""Plain text fields written into Markdown so that they read back as typed.

A hazard's title, owner, cause, effect, harm and justification, and a
mitigation's title, are plain text: what a person types is what every view
must show. The generated hazard log is Markdown, though, and three readers
read it: the PDF download, Turva's own document page and the safety file's
own site, which for an older file reads with Zensical's defaults. Each of
them would act on some of what a person can type, turning `*before*` into
italics or `<s>` into struck-through text.

`plain_markdown()` escapes only what one of those readers would act on, in
the place it would act. Text with nothing to escape comes back unchanged, so
a hazard log whose fields need no escaping is written byte for byte as it
was before this module existed. `app/safetyfiles/plain_fields.py` proves the
result against the three readers, and is what the tests and the app check it
with: this module is plain string work, so that the storage layer imports no
Markdown library.
"""

from __future__ import annotations

import re
from typing import Literal

#: Where a field is written in the log, which decides what can act on it.
#:
#: - `block` - a field of its own, between blank lines, such as a cause.
#:   Its line breaks are kept, and the start of each line is escaped.
#: - `line` - within a line of the log: a table cell, a bold title or after
#:   the label on a list item. A line break becomes a space and `|` is
#:   escaped, as the log always has, so nothing can end a table cell.
Place = Literal["block", "line"]

#: Python-Markdown's own backslash escapes, plus `|`, which the `tables`
#: extension every reader loads adds to them. Any other character is
#: written as a numeric character reference instead, which every reader
#: shows as the character itself.
BACKSLASH_ESCAPED = set("\\`*_{}[]()>#+-.!|")

#: Characters escaped wherever they appear: each starts or ends emphasis,
#: code, a link, a footnote, an attribute list or an abbreviation.
ALWAYS = set("`*[{")

#: The line break inside a block. Every reader keeps a bare `br`.
LINE_BREAK = "<br>"

#: Characters that start a construct when they open a line of a block.
LINE_STARTS = re.compile(
    r"""
    (?P<mark>[#>])                         # a heading or a quote
    | (?P<bullet>[-+*])(?=[ \t]|$)         # a list item
    | (?P<rule>[-*_=+])(?=[-*_=+ \t]*$)    # a rule, or a setext underline
    | \d+(?P<number>\.)(?=[ \t]|$)         # a numbered list item
    | (?P<admonition>[!?=])(?P=admonition){2}  # an admonition, details or tab
    | (?P<term>:)(?=[ \t])                 # a definition
    """,
    re.VERBOSE,
)

#: Constructs anywhere on a line, and the character in each to escape.
INLINE_CONSTRUCTS = (
    # An HTML tag, comment or address in angle brackets.
    re.compile(r"(<)(?=[^\s<])"),
    # A character reference, such as `&amp;` or `&#63;`.
    re.compile(r"(&)(?=#?[A-Za-z0-9]+;)"),
    # Emoji shortcodes, such as `:warning:`.
    re.compile(r"(:)(?=[\w+\-]+:)"),
    # Symbols: (c), (r), (tm), c/o, +/-, =/=, arrows and fractions.
    re.compile(r"(\()(?=(?:c|r|tm)\))", re.IGNORECASE),
    re.compile(r"(?<=\bc)(/)(?=o\b)", re.IGNORECASE),
    re.compile(r"(\+)(?=/-)"),
    re.compile(r"(=)(?=/=)"),
    re.compile(r"(-)(?=-+>)"),
    re.compile(r"(?<=<)(-)(?=-)"),
    re.compile(r"(?<=\d)(/)(?=\d)"),
    # Keys, such as `++ctrl+alt++`.
    re.compile(r"(\+)(?=\+)"),
)

#: Pairs: struck, subscript, inserted, superscript and highlighted text, and
#: maths. Each needs two of its character, so one alone is left as it is.
PAIRED = set("~^=$")


def plain_markdown(text: str, place: Place) -> str:
    """Write a plain text field into Markdown, to read back as it was typed.

    Args:
        text: The field as recorded.
        place: Where in the log it is written.

    Returns:
        The Markdown to write. It is `text` unchanged, apart from trimming,
        when nothing in it would be acted on.
    """
    text = text.replace("\r\n", "\n").replace("\r", "\n").strip()

    if place == "line":
        line = " ".join(text.split("\n")).strip()

        return _escaped_line(line, line_start=False)

    paragraphs: list[list[str]] = [[]]
    for line in text.split("\n"):
        line = line.strip()
        if line:
            paragraphs[-1].append(_escaped_line(line, line_start=True))
        elif paragraphs[-1]:
            paragraphs.append([])

    return "\n\n".join(f"{LINE_BREAK}\n".join(lines) for lines in paragraphs if lines)


def _escaped_line(line: str, *, line_start: bool) -> str:
    """One line, with each character a reader would act on escaped."""
    escape: set[int] = set()

    for index, character in enumerate(line):
        if character in ALWAYS:
            escape.add(index)
        elif character == "\\" and _escapable_after(line, index):
            escape.add(index)
        elif character == "_" and not _between_letters(line, index):
            escape.add(index)
        elif character == "|" and not line_start:
            escape.add(index)
        elif character in PAIRED and line.count(character) > 1:
            escape.add(index)

    for construct in INLINE_CONSTRUCTS:
        escape.update(match.start(1) for match in construct.finditer(line))

    if line_start:
        found = LINE_STARTS.match(line)
        if found:
            group = next(name for name, value in found.groupdict().items() if value)
            escape.add(found.start(group))

    return "".join(
        _escaped(character) if index in escape else character
        for index, character in enumerate(line)
    )


def _escaped(character: str) -> str:
    """A character written so that no reader acts on it."""
    if character == "<":
        return "&lt;"
    if character == "&":
        return "&amp;"
    if character in BACKSLASH_ESCAPED:
        return f"\\{character}"

    return f"&#{ord(character)};"


def _escapable_after(line: str, index: int) -> bool:
    """Whether a backslash here could escape what follows, or ends the line.

    Some reader treats a backslash before any character but a letter or a
    digit as an escape, even before a space, so only those leave it alone.
    """
    following = line[index + 1 : index + 2]

    return not following.isalnum()


def _between_letters(line: str, index: int) -> bool:
    """Whether an underscore sits inside a word, where no reader emphasises."""
    before = line[index - 1 : index]
    after = line[index + 1 : index + 2]

    return before.isalnum() and after.isalnum()

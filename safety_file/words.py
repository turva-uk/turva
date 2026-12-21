"""Typed words, and which of them a safety file can store as typed.

A safety file is created from the details a person types: the system's name,
the organisation and the intended use. Each lands in a template, in a heading,
a table cell or a quoted YAML value, and the first commit's subject carries the
name. A line break cannot be stored in any of those as typed, so it is refused
before anything is written, here and at the form.
"""

from __future__ import annotations

import unicodedata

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

"""The blocks of a safety document: where each starts and ends, in bytes.

A person edits a safety document one block at a time: a paragraph, a
heading, a whole list, a whole table. A save names the blocks left alone
and sends only the ones that changed, and the server builds the new
document from its own stored copy. This module draws the boundaries that
makes possible, and puts a document back together. The server is the only
authority on where a block starts and ends: no offset ever comes from a
browser. See ADR 0009.

Byte policy. Turva never normalises a stored byte.

- A document must be valid UTF-8 to be split at all.
- Every byte of the file belongs to exactly one range: the preamble, a
  block, the separator after a block, or the tail. `tiles()` proves it.
- A kept block keeps its own line endings, tabs, trailing spaces, Unicode
  form (composed or not) and invisible characters. Python-Markdown changes
  all of these before it parses, so no reading of the document can see a
  difference in them; only a byte comparison can.
- Separators are copied, never rebuilt.
- A changed or new block is written with the document's own line ending,
  taken from the first one in the file, or a line feed where there is none.
  Its text is taken without the blank lines before and after it.
- A byte-order mark stays in the preamble and is never sent for editing.
- A changed or new block may not gain an invisible character it did not
  hold before. `new_invisible_characters()` names any it has gained.

This module imports no web framework.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum

import yaml

from safety_file.errors import DocumentIntegrityError

BYTE_ORDER_MARK = b"\xef\xbb\xbf"

#: Characters a person cannot see, which could hide a change from a reviewer.
#: The zero-width joiner and non-joiner are left out on purpose: some scripts
#: and emoji need them. A non-breaking space is left out too.
INVISIBLE_CHARACTERS: dict[str, str] = {
    "\u200b": "zero-width space (U+200B)",
    "\u2060": "word joiner (U+2060)",
    "\ufeff": "byte-order mark (U+FEFF)",
    "\u200e": "left-to-right mark (U+200E)",
    "\u200f": "right-to-left mark (U+200F)",
    "\u061c": "Arabic letter mark (U+061C)",
    "\u202a": "left-to-right embedding (U+202A)",
    "\u202b": "right-to-left embedding (U+202B)",
    "\u202c": "pop directional formatting (U+202C)",
    "\u202d": "left-to-right override (U+202D)",
    "\u202e": "right-to-left override (U+202E)",
    "\u2066": "left-to-right isolate (U+2066)",
    "\u2067": "right-to-left isolate (U+2067)",
    "\u2068": "first strong isolate (U+2068)",
    "\u2069": "pop directional isolate (U+2069)",
}

#: HTML elements with no closing tag, so one never opens a nested region.
_VOID_ELEMENTS = frozenset(
    {
        b"area",
        b"base",
        b"br",
        b"col",
        b"embed",
        b"hr",
        b"img",
        b"input",
        b"link",
        b"meta",
        b"source",
        b"track",
        b"wbr",
    }
)

_WHITE_SPACE = b" \t\r\n"
_LINE_ENDING = re.compile(rb"\r\n|\n|\r")
_FENCE = re.compile(rb"^[ \t]*(`{3,}|~{3,})(.*)$")
_HTML_TAG = re.compile(rb"^ {0,3}<([A-Za-z][A-Za-z0-9-]*)(?=[\s>/]|$)")
_HTML_OTHER = re.compile(rb"^ {0,3}<[/?!]")
_COMMENT_START = re.compile(rb"^ {0,3}<!--")
_ONE_LINE_COMMENT = re.compile(rb"<!--.*?-->")
_HEADING = re.compile(rb"^ {0,3}#{1,6}([ \t]|$)")
_SETEXT_UNDERLINE = re.compile(rb"^ {0,3}(=+|-+)[ \t]*$")
_RULE = re.compile(rb"^ {0,3}([-*_])([ \t]*\1){2,}[ \t]*$")
_LIST_ITEM = re.compile(rb"^ {0,3}([-*+]|\d+[.)])([ \t]|$)")
_QUOTE = re.compile(rb"^ {0,3}>")
_ADMONITION = re.compile(rb"^ {0,3}!!!")
_DETAILS = re.compile(rb"^ {0,3}\?\?\?")
_TABS = re.compile(rb'^ {0,3}===\+?!? +"')
_DEFINITION = re.compile(rb"^ {0,3}(\[\^?[^\]]+\]:|\*\[[^\]]+\]:)")
_TABLE_UNDERLINE = re.compile(rb"^[ \t|:-]*-[ \t|:-]*$")


class BlockKind(StrEnum):
    """What a block is, judged from how its source starts."""

    PARAGRAPH = "paragraph"
    HEADING = "heading"
    LIST = "list"
    TABLE = "table"
    QUOTE = "quote"
    CODE = "code"
    HTML = "html"
    COMMENT = "comment"
    ADMONITION = "admonition"
    DETAILS = "details"
    TABS = "tabs"
    DEFINITION = "definition"
    RULE = "rule"


@dataclass(frozen=True)
class Block:
    """One top-level piece of a document.

    Attributes:
        id: The block's position in the split, from zero.
        kind: What the block is.
        start: The offset of its first byte.
        end: The offset one past its last byte. The line ending of its last
            line is not part of the block; it opens the separator.
        separator_end: The offset one past the separator that follows it:
            that line ending, and any blank lines before the next block. The
            last block has no separator, so this equals `end`.
    """

    id: int
    kind: BlockKind
    start: int
    end: int
    separator_end: int


@dataclass(frozen=True)
class Split:
    """Every byte of a document, in exactly one range, in order.

    Attributes:
        preamble_end: The offset one past the preamble: a byte-order mark,
            front matter and leading blank lines, where present.
        blocks: The blocks, each followed by its separator.
        tail_start: The offset the tail starts at: whatever follows the
            last block, such as the file's final line ending.
    """

    preamble_end: int
    blocks: tuple[Block, ...]
    tail_start: int


@dataclass(frozen=True)
class Kept:
    """An entry in a save: a stored block the person left alone."""

    id: int


@dataclass(frozen=True)
class Written:
    """An entry in a save: a block the person changed or added."""

    text: str


Entry = Kept | Written


@dataclass(frozen=True)
class _Line:
    """One line of the file: its text, and where its line ending stops."""

    start: int
    text_end: int
    end: int
    text: bytes


def split_blocks(data: bytes) -> Split:
    """Split a stored document into its preamble, blocks, separators and tail.

    A block is a top-level unit. A whole list, table, quote, admonition,
    details block, set of content tabs, fenced code block and HTML block
    each count as one block, however many blank lines they hold. The split
    cuts only at blank lines at the top level: never inside a fence or an
    HTML block, and never where the next line is indented four spaces or a
    tab, or carries on the same list, quote or set of tabs. When it cannot
    tell, it makes the bigger block: one that is too big only means more
    text is locked or written out together, while one that is too small can
    change what its neighbours mean.

    Args:
        data: The stored bytes of the document.

    Returns:
        The split. Callers prove it with `tiles()` before relying on it.

    Raises:
        DocumentIntegrityError: The bytes are not valid UTF-8.
    """
    try:
        data.decode("utf-8")
    except UnicodeDecodeError as error:
        raise DocumentIntegrityError("The document is not valid UTF-8 text.") from error

    lines = _lines(data)
    index = _preamble_lines(data, lines)
    index = _next_non_blank(lines, index)
    if index is None:
        return Split(preamble_end=len(data), blocks=(), tail_start=len(data))

    preamble_end = lines[index].start
    blocks: list[Block] = []

    while index is not None:
        stop = _block_stop(lines, index)
        following = _next_non_blank(lines, stop)
        end = lines[stop - 1].text_end
        blocks.append(
            Block(
                id=len(blocks),
                kind=_kind(lines, index, stop),
                start=lines[index].start,
                end=end,
                separator_end=end if following is None else lines[following].start,
            )
        )
        index = following

    return Split(preamble_end=preamble_end, blocks=tuple(blocks), tail_start=blocks[-1].end)


def tiles(data: bytes, split: Split) -> None:
    """Prove that a split's ranges add up to the file, with no gap or overlap.

    The ranges are claims to check, not facts. A wrong boundary must stop a
    document opening for editing, never lose part of it.

    Args:
        data: The stored bytes of the document.
        split: The split to prove.

    Raises:
        DocumentIntegrityError: The ranges leave a gap, overlap, run past
            the file, do not rebuild it byte for byte, cut a line in two, or
            a separator or the tail holds something other than white space.
    """
    cursor = split.preamble_end
    if not 0 <= cursor <= len(data):
        raise DocumentIntegrityError("The document's preamble runs past the end of the file.")
    if split.blocks and _stops_inside_a_line(data[:cursor]):
        raise DocumentIntegrityError("The first block does not start at the start of a line.")

    pieces = [data[:cursor]]

    for position, block in enumerate(split.blocks):
        if block.id != position:
            raise DocumentIntegrityError("The document's blocks are out of order.")
        if block.start != cursor:
            raise DocumentIntegrityError("The document's blocks leave a gap or overlap.")
        if not block.start < block.end <= block.separator_end <= len(data):
            raise DocumentIntegrityError("A block's range is empty or runs past the file.")

        separator = data[block.end : block.separator_end]
        if separator.strip(_WHITE_SPACE):
            raise DocumentIntegrityError("A separator between blocks holds text.")

        is_last = position == len(split.blocks) - 1
        if is_last and separator:
            raise DocumentIntegrityError("The last block is followed by a separator, not the tail.")
        if not is_last and not separator.endswith((b"\n", b"\r")):
            raise DocumentIntegrityError("A block does not stop at the end of a line.")

        pieces += [data[block.start : block.end], separator]
        cursor = block.separator_end

    if split.tail_start != cursor:
        raise DocumentIntegrityError("The document's tail leaves a gap or overlaps a block.")

    tail = data[split.tail_start :]
    if tail.strip(_WHITE_SPACE):
        raise DocumentIntegrityError("The document's tail holds text.")

    pieces.append(tail)
    if b"".join(pieces) != data:
        raise DocumentIntegrityError("The document's blocks do not add up to the stored file.")


def splice(data: bytes, split: Split, entries: Sequence[Entry]) -> bytes:
    """Build a document's new bytes from its stored bytes and a save's entries.

    A kept block and its separator are copied from `data`. A written block
    that takes the place of a stored one takes that block's separator. A
    written block that takes nobody's place is new, and is followed by one
    blank line. A stored block no entry keeps or replaces is deleted, and
    its separator goes with it. The tail never moves: the last block of the
    result, whatever it is, is followed by the tail and nothing else, so a
    file keeps its final line ending, or its lack of one.

    The split is proven with `tiles()` first, every time, so a save can
    never run on boundaries nobody checked.

    Args:
        data: The stored bytes of the document.
        split: Its split.
        entries: The save, in document order.

    Returns:
        The new bytes of the document.

    Raises:
        DocumentIntegrityError: The split does not tile the file, a kept id
            is unknown, repeated or out of order, or a written block has no
            text or cannot be stored as UTF-8.
    """
    tiles(data, split)

    line_ending = _line_ending(data)
    blank_line = line_ending * 2
    kept_ids = [entry.id for entry in entries if isinstance(entry, Kept)]
    _require_ascending(kept_ids, len(split.blocks))

    pieces: list[tuple[bytes, bytes]] = []
    cursor = 0
    kept_seen = 0

    for entry in entries:
        if isinstance(entry, Kept):
            block = split.blocks[entry.id]
            pieces.append((data[block.start : block.end], data[block.end : block.separator_end]))
            cursor = entry.id + 1
            kept_seen += 1
            continue

        text = _encode(entry.text, line_ending)
        next_kept = kept_ids[kept_seen] if kept_seen < len(kept_ids) else len(split.blocks)
        if cursor < next_kept:
            replaced = split.blocks[cursor]
            pieces.append((text, data[replaced.end : replaced.separator_end]))
            cursor += 1
        else:
            pieces.append((text, b""))

    preamble = data[: split.preamble_end]
    tail = data[split.tail_start :]
    if pieces and not split.blocks:
        # The first words of a document that held none. They start on a line
        # of their own, and the file ends with a line ending.
        preamble = data + (line_ending if _stops_inside_a_line(data) else b"")
        tail = line_ending

    result = [preamble]

    for position, (content, separator) in enumerate(pieces):
        result.append(content)
        if position < len(pieces) - 1:
            result.append(separator or blank_line)

    result.append(tail)

    return b"".join(result)


def new_invisible_characters(before: str, after: str) -> list[str]:
    """Name each invisible character `after` holds more of than `before`.

    A person cannot see one, so cannot have meant to add it, and it could
    hide a change from a reviewer. One the text already held is left alone.

    Args:
        before: The text as it was stored, or an empty string for a new block.
        after: The text about to be saved.

    Returns:
        The plain names of the characters gained, in a fixed order. Empty
        when none was gained.
    """
    return [
        name
        for character, name in INVISIBLE_CHARACTERS.items()
        if after.count(character) > before.count(character)
    ]


def _lines(data: bytes) -> list[_Line]:
    """The file's lines. A byte-order mark is skipped, so it stays in the preamble."""
    lines: list[_Line] = []
    start = len(BYTE_ORDER_MARK) if data.startswith(BYTE_ORDER_MARK) else 0

    for raw in data[start:].splitlines(keepends=True):
        text = raw.rstrip(b"\r\n")
        lines.append(_Line(start, start + len(text), start + len(raw), text))
        start += len(raw)

    return lines


def _preamble_lines(data: bytes, lines: Sequence[_Line]) -> int:
    """Return the index of the first line after any front matter.

    Front matter is what the published site reads as a page's settings: a
    first line of three hyphens, a closing line, and between them YAML that
    is a mapping. Anything else that starts with a rule is ordinary text,
    and stays where a person can see and edit it.
    """
    if not lines or lines[0].text.rstrip(b" \t") != b"---":
        return 0

    for index in range(1, len(lines)):
        if lines[index].text.rstrip(b" \t") in (b"---", b"..."):
            settings = data[lines[1].start : lines[index].start]

            return index + 1 if _is_mapping(settings) else 0

    return 0


def _is_mapping(settings: bytes) -> bool:
    try:
        loaded = yaml.safe_load(settings.decode("utf-8"))
    except yaml.YAMLError:
        return False

    return isinstance(loaded, dict)


def _stops_inside_a_line(before: bytes) -> bool:
    """Whether text put straight after `before` would join its last line."""
    text = before.removeprefix(BYTE_ORDER_MARK)

    return bool(text) and not text.endswith((b"\n", b"\r"))


def _next_non_blank(lines: Sequence[_Line], index: int) -> int | None:
    while index < len(lines):
        if not _is_blank(lines[index].text):
            return index
        index += 1

    return None


def _block_stop(lines: Sequence[_Line], first: int) -> int:
    """Return the index one past the last line of the block starting at `first`.

    Every line of the block is read, not only its first: a fence, a raw HTML
    element or a list can open part way down, and still decides whether the
    next blank line ends the block.
    """
    families: set[BlockKind] = set()
    fence: tuple[bytes, int] | None = None
    html: _HtmlRegion | None = None
    last = first
    index = first

    while index < len(lines):
        text = lines[index].text
        blank = _is_blank(text)

        if fence is not None:
            if _closes(text, fence):
                fence = None
        elif html is not None:
            html.feed(text)
            if html.closed:
                html = None
        elif blank:
            following = _next_non_blank(lines, index)
            if following is None or not _continues(families, lines[following].text):
                break
            index = following
            continue
        else:
            fence = _fence_opener(text)
            if fence is None:
                html = _HtmlRegion.left_open_by(text)
                families |= _families(text)

        if not blank:
            last = index
        index += 1

    return last + 1


def _is_blank(text: bytes) -> bool:
    return not text.strip(b" \t")


def _is_indented(text: bytes) -> bool:
    leading = text[: len(text) - len(text.lstrip(b" \t"))]

    return len(leading.expandtabs(4)) >= 4


def _families(text: bytes) -> set[BlockKind]:
    """The kinds a line starts whose next part, after a blank line, need not be indented."""
    if _RULE.match(text):
        return set()
    if _LIST_ITEM.match(text):
        return {BlockKind.LIST}
    if _QUOTE.match(text):
        return {BlockKind.QUOTE}
    if _TABS.match(text):
        return {BlockKind.TABS}

    return set()


def _continues(families: set[BlockKind], text: bytes) -> bool:
    """Whether a line after a blank line still belongs to the block before it."""
    if _is_indented(text):
        return True
    if BlockKind.LIST in families and _LIST_ITEM.match(text) and not _RULE.match(text):
        return True
    if BlockKind.QUOTE in families and _QUOTE.match(text):
        return True

    return BlockKind.TABS in families and bool(_TABS.match(text))


def _fence_opener(text: bytes) -> tuple[bytes, int] | None:
    """The fence character and run length a line opens, if it opens one."""
    match = _FENCE.match(text)
    if match is None:
        return None

    run, rest = match.group(1), match.group(2)
    if run.startswith(b"`") and b"`" in rest:
        return None

    return run[:1], len(run)


def _closes(text: bytes, fence: tuple[bytes, int]) -> bool:
    character, length = fence
    stripped = text.strip(b" \t")

    return len(stripped) >= length and stripped == character * len(stripped)


class _HtmlRegion:
    """Tracks whether a raw HTML region has closed yet."""

    def __init__(self, name: bytes | None) -> None:
        self._name = name
        self._depth = 0
        self.closed = False

    @classmethod
    def left_open_by(cls, text: bytes) -> _HtmlRegion | None:
        """The region a line opens and does not close itself, if any."""
        if _COMMENT_START.match(text):
            region = cls(None)
        else:
            match = _HTML_TAG.match(text)
            if match is None or match.group(1).lower() in _VOID_ELEMENTS:
                return None
            region = cls(match.group(1))

        region.feed(text)

        return None if region.closed else region

    def feed(self, text: bytes) -> None:
        """Read one more line of the region."""
        if self._name is None:
            self.closed = b"-->" in text
            return

        # A tag inside a comment is not a tag. An opening tag counts even
        # when its ">" is on a later line, so a tag split across lines still
        # holds the region open.
        text = _ONE_LINE_COMMENT.sub(b"", text)
        name = re.escape(self._name)
        opened = len(re.findall(rb"<" + name + rb"(?=[\s>/]|$)", text, re.IGNORECASE))
        self_closed = len(re.findall(rb"<" + name + rb"(?=[\s/])[^>]*/>", text, re.IGNORECASE))
        closed = len(re.findall(rb"</" + name + rb"\s*>", text, re.IGNORECASE))
        self._depth += opened - self_closed - closed
        self.closed = self._depth <= 0


def _kind(lines: Sequence[_Line], first: int, stop: int) -> BlockKind:
    opening = lines[first].text
    second = lines[first + 1].text if first + 1 < stop else b""

    if _fence_opener(opening) is not None:
        return BlockKind.CODE
    if _COMMENT_START.match(opening):
        return _comment_or_html(lines, first, stop)
    if _HTML_TAG.match(opening) or _HTML_OTHER.match(opening):
        return BlockKind.HTML
    if _ADMONITION.match(opening):
        return BlockKind.ADMONITION
    if _DETAILS.match(opening):
        return BlockKind.DETAILS
    if _TABS.match(opening):
        return BlockKind.TABS
    if _HEADING.match(opening):
        return BlockKind.HEADING
    if _RULE.match(opening):
        return BlockKind.RULE
    if _LIST_ITEM.match(opening):
        return BlockKind.LIST
    if _QUOTE.match(opening):
        return BlockKind.QUOTE
    if _DEFINITION.match(opening):
        return BlockKind.DEFINITION
    if b"|" in opening + second and _TABLE_UNDERLINE.match(second):
        return BlockKind.TABLE
    if _SETEXT_UNDERLINE.match(second):
        return BlockKind.HEADING
    if _is_indented(opening):
        return BlockKind.CODE

    return BlockKind.PARAGRAPH


def _comment_or_html(lines: Sequence[_Line], first: int, stop: int) -> BlockKind:
    """A block that is one whole comment and nothing else is a comment."""
    text = b"\n".join(lines[index].text for index in range(first, stop)).strip()
    one_comment = text.endswith(b"-->") and text.count(b"-->") == 1 and text.count(b"<!--") == 1

    return BlockKind.COMMENT if one_comment else BlockKind.HTML


def _line_ending(data: bytes) -> bytes:
    match = _LINE_ENDING.search(data)

    return match.group(0) if match else b"\n"


def _require_ascending(kept_ids: Sequence[int], count: int) -> None:
    previous = -1

    for kept_id in kept_ids:
        if not 0 <= kept_id < count:
            raise DocumentIntegrityError("A save names a part of the document that does not exist.")
        if kept_id <= previous:
            raise DocumentIntegrityError("A save names parts of the document out of order.")
        previous = kept_id


def _encode(text: str, line_ending: bytes) -> bytes:
    """A written block's bytes, in the document's own line ending."""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")

    while lines and not lines[0].strip(" \t"):
        lines.pop(0)
    while lines and not lines[-1].strip(" \t"):
        lines.pop()

    if not "".join(lines).strip():
        raise DocumentIntegrityError("A changed part of the document has no text.")

    try:
        return line_ending.decode("ascii").join(lines).encode("utf-8")
    except UnicodeEncodeError as error:
        raise DocumentIntegrityError(
            "A changed part of the document holds a character that cannot be stored."
        ) from error

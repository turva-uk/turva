"""The blocks of a safety document: where each starts and ends, in bytes.

A person edits a safety document one block at a time: a paragraph, a
heading, a whole list, a whole table. A save names the blocks left alone
and sends only the ones that changed, and the server builds the new
document from its own stored copy. This module draws the boundaries that
makes possible, and puts a document back together. The server is the only
authority on where a block starts and ends: no offset ever comes from a
browser. See ADR 0014.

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

import hashlib
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from enum import StrEnum

import yaml

from app.safetyfiles.documents import (
    DEFAULT_SITE,
    MAX_SOURCE_BYTES,
    SiteReading,
    site_structure_of,
    structure_of,
)
from safety_file.errors import DocumentIntegrityError, DocumentTooLargeError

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
class Spliced:
    """A document built from a save, and where each of the save's entries landed.

    Attributes:
        data: The new bytes of the document.
        kept: For each kept block, by its id in the stored document, the
            offset its first byte has in `data`.
        written: The byte range of each written block in `data`, in the
            order the save gave them.
        replaced: For each written block, in the same order, the id of the
            stored block it took the place of, or None for a new block.
    """

    data: bytes
    kept: Mapping[int, int]
    written: tuple[tuple[int, int], ...]
    replaced: tuple[int | None, ...] = ()


@dataclass(frozen=True)
class OpenBlock:
    """One block of a document as an editor is given it.

    Attributes:
        id: The block's position in the document, from zero.
        kind: What the block is, judged from how its source starts.
        start: The offset of its first byte in the stored document.
        end: The offset one past its last byte.
        text: Its source.
        sha256: The SHA-256 hash of its bytes, in hexadecimal.
        structure: Its share of the reading of the whole document: the
            top-level nodes `structure_of()` gives that come from this block.
        site_structure: Its share of the reading the file's own site gives,
            from `site_structure_of()`. None when that reading cannot be
            divided among the blocks, as when the document holds footnotes,
            which the site gathers at the end of the page.
        editable: Whether the server can prove an editor may change it. A
            browser may lock a block the server calls editable, never the
            other way round.
    """

    id: int
    kind: BlockKind
    start: int
    end: int
    text: str
    sha256: str
    structure: list[dict]
    site_structure: list[dict] | None
    editable: bool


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


def place(data: bytes, split: Split, entries: Sequence[Entry]) -> Spliced:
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
        The new bytes of the document, and where each entry landed in them.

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

    pieces: list[tuple[bytes, bytes, int | None]] = []
    replaced: list[int | None] = []
    cursor = 0
    kept_seen = 0

    for entry in entries:
        if isinstance(entry, Kept):
            block = split.blocks[entry.id]
            pieces.append(
                (data[block.start : block.end], data[block.end : block.separator_end], entry.id)
            )
            cursor = entry.id + 1
            kept_seen += 1
            continue

        text = _encode(entry.text, line_ending)
        next_kept = kept_ids[kept_seen] if kept_seen < len(kept_ids) else len(split.blocks)
        if cursor < next_kept:
            stored = split.blocks[cursor]
            pieces.append((text, data[stored.end : stored.separator_end], None))
            replaced.append(cursor)
            cursor += 1
        else:
            pieces.append((text, b"", None))
            replaced.append(None)

    preamble = data[: split.preamble_end]
    tail = data[split.tail_start :]
    if pieces and not split.blocks:
        # The first words of a document that held none. They start on a line
        # of their own, and the file ends with a line ending.
        preamble = data + (line_ending if _stops_inside_a_line(data) else b"")
        tail = line_ending

    result = bytearray(preamble)
    kept: dict[int, int] = {}
    written: list[tuple[int, int]] = []

    for position, (content, separator, kept_id) in enumerate(pieces):
        if kept_id is None:
            written.append((len(result), len(result) + len(content)))
        else:
            kept[kept_id] = len(result)

        result += content
        if position < len(pieces) - 1:
            result += separator or blank_line

    result += tail

    return Spliced(data=bytes(result), kept=kept, written=tuple(written), replaced=tuple(replaced))


def splice(data: bytes, split: Split, entries: Sequence[Entry]) -> bytes:
    """Build a document's new bytes from its stored bytes and a save's entries.

    The bytes `place()` builds, for a caller with no use for where each
    entry landed. See `place()` for the rules and the errors.
    """
    return place(data, split, entries).data


#: Kinds the editor has no formatted form for. A block of one is always locked.
LOCKED_KINDS = frozenset(
    {
        BlockKind.HTML,
        BlockKind.DEFINITION,
        BlockKind.TABS,
    }
)

#: Node types a person can make in the editor, with a toolbar button or a
#: typing shortcut. A block whose reading holds any other type, at any
#: depth, is locked, so a person only ever edits what they could have made:
#: a callout, a code sample or a note left as an HTML comment opens locked.
#: `EDITOR_TYPES` in the browser's `blocks.ts` is the same list, and
#: `test_editor_corpus.py` fails when the two differ.
EDITOR_TYPES = frozenset(
    {
        "paragraph",
        "heading",
        "list",
        "table",
        "quote",
        "rule",
        "text",
        "emphasis",
        "strong",
        "link",
        "inline_code",
        "break",
    }
)

#: Underlined and struck words, as a reading keeps them: an element with no
#: attribute, named for the type the editor makes.
MARK_TAGS = {"ins": "underline", "del": "strike"}

#: What the editor also makes for a safety file whose own site shows
#: underline and strikethrough (`SiteReading.marks`), and only there, so a
#: person never makes what the site or the PDF would show as typed.
#: `MARK_TYPES` in the browser's `blocks.ts` is the same list, and
#: `test_editor_corpus.py` fails when the two differ.
MARK_TYPES = frozenset(MARK_TAGS.values())

#: The most blocks a document may hold and still open for editing. Each block
#: is read on its own, twice, so the time to open grows with the count: this
#: many take a few seconds. The templates hold about thirty.
MAX_BLOCKS = 2_000

#: An attribute list, such as `{: .wide }` or `{#anchor}`. The site may read
#: one as an instruction where another reader shows it as text.
_ATTRIBUTE_LIST = re.compile(rb"\{\s*[:.#][^{}\r\n]*\}")
#: A backslash and the character after it, which every reader shows as that
#: character alone.
_ESCAPE = re.compile(rb"\\.")
#: Code within a line: a run of backticks, then the same run again.
_CODE_SPAN = re.compile(rb"(?<!`)(`+)(?!`)[^\r\n]*?(?<!`)\1(?!`)")


def _holds_attribute_list(kind: BlockKind, source: bytes) -> bool:
    """Whether a block's source holds an attribute list the site could act on.

    A bracket after a backslash is escaped, and code is shown as typed, so
    neither is an attribute list to any reader. The editor writes each `{`
    typed as words as `\\{`. In a code sample only the opening fence is
    looked at, since the site can read an attribute list in it.

    Args:
        kind: What the block is.
        source: The block's stored bytes.

    Returns:
        True when an unescaped attribute list stands outside code.
    """
    if kind is BlockKind.CODE:
        source = source.split(b"\n", 1)[0]
    plain = _CODE_SPAN.sub(b" ", _ESCAPE.sub(b"  ", source))

    return _ATTRIBUTE_LIST.search(plain) is not None


def open_blocks(data: bytes, *, site: SiteReading = DEFAULT_SITE) -> tuple[OpenBlock, ...]:
    """Read a stored document into the blocks an editor is given.

    The document is split and the split proven with `tiles()`. It is then
    read whole, once, the way Turva's reader and the PDF download read it,
    and each block is handed its share of that reading, by position. The
    split is checked against the reading: every block, read alone, must give
    the same number and kinds of top-level elements as its share. Where it
    does not, the splitter and the reader disagree about where a block ends,
    and the document does not open for editing.

    The file's own site reads more syntax, so the document is read that way
    too, and divided the same way where it can be.

    A block is locked unless it is proven safe. It is `editable` only when
    all of these hold:

    - its kind is one the editor has a formatted form for;
    - it reads as exactly one top-level element;
    - it reads the same alone as inside the document, heading identifiers
      aside, because an editor only ever sees it alone;
    - the file's own site reads it exactly as Turva's reader does;
    - every part of its reading is of a type the editor can write, with
      underline and strikethrough only where the site shows them;
    - its source holds no attribute list outside code, unescaped.

    Args:
        data: The stored bytes of the document.
        site: How the file's own site reads Markdown, from
            `site_reading_at()`. The default is the widest reading.

    Returns:
        The blocks, in document order.

    Raises:
        DocumentTooLargeError: The document is too large, or has too many
            parts, to open for editing.
        DocumentIntegrityError: The document cannot be split, the split does
            not tile the file, the document is too complex to read, or the
            split disagrees with the reading.
    """
    if len(data) > MAX_SOURCE_BYTES:
        raise DocumentTooLargeError("The document is too large to open for editing.")

    split = split_blocks(data)
    tiles(data, split)
    if len(split.blocks) > MAX_BLOCKS:
        raise DocumentTooLargeError("The document has too many parts to open for editing.")

    sources = [data[block.start : block.end].decode("utf-8") for block in split.blocks]
    body = data[split.preamble_end :].decode("utf-8")
    alone = [structure_of(source, marks=site.marks, callouts=site.callouts) for source in sources]
    shares = _shares(structure_of(body, marks=site.marks, callouts=site.callouts), alone)
    if shares is None:
        raise DocumentIntegrityError(
            "Turva's reading of this document does not divide into its parts, "
            "so it cannot be opened for editing."
        )

    site_shares = _shares(
        site_structure_of(body, site), [site_structure_of(source, site) for source in sources]
    )

    return tuple(
        OpenBlock(
            id=block.id,
            kind=block.kind,
            start=block.start,
            end=block.end,
            text=source,
            sha256=hashlib.sha256(data[block.start : block.end]).hexdigest(),
            structure=shares[block.id],
            site_structure=None if site_shares is None else site_shares[block.id],
            editable=_is_editable(
                block.kind,
                data[block.start : block.end],
                alone[block.id],
                shares[block.id],
                None if site_shares is None else site_shares[block.id],
                marks=site.marks,
            ),
        )
        for block, source in zip(split.blocks, sources, strict=True)
    )


def shown_source(source: str, site: SiteReading | None) -> str:
    """The Markdown a page and the PDF read, with every locked part as raw text.

    Turva draws only what a person can edit, and never draws a locked part:
    it shows only its raw text. So each part an editor would lock, as
    `open_blocks()` judges it, is written here as a code sample holding its
    source, which every reader shows as it is. The parts a person can edit
    are left exactly as they are, so they are read in place, with the rest
    of the document round them.

    A document that cannot be opened in parts, or whose site Turva cannot
    read, opens locked whole, so the whole of it is shown as raw text.

    Args:
        source: The Markdown, already read within Turva's bounds.
        site: How the file's own site reads Markdown, from
            `site_reading_at()`, or None when Turva cannot tell.

    Returns:
        The Markdown to read in place of *source*.
    """
    data = source.encode("utf-8")

    try:
        if site is None:
            raise DocumentIntegrityError("Turva cannot tell how the file's own site reads it.")
        locked = [block for block in open_blocks(data, site=site) if not block.editable]
    except DocumentIntegrityError:
        return _whole_as_raw_text(data)

    for block in reversed(locked):
        data = data[: block.start] + _as_raw_text(block.text).encode("utf-8") + data[block.end :]

    return data.decode("utf-8")


def _whole_as_raw_text(data: bytes) -> str:
    """The whole of a document, after its preamble, as one code sample."""
    try:
        preamble_end = split_blocks(data).preamble_end
    except DocumentIntegrityError:
        preamble_end = 0

    body = data[preamble_end:].decode("utf-8", errors="replace")
    if not body.strip():
        return data.decode("utf-8", errors="replace")

    return data[:preamble_end].decode("utf-8", errors="replace") + _as_raw_text(body) + "\n"


def _as_raw_text(text: str) -> str:
    """*text* as a fenced code sample, fenced longer than any run of backticks in it."""
    longest = max((len(run) for run in re.findall(r"`+", text)), default=0)
    fence = "`" * max(3, longest + 1)
    lines = "\n".join(text.splitlines())

    return f"{fence}\n{lines}\n{fence}"


def _shares(whole: list[dict], alone: Sequence[list[dict]]) -> list[list[dict]] | None:
    """Divide a reading of a whole document among its blocks, by position.

    Each block takes as many top-level elements as it gives when read alone.
    The division holds only when every block's share has the same kinds of
    element as the block read alone, and nothing is left over. Otherwise the
    reader and the splitter disagree about where a block ends, and there is
    no division: None.
    """
    shares: list[list[dict]] = []
    cursor = 0

    for nodes in alone:
        share = whole[cursor : cursor + len(nodes)]
        if _top_level(share) != _top_level(nodes):
            return None
        shares.append(share)
        cursor += len(nodes)

    return shares if cursor == len(whole) else None


def same_reading(
    base: bytes,
    result: bytes,
    kept: Mapping[int, int],
    *,
    before: Sequence[OpenBlock] | None = None,
    after: Sequence[OpenBlock] | None = None,
) -> list[int]:
    """Name each kept block that reads differently in a spliced result.

    A kept block can keep every byte and still read differently, because of
    a change somewhere else: a link definition set above an older one takes
    over its links, a renamed heading renumbers the identifiers of later
    ones, a new list joins the list beside it, and a line with no blank
    line before it is drawn into the paragraph above. A check on one block
    alone sees none of these. This reads both documents whole and compares
    each kept block's share, heading identifiers included, and exactly
    inside code. It does so twice: as Turva's reader reads them, and as the
    file's own site does, where that reading divides into blocks.

    Args:
        base: The stored bytes the save was made against.
        result: The bytes the save would store.
        kept: For each kept block, by its id in `base`, the offset its
            first byte has in `result`, as `place()` reports it.
        before: `open_blocks(base)`, where the caller has already read it,
            so a large document is not read twice under the save's lock.
        after: `open_blocks(result)`, likewise.

    Returns:
        The ids of the kept blocks whose reading differs, in order. Empty
        when every kept block reads as it did.

    Raises:
        DocumentIntegrityError: `base` cannot be opened, or a kept id is
            not a block of it.
    """
    if before is None:
        before = open_blocks(base)
    if any(not 0 <= kept_id < len(before) for kept_id in kept):
        raise DocumentIntegrityError("A save names a part of the document that does not exist.")
    if result == base:
        # The same bytes are read the same way, even where the site's
        # reading cannot be divided into blocks.
        return []

    try:
        by_start = {block.start: block for block in after or open_blocks(result)}
    except DocumentIntegrityError:
        # The result cannot be divided into blocks the site agrees with, so
        # no kept block can be shown to read as it did.
        return sorted(kept)

    differing: list[int] = []

    for kept_id in sorted(kept):
        was = before[kept_id]
        now = by_start.get(kept[kept_id])
        if (
            now is None
            or now.sha256 != was.sha256
            or now.structure != was.structure
            or now.site_structure != was.site_structure
            # A reading the site cannot divide proves nothing about one block.
            or now.site_structure is None
            or was.site_structure is None
        ):
            differing.append(kept_id)

    return differing


def _top_level(nodes: Sequence[dict]) -> list[tuple[str, str | None]]:
    return [(node["type"], node.get("tag")) for node in nodes]


def _is_editable(
    kind: BlockKind,
    source: bytes,
    alone: list[dict],
    share: list[dict],
    site_share: list[dict] | None,
    *,
    marks: bool,
) -> bool:
    if kind in LOCKED_KINDS or len(share) != 1 or _holds_attribute_list(kind, source):
        return False
    if _without_identifiers(alone) != _without_identifiers(share):
        return False
    if site_share is None or _without_identifiers(site_share) != _without_identifiers(share):
        return False

    return _types(share) <= (EDITOR_TYPES | MARK_TYPES if marks else EDITOR_TYPES)


def _without_identifiers(nodes: object) -> object:
    """A reading with every heading's identifier taken out.

    An identifier depends on the headings above it, so a block read alone
    and the same block read inside its document can differ in nothing else.
    """
    if isinstance(nodes, list):
        return [_without_identifiers(node) for node in nodes]
    if isinstance(nodes, dict):
        return {
            key: _without_identifiers(value)
            for key, value in nodes.items()
            if not (key == "id" and nodes.get("type") == "heading")
        }

    return nodes


def _types(nodes: object) -> set[str]:
    """Every node type in a reading, at any depth.

    Underlined and struck words, which the reading keeps as plain elements,
    are named by `MARK_TAGS`.
    """
    if isinstance(nodes, list):
        return set().union(*(_types(node) for node in nodes))
    if isinstance(nodes, dict):
        found = {str(nodes["type"])} if "type" in nodes else set()
        if nodes.get("type") == "element" and nodes.get("attrs") == {}:
            found = {MARK_TAGS.get(str(nodes.get("tag")), "element")}
        return found.union(*(_types(value) for value in nodes.values()))

    return set()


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


def block_hashes(data: bytes) -> list[str]:
    """The SHA-256 hash of each block's bytes, as `open_blocks()` gives it.

    Only the split, proven with `tiles()`, and no reading: enough to tell
    which blocks two versions share, and cheap enough to do for every
    version in a document's history.

    Raises:
        DocumentIntegrityError: The document is too large, or cannot be split.
    """
    if len(data) > MAX_SOURCE_BYTES:
        raise DocumentIntegrityError("The document is too large to compare.")

    split = split_blocks(data)
    tiles(data, split)

    return [hashlib.sha256(data[block.start : block.end]).hexdigest() for block in split.blocks]


#: The most comparisons `align_blocks()` makes once the shared start and end
#: are set aside: two documents of a thousand changed blocks each.
MAX_ALIGNMENT = 1_000_000


def align_blocks(before: Sequence[str], after: Sequence[str]) -> list[tuple[int, int]]:
    """Pair the blocks two versions share, by their hashes, in order.

    A block's position is its id, so a part added at the top renumbers
    every part below it: blocks are matched by what they hold, never by
    their number. The pairs are a longest common run of equal hashes, so as
    many blocks as possible count as unchanged, and none is paired out of
    order.

    The browser's comparison, in `conflict.ts`, follows the same steps, so
    the two never disagree about which part is which. First, blocks equal
    at the start, then at the end, are paired. Between them, where more than
    one longest run exists, the walk from the start takes a match when it is
    part of a longest run, and otherwise skips a block of `before` before
    one of `after`.

    Args:
        before: The block hashes of the earlier version, in order.
        after: The block hashes of the later version, in order.

    Returns:
        `(index in before, index in after)` for each shared block, in order.

    Raises:
        DocumentIntegrityError: Too much changed between the two to compare.
    """
    head = 0
    while head < len(before) and head < len(after) and before[head] == after[head]:
        head += 1

    tail = 0
    while (
        tail < len(before) - head
        and tail < len(after) - head
        and before[-1 - tail] == after[-1 - tail]
    ):
        tail += 1

    middle_before = before[head : len(before) - tail]
    middle_after = after[head : len(after) - tail]
    if len(middle_before) * len(middle_after) > MAX_ALIGNMENT:
        raise DocumentIntegrityError("Too much of the document changed to compare its parts.")

    pairs = [(index, index) for index in range(head)]
    pairs += [(i + head, j + head) for i, j in _longest_run(middle_before, middle_after)]
    pairs += [(len(before) - tail + k, len(after) - tail + k) for k in range(tail)]

    return pairs


def _longest_run(before: Sequence[str], after: Sequence[str]) -> list[tuple[int, int]]:
    """A longest common run of two lists, chosen as `align_blocks()` says."""
    rows, columns = len(before), len(after)
    # longest[i][j]: the length of a longest common run of before[i:] and after[j:].
    longest = [[0] * (columns + 1) for _ in range(rows + 1)]
    for i in range(rows - 1, -1, -1):
        for j in range(columns - 1, -1, -1):
            if before[i] == after[j]:
                longest[i][j] = longest[i + 1][j + 1] + 1
            else:
                longest[i][j] = max(longest[i + 1][j], longest[i][j + 1])

    pairs: list[tuple[int, int]] = []
    i = j = 0
    while i < rows and j < columns:
        if before[i] == after[j] and longest[i][j] == longest[i + 1][j + 1] + 1:
            pairs.append((i, j))
            i += 1
            j += 1
        elif longest[i + 1][j] >= longest[i][j + 1]:
            i += 1
        else:
            j += 1

    return pairs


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

    Front matter is what the PDF build reads as a page's settings: a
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

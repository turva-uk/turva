"""Checking a save of a safety document before anything is written.

A save names the blocks a person left alone and sends the ones they
changed. The server builds the new document itself, from its own stored
copy, with `place()`: a kept block comes from Git by its id, never from the
browser. Then it checks the result, and refuses the whole save, with
nothing written, on the first thing it cannot prove. The guarantee has two
parts, and each check serves one:

- **Nothing the person left alone is altered.** A kept block keeps every
  byte, comes back as the same block when the result is split again, and
  reads exactly as it did, in Turva and on the file's own site.
- **What they changed is stored as they meant it.** A changed formatted
  block reads, inside the whole document, as what the editor showed them.
  A block written with "Edit Markdown" is stored as the characters typed.

A changed block also may not hold anything Turva will not display, or
gain a character nobody can see. See ADR 0014.

This module imports no web framework.
"""

from __future__ import annotations

from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from urllib.parse import urlsplit

from app.safetyfiles.blocks import (
    MARK_TAGS,
    Kept,
    OpenBlock,
    Spliced,
    Written,
    new_invisible_characters,
    open_blocks,
    place,
    same_reading,
    shown_source,
    split_blocks,
    tiles,
)
from app.safetyfiles.documents import (
    DEFAULT_SITE,
    MAX_SOURCE_BYTES,
    SiteReading,
    _TooComplex,
    _UnrepresentedFormatting,
    render_document,
)
from app.safetyfiles.normal_form import shows_the_same
from safety_file.errors import DocumentIntegrityError


@dataclass(frozen=True)
class KeptPart:
    """A part of a save: a stored block the person left alone.

    Attributes:
        id: The block's id in the document as opened.
        sha256: The hash of the bytes the person had in front of them.
        structure: What the editor showed, in normal form, for a block it
            showed formatted. None for a locked block.
    """

    id: int
    sha256: str
    structure: list | None = None


@dataclass(frozen=True)
class WrittenPart:
    """A part of a save: a block the person changed or added.

    Attributes:
        text: Its Markdown.
        structure: What the editor showed, in normal form. None only for a
            block written with "Edit Markdown", which has no formatted view.
        markdown: Whether it was written with "Edit Markdown".
    """

    text: str
    structure: list | None = None
    markdown: bool = False


Part = KeptPart | WrittenPart


class SaveRefused(DocumentIntegrityError):
    """A save Turva cannot prove keeps the document as written. Nothing was saved.

    `entries` are the positions, in the save, of the parts concerned, so a
    caller can point the person at them. Empty when the problem is the
    document as a whole.
    """

    def __init__(self, message: str, *, entries: Sequence[int] = ()) -> None:
        self.entries = tuple(entries)
        super().__init__(message)


#: What a changed block may not hold, by node type, named for a person.
_NOT_DISPLAYED = {
    "image": "an image",
    "element": "HTML",
    "raw": "HTML",
}


def checked_save(
    base: bytes, parts: Sequence[Part], *, source_path: str, site: SiteReading = DEFAULT_SITE
) -> bytes:
    """Build a document's new bytes from a save, and prove them safe to store.

    Args:
        base: The stored bytes the save was made against.
        parts: The save, in document order.
        source_path: The document's path inside `docs/`, as Turva's reader
            resolves links against it.
        site: How the file's own site reads Markdown, from
            `site_reading_at()`. The default is the widest reading.

    Returns:
        The bytes to store. Equal to `base` when nothing changed.

    Raises:
        SaveRefused: Anything could not be proven. The message says what,
            for the person, and starts "Nothing was saved."
    """
    try:
        opened = open_blocks(base, site=site)
    except DocumentIntegrityError as error:
        raise SaveRefused(
            "Nothing was saved. Turva cannot divide the stored document into parts it can "
            "check, so it cannot be changed here."
        ) from error

    _check_parts(opened, parts)

    split = split_blocks(base)
    spliced = place(
        base,
        split,
        [Kept(part.id) if isinstance(part, KeptPart) else Written(part.text) for part in parts],
    )
    if spliced.data == base:
        return base

    _check_site_divides(opened)
    _check_invisible(opened, spliced, parts)
    _check_size(spliced.data)
    written_at = _check_split_again(opened, spliced, parts)
    after = _open_result(spliced.data, written_at, site)
    _check_site_divides(after)
    _check_written(after, parts, written_at, marks=site.marks)
    _check_kept_readings(base, spliced, parts, before=opened, after=after)
    _check_display(spliced.data, source_path, site=site)

    return spliced.data


def _check_parts(opened: Sequence[OpenBlock], parts: Sequence[Part]) -> None:
    """Check each part on its own, before the document is built."""
    previous = -1

    for position, part in enumerate(parts):
        if isinstance(part, KeptPart):
            if not 0 <= part.id < len(opened):
                raise SaveRefused(
                    "Nothing was saved. The save names a part of the document that does not exist.",
                    entries=[position],
                )
            if part.id <= previous:
                raise SaveRefused(
                    "Nothing was saved. The save names parts of the document twice or out of "
                    "order.",
                    entries=[position],
                )
            previous = part.id

            stored = opened[part.id]
            if part.sha256 != stored.sha256:
                raise SaveRefused(
                    "Nothing was saved. A part you left alone is not the part stored at that "
                    "place, so Turva cannot be sure it would keep it.",
                    entries=[position],
                )
            if part.structure is not None and not shows_the_same(part.structure, stored.structure):
                raise SaveRefused(
                    "Nothing was saved. A part sent as unchanged does not show what is stored, "
                    "so an edit to it may have been missed.",
                    entries=[position],
                )
            continue

        _check_written_text(part, position)


def site_reads_whole(what: str) -> str:
    """Why text the site reads as a whole cannot be changed, naming what it is.

    Shared with `editing_parts()`, which says so before a person starts
    editing.

    Args:
        what: What the text is, as a person would name it, such as "document".
    """
    return (
        f"This {what} is arranged as a whole, for example with its footnotes gathered at the "
        "end of the page, so Turva cannot check that the parts you did not edit would still "
        "read as they did."
    )


#: Why a document the site reads as a whole cannot be changed.
SITE_READS_WHOLE = site_reads_whole("document")

#: Why nothing in a safety file can be changed when its website settings are
#: not ones Turva knows. Shared with the API, which says so before editing.
SITE_SETTINGS_UNKNOWN = "This safety file's settings read documents in a way Turva cannot check"


def _check_site_divides(blocks: Sequence[OpenBlock]) -> None:
    """Refuse a change to a document whose site reading cannot be divided.

    Each kept part's site reading is then unknown, so nothing can prove a
    change elsewhere leaves it alone: deleting a footnote's text, or adding
    an abbreviation, changes a kept part on the site and nowhere else.
    """
    if any(block.site_structure is None for block in blocks):
        raise SaveRefused(f"Nothing was saved. {SITE_READS_WHOLE}")


def _check_written_text(part: WrittenPart, position: int) -> None:
    if part.markdown == (part.structure is not None):
        raise SaveRefused(
            "Nothing was saved. A changed part must say what it shows, unless it was written "
            "as Markdown.",
            entries=[position],
        )
    if not part.text.strip():
        raise SaveRefused("Nothing was saved. A changed part has no text.", entries=[position])
    if "\0" in part.text:
        raise SaveRefused(
            "Nothing was saved. A changed part holds a character that cannot be stored.",
            entries=[position],
        )
    try:
        part.text.encode("utf-8")
    except UnicodeEncodeError as error:
        raise SaveRefused(
            "Nothing was saved. A changed part holds a character that cannot be stored.",
            entries=[position],
        ) from error


def _check_invisible(opened: Sequence[OpenBlock], spliced: Spliced, parts: Sequence[Part]) -> None:
    """Refuse a changed part that gains a character nobody can see.

    A zero-width space or a text-direction mark could hide a change from a
    reviewer. One the stored part already held is left alone.
    """
    for (position, part), replaced in zip(_written(parts), spliced.replaced, strict=True):
        before = "" if replaced is None else opened[replaced].text
        gained = new_invisible_characters(before, part.text)
        if gained:
            raise SaveRefused(
                "Nothing was saved. A part you changed holds a character nobody can see: "
                f"{', '.join(gained)}. Take it out and save again.",
                entries=[position],
            )


def _check_size(data: bytes) -> None:
    if len(data) > MAX_SOURCE_BYTES:
        raise SaveRefused(
            "Nothing was saved. The document would be larger than Turva can show and check."
        )


def _written(parts: Sequence[Part]) -> list[tuple[int, WrittenPart]]:
    """Each changed part, with its position in the save."""
    return [
        (position, part) for position, part in enumerate(parts) if isinstance(part, WrittenPart)
    ]


def _check_split_again(
    opened: Sequence[OpenBlock], spliced: Spliced, parts: Sequence[Part]
) -> dict[int, range]:
    """Split the result again, and prove every part came back where it was put.

    Two blocks that each read correctly alone can merge when joined: two
    quotes in a row are one quote to the file's readers, and so are two
    lists. Splitting the result again finds it, because the merged block
    then starts or ends somewhere no part does.

    Returns:
        For each written part, by its position in the save, the indexes of
        the blocks it became in the result.
    """
    data = spliced.data
    split = split_blocks(data)
    tiles(data, split)
    index_at = {block.start: index for index, block in enumerate(split.blocks)}
    kept = 0
    written_at: dict[int, range] = {}

    for position, part in enumerate(parts):
        if not isinstance(part, KeptPart):
            continue

        stored = opened[part.id]
        index = index_at.get(spliced.kept[part.id])
        came_back = index is not None and (
            split.blocks[index].end - split.blocks[index].start == stored.end - stored.start
            and split.blocks[index].kind == stored.kind
        )
        if not came_back:
            raise SaveRefused(
                "Nothing was saved. A part you left alone would join the part next to it, "
                "and change how both read.",
                entries=[position],
            )
        kept += 1

    for (position, _part), (start, end) in zip(_written(parts), spliced.written, strict=True):
        first = index_at.get(start)
        last = next((index for index, block in enumerate(split.blocks) if block.end == end), None)
        if first is None or last is None or last < first or split.blocks[last].start < start:
            raise SaveRefused(
                "Nothing was saved. A part you changed would run into the part next to it, "
                "and change how both read.",
                entries=[position],
            )
        written_at[position] = range(first, last + 1)

    covered = kept + sum(len(blocks) for blocks in written_at.values())
    if covered != len(split.blocks):
        raise SaveRefused(
            "Nothing was saved. The changed document does not divide into the parts you saved."
        )

    return written_at


def _open_result(
    data: bytes, written_at: dict[int, range], site: SiteReading
) -> tuple[OpenBlock, ...]:
    try:
        return open_blocks(data, site=site)
    except DocumentIntegrityError as error:
        raise SaveRefused(
            "Nothing was saved. Turva could not divide the changed document into parts, "
            "so it cannot check it.",
            entries=sorted(written_at),
        ) from error


def _check_written(
    after: Sequence[OpenBlock],
    parts: Sequence[Part],
    written_at: dict[int, range],
    *,
    marks: bool,
) -> None:
    """Prove each changed part shows what the person saw, and nothing Turva hides."""
    for position, part in _written(parts):
        blocks = [after[index] for index in written_at[position]]
        reading = [node for block in blocks for node in block.structure]
        site_reading = [node for block in blocks for node in block.site_structure or []]

        if not part.markdown and not (
            shows_the_same(part.structure, reading) and shows_the_same(part.structure, site_reading)
        ):
            raise SaveRefused(
                "Nothing was saved. A part you changed would not be shown everywhere as you "
                "see it.",
                entries=[position],
            )

        hidden = _not_displayed(reading, marks=marks) or _not_displayed(site_reading, marks=marks)
        if hidden:
            raise SaveRefused(
                f"Nothing was saved. A part you changed holds {hidden}, which Turva does not "
                "show. Take it out and save again.",
                entries=[position],
            )


def _not_displayed(reading: object, *, marks: bool) -> str | None:
    """Name the first thing in a reading that Turva will not display, if any.

    Underlined and struck words are displayed where the file's own site
    shows them (`marks`), and are HTML anywhere else.
    """
    for node in _walk(reading):
        kind = node.get("type")
        if marks and kind == "element" and node.get("attrs") == {}:
            if node.get("tag") in MARK_TAGS:
                continue
        if kind in _NOT_DISPLAYED:
            return _NOT_DISPLAYED[str(kind)]
        if kind == "link" and not _is_followed(node.get("href")):
            return "a link to an address Turva does not follow"

    return None


def _walk(value: object) -> Iterator[dict]:
    """Every node in a reading, at any depth, wherever it is held."""
    if isinstance(value, list):
        for inner in value:
            yield from _walk(inner)
    elif isinstance(value, dict):
        if "type" in value:
            yield value
        for inner in value.values():
            yield from _walk(inner)


def _is_followed(href: object) -> bool:
    """Whether Turva's reader shows a link to this address as a link.

    The same rules as the reader's own: a web address with a host, an email
    address, a place in the page, or a path to a page of the safety file
    with no query. Any other scheme, such as `javascript:` or `data:`, is not.
    """
    if not isinstance(href, str) or not href.strip():
        return False

    href = href.strip()
    try:
        parsed = urlsplit(href)
    except ValueError:
        return False

    if href.startswith("#"):
        return True
    if parsed.scheme in {"http", "https"}:
        return bool(parsed.netloc)
    if parsed.scheme == "mailto":
        return True

    return not (parsed.scheme or parsed.netloc or parsed.query)


def _check_kept_readings(
    base: bytes,
    spliced: Spliced,
    parts: Sequence[Part],
    *,
    before: Sequence[OpenBlock],
    after: Sequence[OpenBlock],
) -> None:
    """Prove no part left alone reads differently because of a change beside it."""
    differing = set(same_reading(base, spliced.data, spliced.kept, before=before, after=after))
    if not differing:
        return

    raise SaveRefused(
        "Nothing was saved. Your change would alter how a part you did not edit reads, "
        "such as where its links go or how its headings are numbered.",
        entries=[
            position
            for position, part in enumerate(parts)
            if isinstance(part, KeptPart) and part.id in differing
        ],
    )


def _check_display(data: bytes, source_path: str, *, site: SiteReading) -> None:
    """Prove the page can draw the saved document, as `shown_reading()` will.

    A page shows each locked part as its raw text, so the check reads the
    same Markdown the page does, from `shown_source()`.
    """
    try:
        render_document(
            shown_source(data.decode("utf-8"), site),
            source_path,
            marks=site.marks,
            callouts=site.callouts,
        )
    except (_UnrepresentedFormatting, _TooComplex, RecursionError) as error:
        raise SaveRefused(
            "Nothing was saved. Turva could not display the changed document faithfully."
        ) from error

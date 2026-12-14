"""Opening text for an editor, part by part: a safety document or a narrative.

An editor is sent the parts the server divided the text into, each with
its source, its hash and the server's reading of it, so a later save can
name the parts it left alone. Text that cannot be divided safely is not
opened at all, and the reason is said before anybody starts editing.

This module imports no web framework.
"""

from __future__ import annotations

from typing import Literal

from app.safetyfiles.blocks import open_blocks
from app.safetyfiles.document_saves import SITE_SETTINGS_UNKNOWN, site_reads_whole
from app.safetyfiles.documents import SiteReading
from safety_file.errors import DocumentIntegrityError, DocumentTooLargeError

#: What is being opened, as a person would name it.
EditedText = Literal["document", "narrative"]


def editing_parts(
    source: str, site: SiteReading | None, *, what: EditedText
) -> tuple[list[dict] | None, str | None]:
    """The parts an editor works on, or why the text cannot be edited.

    Give them only to someone who may edit, because a part holds the
    source, including anything the pages hide.

    Args:
        source: The text as stored.
        site: How the file's own site reads Markdown at the version the
            text was read from, or None when Turva does not know.
        what: Whether the text is a document or a narrative, for the
            reasons a person reads.

    Returns:
        The parts, and None; or None, and the reason the text cannot be
        edited here.
    """
    if site is None:
        return None, (
            f"{SITE_SETTINGS_UNKNOWN}, so it cannot be edited here. Ask an administrator to "
            "look at the safety file."
        )

    try:
        opened = open_blocks(source.encode("utf-8"), site=site)
    except DocumentTooLargeError:
        named = "file" if what == "document" else what
        return None, (
            f"This {named} is too large for Turva to open. Ask an administrator to look at the "
            "safety file."
        )
    except DocumentIntegrityError:
        return None, (
            f"Turva cannot divide this {what} into parts it can check, so it cannot be edited "
            "here. Ask an administrator to look at the safety file."
        )

    if any(block.site_structure is None for block in opened):
        return None, f"{site_reads_whole(what)} So it cannot be edited here."

    parts = [
        {
            "id": block.id,
            "kind": str(block.kind),
            "text": block.text,
            "sha256": block.sha256,
            "structure": block.structure,
            "editable": block.editable,
        }
        for block in opened
    ]

    return parts, None

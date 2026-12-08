"""The supplier's original document, kept in the safety file's Git history.

ADR 0011 commits each supplier document beside its record, as
`sources/SRC-00N/original.docx` or `original.pdf`, so the safety file holds
its own evidence and a clone of it is complete. `source.yaml` records the
document's SHA-256, and layout rule 9 checks the committed bytes against it,
so a changed original is never shown or read. It replaces ADR 0009's private
original store outside Git.
"""

from __future__ import annotations

import hashlib

from .models import MEDIA_TYPES

#: The file name an original is committed under, by its media type.
ORIGINAL_NAMES: dict[str, str] = {
    MEDIA_TYPES[0]: "original.docx",
    "application/pdf": "original.pdf",
}


def sha256_of(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def original_name(media_type: str) -> str:
    """The file name an original of `media_type` is committed under."""
    return ORIGINAL_NAMES[media_type]

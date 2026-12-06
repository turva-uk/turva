"""Supplier DCB0129 input, stored as `specifications/supplier-input-storage.md` sets out.

A supplier's document itself is never stored in Git: a source records only its
checksum and what the document says about itself. The hazard rows read from it
are kept, word for word, as candidates and unreadable items, and the CSO's
decisions about them are appended one at a time. See ADR 0009.

No framework imports, as for the rest of the storage layer.
"""

from .intake import DEFAULT_MAX_BYTES, detect_media_type
from .models import (
    DECISIONS,
    EXTRACTION_FIELDS,
    SOURCE_STATUSES,
    UNREADABLE_REASONS,
    Candidate,
    Extraction,
    ReviewEntry,
    Source,
    Unreadable,
    effective_decisions,
    parse_reviews,
)
from .store import FolderOriginalStore, OriginalStore, sha256_of

__all__ = [
    "DECISIONS",
    "DEFAULT_MAX_BYTES",
    "EXTRACTION_FIELDS",
    "SOURCE_STATUSES",
    "UNREADABLE_REASONS",
    "Candidate",
    "Extraction",
    "FolderOriginalStore",
    "OriginalStore",
    "ReviewEntry",
    "Source",
    "Unreadable",
    "detect_media_type",
    "effective_decisions",
    "parse_reviews",
    "sha256_of",
]

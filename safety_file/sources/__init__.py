"""Supplier DCB0129 input, stored as `specifications/supplier-input-storage.md` sets out.

A supplier's document is committed beside its record, which holds its checksum
and what the document says about itself. The hazard rows read from it are
kept, word for word, as candidates and unreadable items, and the CSO's
decisions about them are appended one at a time. See ADR 0011.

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
from .originals import ORIGINAL_NAMES, original_name, sha256_of

__all__ = [
    "DECISIONS",
    "DEFAULT_MAX_BYTES",
    "EXTRACTION_FIELDS",
    "ORIGINAL_NAMES",
    "SOURCE_STATUSES",
    "UNREADABLE_REASONS",
    "Candidate",
    "Extraction",
    "ReviewEntry",
    "Source",
    "Unreadable",
    "detect_media_type",
    "effective_decisions",
    "original_name",
    "parse_reviews",
    "sha256_of",
]

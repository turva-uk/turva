"""Supplier DCB0129 input, stored as `specifications/supplier-input-storage.md` sets out.

A supplier's document itself is never stored in Git: a source records only its
checksum and what the document says about itself. The hazard rows read from it
are kept, word for word, as candidates and unreadable items, and the CSO's
decisions about them are appended one at a time. See ADR 0009.

No framework imports, as for the rest of the storage layer.
"""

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

__all__ = [
    "DECISIONS",
    "EXTRACTION_FIELDS",
    "SOURCE_STATUSES",
    "UNREADABLE_REASONS",
    "Candidate",
    "Extraction",
    "ReviewEntry",
    "Source",
    "Unreadable",
    "effective_decisions",
    "parse_reviews",
]

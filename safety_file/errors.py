"""Exceptions raised by the safety file layer.

All of them derive from `SafetyFileError`, so a caller can catch the whole
category at a boundary without catching unrelated failures.
"""

from __future__ import annotations


class SafetyFileError(Exception):
    """Base class for every error raised by this package."""


class InvalidRiskScore(SafetyFileError):
    """A severity or likelihood value is not an integer in 1-5."""


class ValidationError(SafetyFileError):
    """A safety artefact violates a rule in specifications/safety-file-layout.md."""


class FrontmatterError(SafetyFileError):
    """A Markdown file's YAML frontmatter is missing or malformed."""


class GitError(SafetyFileError):
    """A Git command failed."""

    def __init__(self, command: list[str], returncode: int, stderr: str) -> None:
        self.command = command
        self.returncode = returncode
        self.stderr = stderr
        super().__init__(
            f"git {' '.join(command)} failed with exit code {returncode}: {stderr.strip()}"
        )


class SchemaVersionError(SafetyFileError):
    """The safety file's schema version is not one this code understands."""


class NotASafetyFileError(SafetyFileError):
    """The path is not a Turva safety file repository."""


class RepositoryBusyError(SafetyFileError):
    """Another process holds the safety file's advisory lock."""


class StaleVersionError(SafetyFileError):
    """The evidence changed after a caller read it; never overwrite it silently."""


class DirtyRepositoryError(SafetyFileError):
    """Uncommitted changes need inspection before any new attributable save."""


class DocumentIntegrityError(SafetyFileError):
    """A document cannot be opened or saved with proof that nothing else changes.

    Raised when the pieces of a document do not add up to the stored file,
    when a save would alter something the person did not change, or when
    what was committed is not what was meant to be written. The caller
    refuses, loudly, and never saves or shows a guess.

    The name carries "Document" so it is not taken for a database error of
    nearly the same name.
    """


class DocumentTooLargeError(DocumentIntegrityError):
    """A document is too large, or has too many parts, to open for editing.

    Kept apart from other integrity failures so the person can be told the
    real reason, rather than that Turva cannot divide the document.
    """


class DocumentReadBackError(DocumentIntegrityError):
    """A document was committed, but Git holds different text from what was meant.

    Unlike every other `DocumentIntegrityError`, something *was* saved: the
    commit exists and is left in place for an administrator, never reset. So a
    caller must not tell the person that nothing was saved. `commit` is the
    full SHA of the commit to inspect.
    """

    def __init__(self, message: str, *, commit: str) -> None:
        self.commit = commit
        super().__init__(message)


class UnreadableSourceError(SafetyFileError):
    """A committed source cannot be read as bounded text; never show part of it.

    `reason` is a stable code (`missing`, `not-a-file`, `too-large`,
    `not-text`) so a caller can say honestly why nothing is shown.
    """

    def __init__(self, reason: str, message: str) -> None:
        self.reason = reason
        super().__init__(message)


class UnacceptableDocumentError(SafetyFileError):
    """An upload was refused before anything was written or numbered.

    `reason` is a stable code (`empty`, `too-large`, `legacy-format`,
    `macro-enabled`, `encrypted`, `malformed`, `unsupported-type`,
    `active-content`, `malware-found`, `scan-unavailable`) so a caller can
    say plainly why the document was refused.
    """

    def __init__(self, reason: str, message: str) -> None:
        self.reason = reason
        super().__init__(message)


class ScanUnavailableError(SafetyFileError):
    """A malware scanner could not say whether a document is clean.

    The message is for the administrator's log. `stale` is set when the
    scanner answered but its signatures are too old to trust, which the
    person uploading is told, since only an administrator can fix it.
    """

    def __init__(self, message: str, *, stale: bool = False) -> None:
        self.stale = stale
        super().__init__(message)


class DuplicateSourceError(SafetyFileError):
    """The same bytes are already a source; a withdrawn one is never reinstated."""

    def __init__(self, existing: str) -> None:
        self.existing = existing
        super().__init__(
            f"This document is already {existing}: its checksum matches. Nothing was written."
        )


class SupplierClashError(SafetyFileError):
    """Another source states the same supplier reference and version, with other bytes."""

    def __init__(self, existing: list[str]) -> None:
        self.existing = existing
        super().__init__(
            f"{', '.join(existing)} already states this supplier reference and version, "
            "but its bytes differ. Confirm with a reason to keep both. Nothing was written."
        )


class OriginalMismatchError(SafetyFileError):
    """An original's bytes no longer match the checksum it is filed under."""


class UnknownSourceError(ValidationError):
    """No supplier source has that identifier in this safety file."""


class UnknownSupplierItemError(UnknownSourceError):
    """The source has no such reading, or the reading no such item."""


class RefusedDownloadError(SafetyFileError):
    """A stored original was not given out, because its rescan was not clean.

    `reason` is `malware-found` or `scan-unavailable`, as for an upload.
    """

    def __init__(self, reason: str, message: str) -> None:
        self.reason = reason
        super().__init__(message)

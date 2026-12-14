"""The checks every supplier upload passes before it is stored (ADR 0013).

`check_upload` runs the refusals in `intake`, then the malware scan, and
hands back a `CheckedUpload`, the only thing `add_source` stores. A caller
runs it before taking any lock, so a slow scan never holds up another save
to the file (ADR 0004).

This module only says what a scanner is. The scanner itself, a ClamAV
daemon reached over a socket, lives in the application, so the storage
layer still imports no web framework and opens no socket.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Protocol

from ..errors import RefusedDownloadError, ScanUnavailableError, UnacceptableDocumentError
from .intake import DEFAULT_MAX_BYTES, detect_media_type

Verdict = Literal["clean", "infected"]


@dataclass(frozen=True)
class ScanResult:
    """What a scanner found in one document.

    Attributes:
        verdict: `clean`, or `infected` when the scanner matched a signature.
        signature: The name of the signature matched, only when infected.
        scanner: The scanner's name and version, such as `ClamAV 1.5.5`.
        signature_version: The signature database's version and date.
    """

    verdict: Verdict
    signature: str | None
    scanner: str
    signature_version: str

    def __post_init__(self) -> None:
        if (self.verdict == "infected") != bool(self.signature):
            raise ValueError("An infected result names its signature, and a clean one none.")


class MalwareScanner(Protocol):
    """Anything that can scan a document's bytes for known malware."""

    def scan(self, data: bytes) -> ScanResult:
        """Scan `data`.

        Raises:
            ScanUnavailableError: The scanner could not give an answer, for
                any reason. A scanner never answers clean unless it scanned
                the whole document.
        """
        ...


@dataclass(frozen=True)
class CheckedUpload:
    """A document that passed every check before storage.

    Made only by `check_upload`. `add_source` takes nothing else, so no
    caller can store a document that was not scanned.

    Attributes:
        data: The document's bytes, exactly as uploaded.
        media_type: What the checks found it to be, Word or PDF.
        scan: What the malware scanner found: always clean.
    """

    data: bytes
    media_type: str
    scan: ScanResult


Action = Literal["upload", "download"]

_UNAVAILABLE = {
    "upload": (
        "Turva could not check this document for malware, so it was not stored. Try again "
        "later, or tell your administrator."
    ),
    "download": (
        "Turva could not check this document for malware, so it was not downloaded. Try again "
        "later, or tell your administrator."
    ),
}
_STALE = {
    "upload": (
        "Turva could not check this document for malware, because the scanner's malware "
        "signatures are out of date, so it was not stored. Tell your administrator."
    ),
    "download": (
        "Turva could not check this document for malware, because the scanner's malware "
        "signatures are out of date, so it was not downloaded. Tell your administrator."
    ),
}


def _found(signature: str | None, action: Action) -> str:
    if action == "upload":
        return (
            f"Turva's malware scanner found {signature} in this document. Nothing was written. "
            "Ask the supplier for a clean copy."
        )

    return (
        f"Turva's malware scanner found {signature} in this supplier's original, so it was not "
        "downloaded. Do not open another copy of it. Tell your administrator."
    )


def _scan(
    scanner: MalwareScanner, data: bytes, action: Action
) -> tuple[ScanResult | None, str, str]:
    """Scan, returning the clean result, or None with the refusal's reason and message."""
    try:
        result = scanner.scan(data)
    except ScanUnavailableError as exc:
        messages = _STALE if exc.stale else _UNAVAILABLE
        return None, "scan-unavailable", messages[action]

    if result.verdict != "clean":
        return None, "malware-found", _found(result.signature, action)

    return result, "", ""


def check_upload(
    data: bytes, *, scanner: MalwareScanner, max_bytes: int = DEFAULT_MAX_BYTES
) -> CheckedUpload:
    """Run every check on an upload: the refusals first, then the malware scan.

    The refusals are cheap, so a document they refuse never reaches the
    scanner. A document the scanner finds malware in is refused, and so is
    one it cannot scan, fail closed, so nothing unscanned is ever stored.

    Raises:
        UnacceptableDocumentError: The document was refused, with a reason
            such as `macro-enabled`, `malware-found` or `scan-unavailable`.
    """
    media_type = detect_media_type(data, max_bytes=max_bytes)

    result, reason, message = _scan(scanner, data, "upload")
    if result is None:
        raise UnacceptableDocumentError(reason, message)

    return CheckedUpload(data=data, media_type=media_type, scan=result)


def check_download(data: bytes, *, scanner: MalwareScanner) -> ScanResult:
    """Rescan a stored original before it is given out, with current signatures.

    The same rules as an upload, so malware that was unknown when the
    document was uploaded is caught, and nothing is given out while the
    scanner is down or its signatures are out of date.

    Raises:
        RefusedDownloadError: The rescan was not clean, with the reason
            `malware-found` or `scan-unavailable`.
    """
    result, reason, message = _scan(scanner, data, "download")
    if result is None:
        raise RefusedDownloadError(reason, message)

    return result

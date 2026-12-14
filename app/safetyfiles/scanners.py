"""Which malware scanner checks supplier uploads, and the log of every scan.

ADR 0013. A real installation scans with `clamd`, set by `CLAMD_HOST`. A
developer's stack without the `scanner` Compose profile uses a stand-in
that flags only the EICAR test string, and only while `DEBUG` is on. The
system check below stops a production installation starting with neither.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Literal

from django.conf import settings
from django.core.checks import CheckMessage, Error, register

from safety_file.errors import ScanUnavailableError
from safety_file.sources.originals import sha256_of
from safety_file.sources.scanning import MalwareScanner, ScanResult

from .clamd import ClamdScanner

logger = logging.getLogger(__name__)

# The EICAR test file, which every scanner flags and which does no harm. It
# is put together at run time so this source file is never flagged itself.
EICAR = b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$" + b"EICAR-STANDARD-ANTIVIRUS-" + b"TEST-FILE!$H+H*"


class StandInScanner:
    """Development only: flags the EICAR test string and passes everything else."""

    def scan(self, data: bytes) -> ScanResult:
        infected = EICAR in data

        return ScanResult(
            verdict="infected" if infected else "clean",
            signature="Eicar-Test-Signature" if infected else None,
            scanner="Turva development stand-in",
            signature_version="EICAR test string only",
        )


class NoScanner:
    """No scanner is configured: every scan fails, so every upload is refused."""

    def scan(self, data: bytes) -> ScanResult:
        raise ScanUnavailableError("No malware scanner is configured: set CLAMD_HOST.")


def configured_scanner() -> MalwareScanner:
    """The scanner this installation uses: clamd, or the stand-in while `DEBUG` is on."""
    if settings.CLAMD_HOST:
        return ClamdScanner(
            host=settings.CLAMD_HOST, port=settings.CLAMD_PORT, timeout=settings.CLAMD_TIMEOUT
        )
    if settings.DEBUG:
        return StandInScanner()

    return NoScanner()


@dataclass(frozen=True)
class LoggedScanner:
    """Logs every scan for the administrator, clean or not.

    The log is the only record of a scan, as Mark Bailey decided: nothing
    about it is written to the safety file. It names the user, the safety
    file, the document's checksum, the result, any signature and the
    signature version, and never the document's bytes or its supplier text.
    """

    scanner: MalwareScanner
    user_id: object
    safety_file: str
    #: What the scan was for: an upload, a download or a rescan of a stored original.
    purpose: Literal["upload", "download", "stored original"] = "upload"

    def scan(self, data: bytes) -> ScanResult:
        checksum = sha256_of(data)

        try:
            result = self.scanner.scan(data)
        except ScanUnavailableError as exc:
            logger.warning(
                "Malware scan of %s could not run: user=%s safety_file=%s sha256=%s "
                "stale=%s reason=%s",
                self._what(),
                self.user_id,
                self.safety_file,
                checksum,
                exc.stale,
                exc,
            )
            raise

        log = logger.info if result.verdict == "clean" else logger.warning
        log(
            "Malware scan of %s: result=%s signature=%s user=%s safety_file=%s "
            "sha256=%s scanner=%s signatures=%s",
            self._what(),
            result.verdict,
            result.signature or "-",
            self.user_id,
            self.safety_file,
            checksum,
            result.scanner,
            result.signature_version,
        )

        return result

    def _what(self) -> str:
        return {"upload": "an upload", "download": "a download"}.get(
            self.purpose, "a stored original"
        )


@register()
def scanner_is_configured(app_configs: object = None, **kwargs: object) -> list[CheckMessage]:
    """Stop a production installation from starting without a scanner or its alert.

    Without `CLAMD_HOST`, every supplier upload would be refused, and the
    stand-in that development uses must never stand in for a real scanner.
    Without `SCANNER_ALERT_EMAILS`, no one would hear that the signatures
    were getting old until uploads stopped.
    """
    if settings.DEBUG:
        return []

    errors: list[CheckMessage] = []
    if not settings.CLAMD_HOST:
        errors.append(
            Error(
                "No malware scanner is configured, so every supplier upload would be refused.",
                hint="Set CLAMD_HOST to the host name of the ClamAV daemon (ADR 0013).",
                id="safetyfiles.E001",
            )
        )
    if not settings.SCANNER_ALERT_EMAILS:
        errors.append(
            Error(
                "No one would be told that the malware scanner had stopped uploads.",
                hint="Set SCANNER_ALERT_EMAILS to the addresses of the people running Turva.",
                id="safetyfiles.E002",
            )
        )

    return errors

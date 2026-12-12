"""Stand-in malware scanners for tests, so none needs a running ClamAV."""

from __future__ import annotations

from dataclasses import dataclass, field

from safety_file.errors import ScanUnavailableError
from safety_file.sources.scanning import ScanResult


@dataclass
class FakeScanner:
    """Answers every scan the same way, and records what it was given.

    With `signature`, every document is infected; with `unavailable`, every
    scan fails as a scanner that cannot answer does.
    """

    signature: str | None = None
    unavailable: str | None = None
    stale: bool = False
    scanned: list[bytes] = field(default_factory=list)

    def scan(self, data: bytes) -> ScanResult:
        self.scanned.append(data)
        if self.unavailable is not None:
            raise ScanUnavailableError(self.unavailable, stale=self.stale)

        return ScanResult(
            verdict="infected" if self.signature else "clean",
            signature=self.signature,
            scanner="Fictional scanner 1.0",
            signature_version="1 (Fri Dec 11 08:00:00 2026)",
        )


CLEAN = FakeScanner()

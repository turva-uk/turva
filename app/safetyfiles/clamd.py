"""A small client for the ClamAV daemon, `clamd`, that scans supplier uploads.

ADR 0013. It speaks clamd's own protocol over TCP with the standard
library, since the protocol is a few lines and the Python clamd packages
are no longer maintained. Every answer except a plain `OK` is treated as
not clean: `FOUND` is infected, and anything else, such as an error or a
scan that went over one of clamd's limits, means the scanner could not
answer, so the upload is refused.
"""

from __future__ import annotations

import re
import socket
import struct
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from safety_file.errors import ScanUnavailableError
from safety_file.sources.scanning import ScanResult

#: Signatures older than this are not trusted: a scan against them misses
#: recent malware while looking like a pass. Mark Bailey decided 7 days.
SIGNATURE_MAX_AGE = timedelta(days=7)

#: How much of a document goes in each piece of the stream.
CHUNK_BYTES = 64 * 1024

#: The longest answer clamd gives to anything Turva asks.
MAX_REPLY_BYTES = 4096

#: `ClamAV 1.5.5/27850/Fri Dec 11 08:24:01 2026`: the engine, then the
#: signature database's version and the date it was published.
VERSION = re.compile(r"(?P<engine>ClamAV [^/]+)/(?P<database>\d+)/(?P<published>.+)")
FOUND = re.compile(r"stream: (?P<signature>\S.{0,199}) FOUND")

#: The names clamd gives a scan that stopped at one of its limits. With
#: `AlertExceedsMax` set, it reports these rather than passing the file.
LIMITS_EXCEEDED = "Heuristics.Limits.Exceeded"


@dataclass(frozen=True)
class ClamdVersion:
    """What `clamd` says it is running.

    Attributes:
        engine: The engine's name and version, such as `ClamAV 1.5.5`.
        database: The signature database's version.
        published: When that database was published, in UTC.
    """

    engine: str
    database: str
    published: datetime

    @property
    def signature_version(self) -> str:
        return f"{self.database} ({self.published:%d %B %Y %H:%M} UTC)"


def _now() -> datetime:
    return datetime.now(UTC)


@dataclass(frozen=True)
class ClamdScanner:
    """Scans a document with `clamd` over TCP, refusing to trust stale signatures."""

    host: str
    port: int = 3310
    timeout: float = 60
    clock: Callable[[], datetime] = field(default=_now, compare=False)

    def scan(self, data: bytes) -> ScanResult:
        """Scan `data` with clamd.

        Raises:
            ScanUnavailableError: clamd could not be reached, did not answer
                in time, gave an answer other than `OK` or `FOUND`, stopped
                at one of its limits, or has signatures more than 7 days old.
        """
        version = self.version()
        age = self.clock() - version.published
        if age > SIGNATURE_MAX_AGE:
            raise ScanUnavailableError(
                f"clamd's signatures, version {version.signature_version}, are {age.days} days "
                f"old, over the {SIGNATURE_MAX_AGE.days}-day limit.",
                stale=True,
            )

        reply = self._ask(b"zINSTREAM\0", stream=data)

        return _verdict(reply, version)

    def version(self) -> ClamdVersion:
        """Ask clamd which engine and signature database it is running.

        Raises:
            ScanUnavailableError: clamd could not be reached, or reported no
                signature database.
        """
        reply = self._ask(b"zVERSION\0")
        match = VERSION.fullmatch(reply)
        if match is None:
            raise ScanUnavailableError(f"clamd reported no signature database: {reply!r}")

        try:
            published = datetime.strptime(match["published"], "%a %b %d %H:%M:%S %Y")
        except ValueError as exc:
            raise ScanUnavailableError(f"clamd gave an unreadable date: {reply!r}") from exc

        return ClamdVersion(
            engine=match["engine"],
            database=match["database"],
            published=published.replace(tzinfo=UTC),
        )

    def ping(self) -> bool:
        """Whether clamd answers at all."""
        try:
            return self._ask(b"zPING\0") == "PONG"
        except ScanUnavailableError:
            return False

    def _ask(self, command: bytes, *, stream: bytes | None = None) -> str:
        """Send one command, and the document for INSTREAM, then read the answer."""
        try:
            with socket.create_connection((self.host, self.port), timeout=self.timeout) as conn:
                conn.sendall(command)
                if stream is not None:
                    for start in range(0, len(stream), CHUNK_BYTES):
                        chunk = stream[start : start + CHUNK_BYTES]
                        conn.sendall(struct.pack("!L", len(chunk)) + chunk)
                    conn.sendall(struct.pack("!L", 0))
                reply = _read_reply(conn)
        except OSError as exc:
            # Refused, reset, timed out or the name did not resolve: all mean
            # no answer, never a clean one.
            raise ScanUnavailableError(
                f"clamd at {self.host}:{self.port} did not answer: {exc}"
            ) from exc

        return reply


def _read_reply(conn: socket.socket) -> str:
    """Read one answer, which clamd ends with a NUL byte for a `z` command."""
    reply = b""

    while not reply.endswith(b"\0"):
        piece = conn.recv(MAX_REPLY_BYTES)
        if not piece:
            break
        reply += piece
        if len(reply) > MAX_REPLY_BYTES:
            raise ScanUnavailableError("clamd's answer was longer than any it should give.")

    if not reply.endswith(b"\0"):
        raise ScanUnavailableError(f"clamd closed the connection mid-answer: {reply!r}")

    return reply[:-1].decode("utf-8", errors="replace").strip()


def _verdict(reply: str, version: ClamdVersion) -> ScanResult:
    """Clean only for a plain `OK`; infected for `FOUND`; otherwise no answer."""
    if reply == "stream: OK":
        return ScanResult(
            verdict="clean",
            signature=None,
            scanner=version.engine,
            signature_version=version.signature_version,
        )

    found = FOUND.fullmatch(reply)
    if found is None:
        raise ScanUnavailableError(f"clamd could not scan the document: {reply!r}")

    signature = found["signature"]
    if signature.startswith(LIMITS_EXCEEDED):
        raise ScanUnavailableError(
            f"clamd stopped at one of its limits, so the document was not scanned whole: "
            f"{signature}"
        )

    return ScanResult(
        verdict="infected",
        signature=signature,
        scanner=version.engine,
        signature_version=version.signature_version,
    )

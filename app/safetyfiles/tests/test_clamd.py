"""TH-012: the clamd client trusts only a plain `OK`, and never stale signatures.

Each test runs the client against a fake clamd listening on a local socket,
so no real ClamAV is needed. The fake reassembles the stream it is sent, so
the tests also prove the client sends the whole document.
"""

from __future__ import annotations

import re
import socket
import socketserver
import struct
import threading
import time
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path

import pytest
from django.conf import settings

from app.safetyfiles.clamd import CHUNK_BYTES, ClamdScanner
from safety_file.errors import ScanUnavailableError
from safety_file.sources.intake import MAX_UNPACKED_BYTES

#: The fake clamd's signatures are from 11 December 2026.
VERSION = b"ClamAV 1.5.5/27850/Fri Dec 11 08:24:01 2026"
TODAY = datetime(2026, 12, 12, 9, 0, tzinfo=UTC)

CLAMD_CONF = Path(settings.BASE_DIR) / "helm" / "turva" / "files" / "clamd.conf"


@dataclass
class FakeClamd:
    """How the fake answers: `reply` to a scan, or `hang` or `drop` instead."""

    reply: bytes = b"stream: OK"
    version: bytes = VERSION
    behaviour: str = "answer"
    received: list[bytes] = field(default_factory=list)


def _read_command(conn: socket.socket) -> bytes:
    command = b""
    while not command.endswith(b"\0"):
        piece = conn.recv(1)
        if not piece:
            break
        command += piece
    return command


def _read_stream(conn: socket.socket) -> bytes:
    def exactly(count: int) -> bytes:
        data = b""
        while len(data) < count:
            piece = conn.recv(count - len(data))
            if not piece:
                raise ConnectionError("the client stopped mid-stream")
            data += piece
        return data

    stream = b""
    while True:
        (length,) = struct.unpack("!L", exactly(4))
        if length == 0:
            return stream
        assert length <= CHUNK_BYTES
        stream += exactly(length)


@pytest.fixture
def clamd() -> Iterator[tuple[FakeClamd, ClamdScanner]]:
    fake = FakeClamd()

    class Handler(socketserver.BaseRequestHandler):
        def handle(self) -> None:
            conn: socket.socket = self.request
            command = _read_command(conn)
            if command == b"zPING\0":
                conn.sendall(b"PONG\0")
            elif command == b"zVERSION\0":
                conn.sendall(fake.version + b"\0")
            elif command == b"zINSTREAM\0":
                fake.received.append(_read_stream(conn))
                if fake.behaviour == "hang":
                    time.sleep(2)
                elif fake.behaviour == "answer":
                    conn.sendall(fake.reply + b"\0")

    server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    host, port = server.server_address[:2]

    yield fake, ClamdScanner(host=str(host), port=int(port), timeout=1, clock=lambda: TODAY)

    server.shutdown()
    server.server_close()


DOCUMENT = b"%PDF-1.7 fictional supplier document " * 5000


class TestAnswers:
    def test_ok_is_clean_and_the_whole_document_was_sent(self, clamd) -> None:
        fake, scanner = clamd

        result = scanner.scan(DOCUMENT)

        assert result.verdict == "clean"
        assert result.signature is None
        assert result.scanner == "ClamAV 1.5.5"
        assert result.signature_version == "27850 (11 December 2026 08:24 UTC)"
        assert fake.received == [DOCUMENT]
        assert len(DOCUMENT) > CHUNK_BYTES

    def test_found_is_infected_and_names_the_signature(self, clamd) -> None:
        fake, scanner = clamd
        fake.reply = b"stream: Eicar-Test-Signature FOUND"

        result = scanner.scan(DOCUMENT)

        assert result.verdict == "infected"
        assert result.signature == "Eicar-Test-Signature"

    @pytest.mark.parametrize(
        "reply",
        [
            b"INSTREAM size limit exceeded. ERROR",
            b"stream: Can't allocate memory ERROR",
            b"stream: Heuristics.Limits.Exceeded.MaxFileSize FOUND",
            b"stream: Heuristics.Limits.Exceeded.MaxScanTime FOUND",
            b"UNKNOWN COMMAND",
            b"",
        ],
    )
    def test_any_other_answer_is_never_clean(self, clamd, reply: bytes) -> None:
        fake, scanner = clamd
        fake.reply = reply

        with pytest.raises(ScanUnavailableError) as refused:
            scanner.scan(DOCUMENT)
        assert not refused.value.stale

    def test_a_scan_that_takes_too_long_is_not_clean(self, clamd) -> None:
        fake, scanner = clamd
        fake.behaviour = "hang"

        with pytest.raises(ScanUnavailableError, match="did not answer"):
            scanner.scan(DOCUMENT)

    def test_a_dropped_connection_is_not_clean(self, clamd) -> None:
        fake, scanner = clamd
        fake.behaviour = "drop"

        with pytest.raises(ScanUnavailableError, match="closed the connection"):
            scanner.scan(DOCUMENT)

    def test_no_scanner_listening_is_not_clean(self) -> None:
        with socket.socket() as unused:
            unused.bind(("127.0.0.1", 0))
            port = unused.getsockname()[1]
        scanner = ClamdScanner(host="127.0.0.1", port=port, timeout=1)

        with pytest.raises(ScanUnavailableError, match="did not answer"):
            scanner.scan(DOCUMENT)
        assert scanner.ping() is False


class TestSignatureAge:
    def test_signatures_seven_days_old_are_still_used(self, clamd) -> None:
        fake, scanner = clamd
        fake.version = b"ClamAV 1.5.5/27850/Sat Dec  5 09:30:00 2026"

        assert scanner.scan(DOCUMENT).verdict == "clean"

    def test_signatures_over_seven_days_old_refuse_the_scan(self, clamd) -> None:
        fake, scanner = clamd
        fake.version = b"ClamAV 1.5.5/27840/Sat Dec  5 08:00:00 2026"

        with pytest.raises(ScanUnavailableError) as refused:
            scanner.scan(DOCUMENT)

        assert refused.value.stale
        assert fake.received == []

    @pytest.mark.parametrize(
        "version", [b"ClamAV 1.5.5", b"ClamAV 1.5.5/27850/not a date", b"COMMAND READ TIMED OUT"]
    )
    def test_no_readable_signature_date_refuses_the_scan(self, clamd, version: bytes) -> None:
        fake, scanner = clamd
        fake.version = version

        with pytest.raises(ScanUnavailableError):
            scanner.scan(DOCUMENT)
        assert fake.received == []

    def test_version_and_ping_report_the_running_scanner(self, clamd) -> None:
        _, scanner = clamd

        version = scanner.version()

        assert scanner.ping() is True
        assert version.database == "27850"
        assert version.published == datetime(2026, 12, 11, 8, 24, 1, tzinfo=UTC)


def _size(value: str) -> int:
    match = re.fullmatch(r"(\d+)([KM]?)", value)
    assert match, value
    return int(match[1]) * {"": 1, "K": 1024, "M": 1024 * 1024}[match[2]]


class TestClamdSettings:
    """clamd's limits must cover everything Turva accepts, or uploads it should take fail."""

    def settings(self) -> dict[str, str]:
        found: dict[str, str] = {}
        for line in CLAMD_CONF.read_text().splitlines():
            if line.strip() and not line.startswith("#"):
                name, value = line.split(None, 1)
                found[name] = value.strip()
        return found

    def test_the_stream_limit_covers_the_largest_upload(self) -> None:
        assert _size(self.settings()["StreamMaxLength"]) >= settings.SUPPLIER_UPLOAD_MAX_BYTES

    @pytest.mark.parametrize("name", ["MaxFileSize", "MaxScanSize"])
    def test_the_scan_limits_cover_a_whole_unpacked_package(self, name: str) -> None:
        limit = _size(self.settings()[name])

        assert limit >= settings.SUPPLIER_UPLOAD_MAX_BYTES
        assert limit >= MAX_UNPACKED_BYTES

    def test_a_scan_over_a_limit_is_reported_not_passed(self) -> None:
        assert self.settings()["AlertExceedsMax"] == "yes"

"""A fake ClamAV daemon on a local socket, for the scanner and alert tests."""

from __future__ import annotations

import socket
import socketserver
import struct
import threading
import time
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime

import pytest

from app.safetyfiles.clamd import CHUNK_BYTES, ClamdScanner

#: The fake clamd's signatures are from 11 December 2026.
VERSION = b"ClamAV 1.5.5/27850/Fri Dec 11 08:24:01 2026"
TODAY = datetime(2026, 12, 12, 9, 0, tzinfo=UTC)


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

"""The private original store: supplier documents, kept outside Git.

ADR 0009 keeps a supplier's document out of every safety file's repository.
Git records only its SHA-256; the bytes are filed under that checksum here, so
Turva can read the document's tables and a CSO can reopen it for the
side-by-side check. Nothing in the store is ever published or shared.

The storage layer depends only on `OriginalStore`. The Django app supplies
its own implementation through `django-storages`; `FolderOriginalStore` is the
framework-free one, used by the tests and by anything run without Django.
"""

from __future__ import annotations

import hashlib
import os
import re
import tempfile
from pathlib import Path
from typing import Protocol

from ..errors import OriginalMismatchError

SHA256_PATTERN = re.compile(r"^[0-9a-f]{64}$")


def sha256_of(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _checked(sha256: str) -> str:
    if not SHA256_PATTERN.fullmatch(sha256):
        raise ValueError("An original is filed under 64 lowercase hexadecimal characters")
    return sha256


class OriginalStore(Protocol):
    """Put, get and check an original by its SHA-256."""

    def put(self, sha256: str, data: bytes) -> None:
        """File `data` under `sha256`, refusing bytes that do not match it.

        Filing the same bytes twice is not an error: the checksum names them.
        """

    def get(self, sha256: str) -> bytes:
        """The original's bytes, refused if they no longer match `sha256`."""

    def check(self, sha256: str) -> bool:
        """Whether an original is filed under `sha256` and still matches it."""


class FolderOriginalStore:
    """Originals in a private folder, filed as `<first two characters>/<sha256>`.

    Bytes are written to a temporary file in the store and checked before
    they are moved into place, so a half-written original is never filed.
    """

    def __init__(self, root: Path) -> None:
        self.root = Path(root)

    def _path(self, sha256: str) -> Path:
        sha256 = _checked(sha256)
        return self.root / sha256[:2] / sha256

    def put(self, sha256: str, data: bytes) -> None:
        path = self._path(sha256)
        if sha256_of(data) != sha256:
            raise OriginalMismatchError("These bytes do not match the checksum they were given")
        if path.exists():
            if self.check(sha256):
                return
            raise OriginalMismatchError(
                f"An original filed under {sha256} no longer matches it. "
                "Ask an administrator to inspect the original store."
            )

        path.parent.mkdir(parents=True, exist_ok=True)
        handle, temporary = tempfile.mkstemp(dir=path.parent, prefix=".incoming-")
        try:
            with os.fdopen(handle, "wb") as stream:
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            if sha256_of(Path(temporary).read_bytes()) != sha256:
                raise OriginalMismatchError("The original changed while it was being written")
            os.replace(temporary, path)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)

    def get(self, sha256: str) -> bytes:
        path = self._path(sha256)
        if not path.is_file() or path.is_symlink():
            raise FileNotFoundError(f"No original is filed under {sha256}")
        data = path.read_bytes()
        if sha256_of(data) != sha256:
            raise OriginalMismatchError(
                f"The original filed under {sha256} no longer matches its checksum. "
                "It is not shown, so no one compares against different bytes."
            )
        return data

    def check(self, sha256: str) -> bool:
        # Any failure to read the original whole, including a permission
        # error, means it cannot be shown: unavailable, never assumed present.
        try:
            self.get(sha256)
        except OSError, OriginalMismatchError:
            return False
        return True

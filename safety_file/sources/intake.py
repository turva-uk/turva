"""Decide whether an uploaded supplier document may be stored, from its bytes.

The type comes from the content, never the filename or the client: a
renamed `.doc` is refused despite its `.docx` name. Everything here runs
before anything is written or a source number is used up.

The document is untrusted. A Word package is opened only as a ZIP listing,
with its sizes bounded before any part is read; nothing is rendered,
fetched or executed.
"""

from __future__ import annotations

import io
import zipfile

from ..errors import UnacceptableDocumentError
from .models import MEDIA_TYPES

DOCX, PDF = MEDIA_TYPES

#: The default upload limit. An installation may set its own.
DEFAULT_MAX_BYTES = 25 * 1024 * 1024
#: Bounds on a Word package, so a small upload cannot expand without limit.
MAX_PACKAGE_ENTRIES = 2000
MAX_UNPACKED_BYTES = 250 * 1024 * 1024

OLE_SIGNATURE = bytes.fromhex("d0cf11e0a1b11ae1")
ENCRYPTED_PACKAGE = "EncryptedPackage".encode("utf-16-le")
DOCX_MAIN = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
DOCM_MAIN = "application/vnd.ms-word.document.macroEnabled.main+xml"


# A file in the wrong format is often one renamed to .docx in the hope it
# will be taken. So each refusal says what the file really is, that
# renaming does not change it, and how to save it as one Turva takes.
RENAMING = "Renaming a file does not change what is inside it."
SAVE_AS = (
    "choose File, then Save As, and save it as a Word Document (.docx) or a PDF. "
    "Then upload the new file."
)
LEGACY_WORD = (
    f"This is an old Word document (.doc), even if its name ends in .docx. {RENAMING} "
    f"Open it in Word, {SAVE_AS}"
)
RICH_TEXT = (
    f"This is a Rich Text Format document (.rtf), whatever its name says. {RENAMING} "
    f"Open it in Word, {SAVE_AS}"
)
OPENDOCUMENT = (
    f"This is an OpenDocument text file (.odt), whatever its name says. {RENAMING} "
    f"Open it in LibreOffice or Word, {SAVE_AS}"
)
MACROS = (
    "This Word document contains macros, which Turva never stores. Open it in Word, "
    "choose File, then Save As, and save it as a Word Document (.docx), which leaves "
    "the macros out. Then upload the new file."
)
NEITHER = (
    "Turva takes only Word documents (.docx) and PDFs, and this file is neither, "
    f"whatever its name says. {RENAMING} Open it in the program it came from, and save "
    "it as a Word Document (.docx) or a PDF. Then upload the new file."
)


def _refuse(reason: str, message: str) -> UnacceptableDocumentError:
    return UnacceptableDocumentError(reason, message + " Nothing was written.")


def check_size(size: int, *, max_bytes: int = DEFAULT_MAX_BYTES) -> None:
    """Refuse a document by its size alone, so a caller can check before reading it."""
    if type(max_bytes) is not int or max_bytes <= 0:
        raise ValueError("The upload limit must be a positive whole number of bytes")
    if size <= 0:
        raise _refuse("empty", "The document is empty.")
    if size > max_bytes:
        raise _refuse(
            "too-large",
            f"The document is {size:,} bytes, over this installation's limit of "
            f"{max_bytes:,} bytes.",
        )


def detect_media_type(data: bytes, *, max_bytes: int = DEFAULT_MAX_BYTES) -> str:
    """The media type of an acceptable document, or a refusal naming why."""
    check_size(len(data), max_bytes=max_bytes)

    if data.startswith(b"%PDF-"):
        return _check_pdf(data)
    if data.startswith(b"PK\x03\x04"):
        return _check_word_package(data)
    if data.startswith(OLE_SIGNATURE):
        # Both a legacy Word file and a password-protected Word package are
        # Compound File containers; only the second holds an EncryptedPackage.
        if ENCRYPTED_PACKAGE in data:
            raise _refuse(
                "encrypted",
                "The document is password protected, so Turva could not show it to a reviewer.",
            )
        raise _refuse("legacy-format", LEGACY_WORD)
    if data.lstrip().startswith(b"{\\rtf"):
        raise _refuse("legacy-format", RICH_TEXT)
    raise _refuse("unsupported-type", NEITHER)


def _check_pdf(data: bytes) -> str:
    # A complete PDF ends with an end-of-file marker; a truncated upload lacks it.
    if b"%%EOF" not in data[-2048:]:
        raise _refuse("malformed", "The PDF is incomplete: it has no end-of-file marker.")
    if b"/Encrypt" in data:
        raise _refuse(
            "encrypted",
            "The PDF is encrypted or password protected, so Turva could not show it to a reviewer.",
        )
    return PDF


def _check_word_package(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as package:
            entries = package.infolist()
            if len(entries) > MAX_PACKAGE_ENTRIES:
                raise _refuse("malformed", "The Word package holds too many parts to read safely.")
            if sum(entry.file_size for entry in entries) > MAX_UNPACKED_BYTES:
                raise _refuse("malformed", "The Word package unpacks too large to read safely.")
            if any(entry.flag_bits & 0x1 for entry in entries):
                raise _refuse("encrypted", "The Word package has encrypted parts.")
            names = {entry.filename for entry in entries}
            if "mimetype" in names and b"opendocument" in package.read("mimetype"):
                raise _refuse("legacy-format", OPENDOCUMENT)
            if "[Content_Types].xml" not in names:
                raise _refuse("unsupported-type", NEITHER)
            content_types = package.read("[Content_Types].xml")
            if DOCM_MAIN.encode() in content_types or any(
                name.lower().endswith("vbaproject.bin") for name in names
            ):
                raise _refuse("macro-enabled", MACROS)
            if DOCX_MAIN.encode() not in content_types or "word/document.xml" not in names:
                raise _refuse("unsupported-type", NEITHER)
            if package.testzip() is not None:
                raise _refuse("malformed", "Part of the Word package is damaged.")
    except zipfile.BadZipFile as exc:
        raise _refuse("malformed", "The Word package is damaged or incomplete.") from exc
    except (zipfile.LargeZipFile, NotImplementedError, KeyError, EOFError) as exc:
        raise _refuse("malformed", "The Word package could not be read.") from exc
    return DOCX

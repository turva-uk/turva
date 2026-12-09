"""TH-010: which supplier documents may be stored, decided from their bytes alone."""

from __future__ import annotations

import importlib.util
import zipfile
from io import BytesIO
from pathlib import Path
from typing import Any

import pytest

from safety_file.errors import UnacceptableDocumentError
from safety_file.sources.intake import DOCX, PDF, detect_media_type

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"


def fixture(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def test_the_committed_fixtures_are_what_the_script_builds() -> None:
    spec = importlib.util.spec_from_file_location("make_fixtures", FIXTURES / "make_fixtures.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    built = module.build()
    assert set(built) == {
        path.name for path in FIXTURES.iterdir() if path.suffix in {".docx", ".pdf"}
    }
    for name, data in built.items():
        assert fixture(name) == data, f"{name} is out of date: rerun make_fixtures.py"


class TestAccepted:
    @pytest.mark.parametrize(
        ("name", "media_type"),
        [
            ("example-dcb0129.docx", DOCX),
            ("example-dcb0129.pdf", PDF),
            # Stored as evidence; its extraction records why nothing was read.
            ("scanned-dcb0129.pdf", PDF),
            # A whole report, with every part a real one has.
            ("messy-dcb0129.docx", DOCX),
            ("messy-dcb0129.pdf", PDF),
        ],
    )
    def test_word_and_pdf_are_accepted(self, name: str, media_type: str) -> None:
        assert detect_media_type(fixture(name)) == media_type

    def test_the_type_comes_from_the_bytes_not_the_name(self) -> None:
        # The same Word bytes are a Word document whatever they were called.
        assert detect_media_type(fixture("example-dcb0129.docx")) == DOCX


def _zip(parts: dict[str, str]) -> bytes:
    buffer = BytesIO()
    with zipfile.ZipFile(buffer, "w") as package:
        for name, text in parts.items():
            package.writestr(name, text)

    return buffer.getvalue()


class TestRefused:
    @pytest.mark.parametrize(
        ("name", "reason"),
        [
            # Rejected case 3: a legacy .doc renamed as .docx.
            ("renamed-legacy.docx", "legacy-format"),
            # Rejected case 2: truncated mid-transfer.
            ("truncated.docx", "malformed"),
            ("password-protected.docx", "encrypted"),
            ("macro-enabled.docx", "macro-enabled"),
        ],
    )
    def test_a_fixture_is_refused_with_its_reason(self, name: str, reason: str) -> None:
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(fixture(name))
        assert refused.value.reason == reason
        assert "Nothing was written" in str(refused.value)

    @pytest.mark.parametrize(
        ("data", "reason"),
        [
            (b"", "empty"),
            (b"{\\rtf1 fictional}", "legacy-format"),
            (b"plain text", "unsupported-type"),
            (b"%PDF-1.4\n1 0 obj", "malformed"),
            (b"%PDF-1.4\ntrailer << /Encrypt 5 0 R >>\n%%EOF\n", "encrypted"),
        ],
    )
    def test_other_inputs_are_refused(self, data: bytes, reason: str) -> None:
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(data)
        assert refused.value.reason == reason

    def test_an_opendocument_file_is_refused(self) -> None:
        buffer = BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            package.writestr("mimetype", "application/vnd.oasis.opendocument.text")
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(buffer.getvalue())
        assert refused.value.reason == "legacy-format"

    def test_a_zip_that_is_not_word_is_refused(self) -> None:
        buffer = BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            package.writestr("notes.txt", "fictional")
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(buffer.getvalue())
        assert refused.value.reason == "unsupported-type"

    @pytest.mark.parametrize(
        ("data", "what_it_is"),
        [
            (fixture("renamed-legacy.docx"), "an old Word document (.doc)"),
            (b"{\\rtf1 fictional}", "a Rich Text Format document (.rtf)"),
            (_zip({"mimetype": "application/vnd.oasis.opendocument.text"}), "an OpenDocument"),
            (_zip({"notes.txt": "fictional"}), "neither"),
            (b"plain text", "neither"),
        ],
    )
    def test_a_file_in_the_wrong_format_says_renaming_will_not_help(
        self, data: bytes, what_it_is: str
    ) -> None:
        # A person who renamed a file to .docx needs to know why that did not
        # work, and how to make one Turva takes.
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(data)

        message = str(refused.value)
        assert what_it_is in message
        assert "Renaming a file does not change what is inside it." in message
        assert "Word Document (.docx) or a PDF" in message
        assert "Then upload the new file." in message

    def test_a_macro_enabled_document_says_how_to_leave_the_macros_out(self) -> None:
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(fixture("macro-enabled.docx"))

        message = str(refused.value)
        assert "Save As" in message
        assert "Word Document (.docx), which leaves the macros out" in message
        assert "Then upload the new file." in message

    def test_the_size_limit_is_set_per_installation(self) -> None:
        data = fixture("example-dcb0129.docx")
        assert detect_media_type(data, max_bytes=len(data)) == DOCX
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(data, max_bytes=len(data) - 1)
        assert refused.value.reason == "too-large"

    @pytest.mark.parametrize("limit", [0, -1, 2.5, True])
    def test_a_nonsense_limit_is_a_programming_error(self, limit: Any) -> None:
        with pytest.raises(ValueError):
            detect_media_type(b"%PDF-", max_bytes=limit)

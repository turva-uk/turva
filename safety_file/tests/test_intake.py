"""TH-010: which supplier documents may be stored, decided from their bytes alone."""

from __future__ import annotations

import importlib.util
import zipfile
from io import BytesIO
from pathlib import Path

import pytest

from safety_file.errors import OriginalMismatchError, UnacceptableDocumentError
from safety_file.sources.intake import DOCX, PDF, detect_media_type
from safety_file.sources.store import FolderOriginalStore, sha256_of

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"


def fixture(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def test_the_committed_fixtures_are_what_the_script_builds():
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
        ],
    )
    def test_word_and_pdf_are_accepted(self, name, media_type):
        assert detect_media_type(fixture(name)) == media_type

    def test_the_type_comes_from_the_bytes_not_the_name(self):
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
    def test_a_fixture_is_refused_with_its_reason(self, name, reason):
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
    def test_other_inputs_are_refused(self, data, reason):
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(data)
        assert refused.value.reason == reason

    def test_an_opendocument_file_is_refused(self):
        buffer = BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            package.writestr("mimetype", "application/vnd.oasis.opendocument.text")
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(buffer.getvalue())
        assert refused.value.reason == "legacy-format"

    def test_a_zip_that_is_not_word_is_refused(self):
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
    def test_a_file_in_the_wrong_format_says_renaming_will_not_help(self, data, what_it_is):
        # A person who renamed a file to .docx needs to know why that did not
        # work, and how to make one Turva takes.
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(data)

        message = str(refused.value)
        assert what_it_is in message
        assert "Renaming a file does not change what is inside it." in message
        assert "Word Document (.docx) or a PDF" in message
        assert "Then upload the new file." in message

    def test_a_macro_enabled_document_says_how_to_leave_the_macros_out(self):
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(fixture("macro-enabled.docx"))

        message = str(refused.value)
        assert "Save As" in message
        assert "Word Document (.docx), which leaves the macros out" in message
        assert "Then upload the new file." in message

    def test_the_size_limit_is_set_per_installation(self):
        data = fixture("example-dcb0129.docx")
        assert detect_media_type(data, max_bytes=len(data)) == DOCX
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(data, max_bytes=len(data) - 1)
        assert refused.value.reason == "too-large"

    @pytest.mark.parametrize("limit", [0, -1, 2.5, True])
    def test_a_nonsense_limit_is_a_programming_error(self, limit):
        with pytest.raises(ValueError):
            detect_media_type(b"%PDF-", max_bytes=limit)


class TestFolderOriginalStore:
    def test_put_get_and_check(self, tmp_path):
        store = FolderOriginalStore(tmp_path)
        data = fixture("example-dcb0129.pdf")
        checksum = sha256_of(data)
        store.put(checksum, data)
        assert store.get(checksum) == data
        assert store.check(checksum)
        # Filing the same bytes again is not an error.
        store.put(checksum, data)
        assert not list(tmp_path.rglob(".incoming-*"))

    def test_bytes_that_do_not_match_their_checksum_are_refused(self, tmp_path):
        store = FolderOriginalStore(tmp_path)
        with pytest.raises(OriginalMismatchError):
            store.put("0" * 64, b"fictional")
        assert not any(path.is_file() for path in tmp_path.rglob("*"))

    def test_rejected_case_7_an_original_changed_in_the_store_is_not_served(self, tmp_path):
        store = FolderOriginalStore(tmp_path)
        data = fixture("example-dcb0129.pdf")
        checksum = sha256_of(data)
        store.put(checksum, data)
        next(path for path in tmp_path.rglob(checksum)).write_bytes(data + b"altered")
        with pytest.raises(OriginalMismatchError):
            store.get(checksum)
        assert not store.check(checksum)
        with pytest.raises(OriginalMismatchError):
            store.put(checksum, data)

    def test_a_missing_original_is_reported_missing(self, tmp_path):
        store = FolderOriginalStore(tmp_path)
        assert not store.check("a" * 64)
        with pytest.raises(FileNotFoundError):
            store.get("a" * 64)

    @pytest.mark.parametrize("name", ["", "../" + "a" * 61, "A" * 64, "a" * 63])
    def test_only_a_checksum_becomes_a_path(self, tmp_path, name):
        with pytest.raises(ValueError):
            FolderOriginalStore(tmp_path).get(name)

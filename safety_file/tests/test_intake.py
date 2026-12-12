"""TH-010: which supplier documents may be stored, decided from their bytes alone."""

from __future__ import annotations

import importlib.util
import zipfile
from io import BytesIO
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

from safety_file.errors import UnacceptableDocumentError
from safety_file.sources import intake
from safety_file.sources.intake import DOCX, PDF, detect_media_type

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"


def fixture(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def _builders() -> ModuleType:
    """The script that builds the fixtures, so a test can build a variation."""
    spec = importlib.util.spec_from_file_location("make_fixtures", FIXTURES / "make_fixtures.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    return module


BUILD = _builders()


def test_the_committed_fixtures_are_what_the_script_builds() -> None:
    built = BUILD.build()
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
            # A plain workbook or Word document embedded in the report (TH-012).
            ("embedded-workbook.docx", DOCX),
            ("embedded-document.docx", DOCX),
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


def _refused_as_active(data: bytes) -> str:
    with pytest.raises(UnacceptableDocumentError) as refused:
        detect_media_type(data)

    assert refused.value.reason == "active-content"
    message = str(refused.value)
    assert "Ask the supplier for a copy without it." in message
    assert message.endswith("Nothing was written.")

    return message


def _paragraph_field(instruction: str) -> str:
    return (
        f'<w:p><w:fldSimple w:instr="{instruction}"><w:r><w:t>Fictional</w:t></w:r>'
        "</w:fldSimple></w:p>"
    )


class TestActiveContentInWord:
    """TH-012: a Word document that runs or fetches content when opened is refused."""

    @pytest.mark.parametrize(
        ("name", "found"),
        [
            ("activex-control.docx", "an ActiveX control"),
            ("ole-object.docx", "an embedded object that is not a plain Excel workbook"),
            ("remote-template.docx", "links to content outside itself"),
            ("dde-field.docx", "a field, DDEAUTO,"),
            ("alt-chunk.docx", "imports another document"),
            ("embedded-macro-workbook.docx", "embedded workbook or document with macros"),
            ("embedded-linked-workbook.docx", "links to other workbooks"),
            ("embedded-dde-workbook.docx", "a DDE formula"),
            ("embedded-nested.docx", "inside another embedded object"),
        ],
    )
    def test_a_fixture_is_refused_naming_what_was_found(self, name: str, found: str) -> None:
        assert found in _refused_as_active(fixture(name))

    @pytest.mark.parametrize(
        "instruction",
        [
            " INCLUDETEXT &quot;fictional.docx&quot; ",
            "includepicture &quot;https://images.supplier.example/fictional.png&quot;",
            " INCLUDE fictional.docx",
            "IMPORT fictional.png",
            "LINK Excel.Sheet.12 fictional.xlsx Sheet1!R1C1",
            "DDE fictional harmless",
        ],
    )
    def test_a_simple_field_that_fetches_content_is_refused(self, instruction: str) -> None:
        name = instruction.split()[0].upper()
        data = BUILD.active_word(body=_paragraph_field(instruction))

        assert f"a field, {name}," in _refused_as_active(data)

    def test_a_field_in_a_header_is_refused(self) -> None:
        header = f'<w:hdr xmlns:w="{BUILD.W}">{BUILD._field_runs("INCLUDEPICTURE fictional.png")}</w:hdr>'
        data = BUILD.active_word(
            types=(
                '<Override PartName="/word/header1.xml" '
                f'ContentType="{BUILD.WORD_TYPE}.header+xml"/>'
            ),
            parts={"word/header1.xml": header},
        )

        assert "a field, INCLUDEPICTURE," in _refused_as_active(data)

    def test_a_field_whose_name_is_made_by_another_field_is_refused(self) -> None:
        # { { QUOTE 68 68 69 } fictional }: the outer field's name is the
        # inner field's result, which is how a DDE field is usually hidden.
        body = (
            '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
            '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
            "<w:r><w:instrText>QUOTE 68 68 69</w:instrText></w:r>"
            '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
            "<w:r><w:instrText> fictional</w:instrText></w:r>"
            '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
        )

        assert "whose name is worked out" in _refused_as_active(BUILD.active_word(body=body))

    def test_an_ole_object_is_refused_by_its_bytes_wherever_it_sits(self) -> None:
        # Named and typed as a picture, but its bytes are a Compound File.
        data = BUILD.active_word(
            types='<Default Extension="png" ContentType="image/png"/>',
            parts={"word/media/image9.png": BUILD.compound_file(encrypted=False)},
        )

        assert "embedded object" in _refused_as_active(data)

    def test_a_picture_fetched_from_the_internet_is_refused(self) -> None:
        relationship = BUILD._relationship(
            1, "image", "https://images.supplier.example/fictional.png", external=True
        )

        assert "outside itself" in _refused_as_active(
            BUILD.active_word(relationships=(relationship,))
        )

    def test_an_embedded_object_that_is_not_a_package_is_refused(self) -> None:
        data = BUILD.embedding(b"%PDF-1.7 fictional", "pdf", "application/pdf")

        assert "embedded object" in _refused_as_active(data)

    def test_an_embedded_package_that_is_neither_word_nor_excel_is_refused(self) -> None:
        presentation = BUILD.workbook(
            main="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"
        )
        data = BUILD.embedding(presentation, "pptx", "application/vnd.fictional")

        assert "not a plain Excel workbook" in _refused_as_active(data)

    def test_a_damaged_embedded_package_is_refused(self) -> None:
        data = BUILD.embedding(b"PK\x03\x04 fictional and damaged", "xlsx", BUILD.XLSX_PACKAGE)

        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(data)
        assert refused.value.reason == "malformed"

    def test_an_embedded_document_is_checked_for_fields_too(self) -> None:
        inner = BUILD.active_word(body=_paragraph_field("DDEAUTO fictional harmless"))
        data = BUILD.embedding(inner, "docx", BUILD.DOCX_PACKAGE)

        assert "a field, DDEAUTO," in _refused_as_active(data)


class TestWordThatStaysAccepted:
    """TH-012's refusals leave alone what ordinary supplier documents hold."""

    def test_an_external_hyperlink_is_accepted(self) -> None:
        # Word follows a hyperlink only when it is clicked.
        relationship = BUILD._relationship(
            1, "hyperlink", "https://portal.supplier.example/fictional", external=True
        )

        assert detect_media_type(BUILD.active_word(relationships=(relationship,))) == DOCX

    @pytest.mark.parametrize(
        "body",
        [
            _paragraph_field(" PAGE "),
            _paragraph_field(" HYPERLINK &quot;https://portal.supplier.example&quot; "),
            # { IF { PAGE } = 1 "First" "Other" }: a nested field in the
            # arguments, not the name.
            (
                '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
                "<w:r><w:instrText>IF </w:instrText></w:r>"
                '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
                "<w:r><w:instrText>PAGE</w:instrText></w:r>"
                '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
                '<w:r><w:instrText> = 1 "First" "Other"</w:instrText></w:r>'
                '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
            ),
            # Text that only mentions a field is not one.
            "<w:p><w:r><w:t>DDEAUTO and INCLUDETEXT are refused.</w:t></w:r></w:p>",
        ],
    )
    def test_ordinary_fields_and_text_are_accepted(self, body: str) -> None:
        assert detect_media_type(BUILD.active_word(body=body)) == DOCX

    def test_a_pipe_inside_a_string_or_a_sheet_name_is_not_a_dde_formula(self) -> None:
        sheet = BUILD.workbook(formula="\"a|b\"&'Hazards|2026'!A1")

        assert detect_media_type(BUILD.embedding(sheet, "xlsx", BUILD.XLSX_PACKAGE)) == DOCX

    def test_an_embedded_package_counts_towards_the_size_limits(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        data = fixture("embedded-workbook.docx")
        with zipfile.ZipFile(BytesIO(data)) as outer:
            inner_data = outer.read("word/embeddings/Fictional_Object1.xlsx")
            outer_parts = len(outer.infolist())
        with zipfile.ZipFile(BytesIO(inner_data)) as inner:
            all_parts = outer_parts + len(inner.infolist())

        monkeypatch.setattr(intake, "MAX_PACKAGE_ENTRIES", all_parts)
        assert detect_media_type(data) == DOCX

        monkeypatch.setattr(intake, "MAX_PACKAGE_ENTRIES", all_parts - 1)
        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(data)
        assert refused.value.reason == "malformed"


class TestPartNames:
    """A part named twice could show the checks one part and Word the other."""

    # Writing the same name twice is the point, so zipfile's warning is expected.
    @pytest.mark.filterwarnings("ignore:Duplicate name:UserWarning")
    @pytest.mark.parametrize("second", ["word/document.xml", "WORD/Document.xml"])
    def test_a_package_naming_a_part_twice_is_refused(self, second: str) -> None:
        buffer = BytesIO()
        with zipfile.ZipFile(BytesIO(fixture("example-dcb0129.docx"))) as source:
            with zipfile.ZipFile(buffer, "w") as package:
                for info in source.infolist():
                    package.writestr(info.filename, source.read(info.filename))
                package.writestr(second, BUILD._wrap(_paragraph_field("DDEAUTO fictional")))

        with pytest.raises(UnacceptableDocumentError) as refused:
            detect_media_type(buffer.getvalue())

        assert refused.value.reason == "malformed"
        assert "two parts with the same name" in str(refused.value)

"""Decide whether an uploaded supplier document may be stored, from its bytes.

The type comes from the content, never the filename or the client: a
renamed `.doc` is refused despite its `.docx` name. Everything here runs
before anything is written or a source number is used up.

The document is untrusted. A Word package is opened only as a ZIP listing,
with its sizes bounded before any part is read; nothing is rendered,
fetched or executed.

A Word document that can run code or fetch content when it is opened is
refused as `active-content` (TH-012): an ActiveX control, an embedded
object other than a clean workbook or Word document, a link to content
outside the package other than a hyperlink, a field that fetches or runs
content, and an imported chunk of another document. The checks read the
package's XML with python-docx's parser, which resolves no entities and
fetches nothing.
"""

from __future__ import annotations

import io
import re
import zipfile
from dataclasses import dataclass

from docx.oxml.parser import parse_xml
from docx.oxml.xmlchemy import BaseOxmlElement

from ..errors import UnacceptableDocumentError
from .models import MEDIA_TYPES

DOCX, PDF = MEDIA_TYPES

#: The default upload limit. An installation may set its own.
DEFAULT_MAX_BYTES = 25 * 1024 * 1024
#: Bounds on a Word package, so a small upload cannot expand without limit.
#: An embedded workbook or document counts towards the same bounds.
MAX_PACKAGE_ENTRIES = 2000
MAX_UNPACKED_BYTES = 250 * 1024 * 1024

ZIP_SIGNATURE = b"PK\x03\x04"
OLE_SIGNATURE = bytes.fromhex("d0cf11e0a1b11ae1")
ENCRYPTED_PACKAGE = "EncryptedPackage".encode("utf-16-le")
DOCX_MAIN = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
DOCM_MAIN = "application/vnd.ms-word.document.macroEnabled.main+xml"
XLSX_MAIN = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"
OLE_OBJECT = "application/vnd.openxmlformats-officedocument.oleObject"
VBA_PROJECT = "application/vnd.ms-office.vbaProject"
EXTERNAL_LINK = "application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"

# Both the transitional namespaces Word writes and the strict ones it can.
WORD_NAMESPACES = frozenset(
    {
        "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
        "http://purl.oclc.org/ooxml/wordprocessingml/main",
    }
)
SHEET_NAMESPACES = frozenset(
    {
        "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
        "http://purl.oclc.org/ooxml/spreadsheetml/main",
    }
)
RELATIONSHIP_NAMESPACE = "http://schemas.openxmlformats.org/package/2006/relationships"
CONTENT_TYPES_NAMESPACE = "http://schemas.openxmlformats.org/package/2006/content-types"
HYPERLINK_TYPES = frozenset(
    {
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        "http://purl.oclc.org/ooxml/officeDocument/relationships/hyperlink",
    }
)
#: Fields that fetch a file, a picture or a program's output when the
#: document opens or its fields update. INCLUDE and IMPORT are Word's older
#: names for INCLUDETEXT and INCLUDEPICTURE, which it still honours.
FETCHING_FIELDS = frozenset(
    {"DDE", "DDEAUTO", "INCLUDETEXT", "INCLUDEPICTURE", "INCLUDE", "IMPORT", "LINK"}
)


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

# Each active-content refusal names what was found, then says why and what
# to do. Opening the document to remove it would expose the person's own
# computer, so the advice is to ask the supplier.
NOT_STORED = (
    "Turva does not store documents that can run code or fetch content when they are "
    "opened. Ask the supplier for a copy without it."
)
ACTIVEX = "The document contains an ActiveX control, which can run code when it is opened."
EMBEDDED_UNKNOWN = (
    "The document contains an embedded object that is not a plain Excel workbook or Word "
    "document, so Turva cannot check what it does."
)
EMBEDDED_MACROS = "The document contains an embedded workbook or document with macros."
EMBEDDED_NESTED = (
    "The document contains an embedded object inside another embedded object, which Turva "
    "does not check."
)
EXTERNAL = (
    "The document links to content outside itself, such as a template on the internet, "
    "which Word fetches when the document opens."
)
ALT_CHUNK = "The document imports another document into itself when it is opened."
COMPUTED_FIELD = (
    "The document contains a field whose name is worked out when the document opens, "
    "which hides what the field does."
)
WORKBOOK_LINK = (
    "The document contains an embedded workbook that links to other workbooks, which "
    "Excel fetches when the workbook opens."
)
DDE_FORMULA = (
    "The document contains an embedded workbook with a formula that starts another "
    "program (a DDE formula)."
)


def _refuse(reason: str, message: str) -> UnacceptableDocumentError:
    return UnacceptableDocumentError(reason, message + " Nothing was written.")


def _active(found: str) -> UnacceptableDocumentError:
    return _refuse("active-content", f"{found} {NOT_STORED}")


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


@dataclass
class _Budget:
    """The parts and unpacked bytes left, shared with every embedded package."""

    entries: int
    unpacked: int

    def take(self, entries: list[zipfile.ZipInfo]) -> None:
        """Count a package's parts against the budget, and refuse a part named twice."""
        self.entries -= len(entries)
        self.unpacked -= sum(entry.file_size for entry in entries)

        if self.entries < 0:
            raise _refuse("malformed", "The Word package holds too many parts to read safely.")
        if self.unpacked < 0:
            raise _refuse("malformed", "The Word package unpacks too large to read safely.")
        # Part names ignore case. Two parts with one name could show these
        # checks one part, such as a second `[Content_Types].xml`, and Word
        # the other.
        if len({entry.filename.lower() for entry in entries}) != len(entries):
            raise _refuse("malformed", "The Word package holds two parts with the same name.")


def _check_word_package(data: bytes) -> str:
    budget = _Budget(entries=MAX_PACKAGE_ENTRIES, unpacked=MAX_UNPACKED_BYTES)

    try:
        with zipfile.ZipFile(io.BytesIO(data)) as package:
            entries = package.infolist()
            budget.take(entries)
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

            _refuse_active_content(package, budget, embedded=False)
    except zipfile.BadZipFile as exc:
        raise _refuse("malformed", "The Word package is damaged or incomplete.") from exc
    except (zipfile.LargeZipFile, NotImplementedError, KeyError, EOFError) as exc:
        raise _refuse("malformed", "The Word package could not be read.") from exc

    return DOCX


def _refuse_active_content(package: zipfile.ZipFile, budget: _Budget, *, embedded: bool) -> None:
    """Refuse a package holding anything that runs or fetches when it opens.

    Each part is judged by its bytes and its content type, never its name
    alone, so a renamed part is caught. Every XML part is read, wherever it
    sits, since Word finds a part by its relationships, not its folder.
    """
    types = _content_types(package)

    for entry in package.infolist():
        if entry.is_dir():
            continue

        name = entry.filename
        folder = "/" + name.lower()
        kind = _part_type(types, name)
        with package.open(entry) as part:
            head = part.read(len(OLE_SIGNATURE))

        # An embedded workbook or document is judged by what is inside it,
        # whatever content type the outer package gives it.
        if head.startswith(ZIP_SIGNATURE):
            if embedded:
                raise _active(EMBEDDED_NESTED)
            _check_embedded_package(package.read(entry), budget)
            continue

        if "/activex/" in folder or "activex" in kind.lower():
            raise _active(ACTIVEX)
        if (
            kind == VBA_PROJECT
            or folder.endswith("vbaproject.bin")
            or "macroenabled" in kind.lower()
        ):
            raise _active(EMBEDDED_MACROS) if embedded else _refuse("macro-enabled", MACROS)
        if kind == EXTERNAL_LINK or "/externallinks/" in folder:
            raise _active(WORKBOOK_LINK)
        if kind == OLE_OBJECT or head.startswith(OLE_SIGNATURE) or "/embeddings/" in folder:
            raise _active(EMBEDDED_UNKNOWN)
        if _is_xml(kind, name):
            _refuse_active_xml(package.read(entry))


def _check_embedded_package(data: bytes, budget: _Budget) -> None:
    """Accept an embedded workbook or Word document only if it is plain and clean."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as package:
            entries = package.infolist()
            budget.take(entries)
            if any(entry.flag_bits & 0x1 for entry in entries):
                raise _refuse(
                    "encrypted", "An object embedded in the document has encrypted parts."
                )
            if "[Content_Types].xml" not in {entry.filename for entry in entries}:
                raise _active(EMBEDDED_UNKNOWN)
            kinds = set(_content_types(package).values())
            if any("macroenabled" in kind.lower() or kind == VBA_PROJECT for kind in kinds):
                raise _active(EMBEDDED_MACROS)
            if not kinds & {DOCX_MAIN, XLSX_MAIN}:
                raise _active(EMBEDDED_UNKNOWN)
            if package.testzip() is not None:
                raise _refuse("malformed", "An object embedded in the document is damaged.")

            _refuse_active_content(package, budget, embedded=True)
    except zipfile.BadZipFile as exc:
        raise _refuse("malformed", "An object embedded in the document is damaged.") from exc


def _content_types(package: zipfile.ZipFile) -> dict[str, str]:
    """`[Content_Types].xml` as a map: `/part/name` for overrides, `.ext` for defaults."""
    if "[Content_Types].xml" not in package.namelist():
        return {}

    types: dict[str, str] = {}

    for element in _parse(package.read("[Content_Types].xml")).iter():
        namespace, local = _split(element.tag)
        if namespace != CONTENT_TYPES_NAMESPACE:
            continue
        kind = element.get("ContentType", "")
        if local == "Override":
            types[element.get("PartName", "").lower()] = kind
        elif local == "Default":
            types["." + element.get("Extension", "").lower()] = kind

    return types


def _part_type(types: dict[str, str], name: str) -> str:
    override = types.get("/" + name.lower())
    if override is not None:
        return override

    _, dot, extension = name.lower().rpartition(".")
    return types.get("." + extension, "") if dot else ""


def _is_xml(kind: str, name: str) -> bool:
    lower = name.lower()
    return (
        kind.endswith("+xml")
        or kind in {"application/xml", "text/xml"}
        or lower.endswith((".xml", ".rels"))
    )


def _parse(data: bytes) -> BaseOxmlElement:
    try:
        return parse_xml(data)
    except (SyntaxError, ValueError) as exc:
        # lxml's XMLSyntaxError is a SyntaxError.
        raise _refuse("malformed", "Part of the Word package could not be read.") from exc


def _split(tag: object) -> tuple[str, str]:
    """A tag's namespace and local name; comments and the like have neither."""
    if not isinstance(tag, str):
        return "", ""

    namespace, _, local = tag[1:].rpartition("}") if tag.startswith("{") else ("", "", tag)
    return namespace, local


@dataclass
class _Field:
    """A complex field being read: its instruction so far, and whether it has ended."""

    instruction: list[str]
    separated: bool = False


def _refuse_active_xml(data: bytes) -> None:
    """Refuse a part's relationships, fields, imports or formulas that run or fetch."""
    fields: list[_Field] = []

    for element in _parse(data).iter():
        namespace, local = _split(element.tag)

        if namespace == RELATIONSHIP_NAMESPACE and local == "Relationship":
            _check_relationship(element.get("Type", ""), element.get("TargetMode", ""))
        elif namespace in WORD_NAMESPACES:
            if local == "altChunk":
                raise _active(ALT_CHUNK)
            if local == "fldSimple":
                _check_field(element.get(f"{{{namespace}}}instr", ""))
            elif local == "fldChar":
                _field_char(fields, element.get(f"{{{namespace}}}fldCharType", ""))
            elif local == "instrText":
                if fields and not fields[-1].separated:
                    fields[-1].instruction.append(element.text or "")
                else:
                    _check_field(element.text or "")
        elif namespace in SHEET_NAMESPACES and local in {"f", "definedName"}:
            if _is_dde_formula(element.text or ""):
                raise _active(DDE_FORMULA)

    # A field the part never ends is still checked.
    for field in fields:
        _check_field("".join(field.instruction))


def _field_char(fields: list[_Field], kind: str) -> None:
    """Follow a field's begin, separate and end marks, checking each instruction."""
    if kind == "begin":
        # A field that opens before its parent has a name makes that name
        # from its own result, which is how a DDE field is usually hidden.
        parent = fields[-1] if fields else None
        if parent and not parent.separated and not "".join(parent.instruction).strip():
            raise _active(COMPUTED_FIELD)
        fields.append(_Field(instruction=[]))
    elif kind in {"separate", "end"} and fields:
        _check_field("".join(fields[-1].instruction))
        fields[-1].separated = True
        if kind == "end":
            fields.pop()


def _check_field(instruction: str) -> None:
    words = instruction.split()
    if words and words[0].upper() in FETCHING_FIELDS:
        raise _active(
            f"The document contains a field, {words[0].upper()}, that fetches or runs "
            "content when the document opens or its fields update."
        )


def _check_relationship(kind: str, mode: str) -> None:
    if mode.lower() == "external" and kind not in HYPERLINK_TYPES:
        raise _active(EXTERNAL)
    if kind.endswith("/aFChunk"):
        raise _active(ALT_CHUNK)


# A string literal, or a quoted sheet name, which may hold a `|` harmlessly.
QUOTED = re.compile(r"\"(?:[^\"]|\"\")*\"|'(?:[^']|'')*'")


def _is_dde_formula(formula: str) -> bool:
    """Whether a cell formula names another program, as `program|'topic'!item` does."""
    return "|" in QUOTED.sub("", formula)

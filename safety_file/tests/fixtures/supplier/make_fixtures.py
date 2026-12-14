"""Build the fictional supplier documents the tests read.

Every document here is invented: a made-up system, ExampleRecord, from a
made-up supplier. None is, or is copied from, a real supplier's DCB0129.
The files are committed so a reviewer can open them; `test_intake.py` checks
they still match what this script builds.

    .venv/bin/python safety_file/tests/fixtures/supplier/make_fixtures.py
"""

from __future__ import annotations

import io
import struct
import zipfile
import zlib
from html import escape
from pathlib import Path
from typing import NamedTuple

HERE = Path(__file__).resolve().parent
#: A fixed time inside every ZIP, so a rebuild is byte-identical.
ZIP_TIME = (2026, 5, 1, 9, 0, 0)

HEADERS = ["Ref", "Hazard", "Cause", "Effect", "Harm", "Controls", "Severity", "Likelihood", "Risk"]
ROWS = [
    [
        "H-01",
        "Wrong patient record displayed",
        "Two patients share a name and date of birth",
        "A clinician reads another patient's results",
        "Treatment based on the wrong results",
        "NHS number shown on every screen",
        "4",
        "2",
        "High",
    ],
    [
        "H-02",
        "Reminder not sent",
        "The reminder service is paused during an upgrade",
        "A patient misses a review",
        "Delayed treatment",
        "Upgrade checklist confirms reminders resume",
        "Moderate",
        "3",
        "Medium",
    ],
]
#: A third row whose first two cells are merged, which a reader cannot split.
MERGED_ROW = ["H-03 / H-04 (see appendix)", "Alerts", "", "", "", "", "", ""]

CONTENT_TYPES = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="xml" ContentType="application/xml"/>'
    '<Override PartName="/word/document.xml" ContentType="{main}"/>'
    "</Types>"
)
DOCX_MAIN = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
DOCM_MAIN = "application/vnd.ms-word.document.macroEnabled.main+xml"
RELS = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/'
    'relationships/officeDocument" Target="word/document.xml"/>'
    "</Relationships>"
)
W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def _paragraph(text: str, style: str = "") -> str:
    properties = f'<w:pPr><w:pStyle w:val="{style}"/></w:pPr>' if style else ""
    return f'<w:p>{properties}<w:r><w:t xml:space="preserve">{escape(text, quote=False)}</w:t></w:r></w:p>'


def _cell(text: str, span: int = 1) -> str:
    properties = f'<w:tcPr><w:gridSpan w:val="{span}"/></w:tcPr>' if span > 1 else ""
    return f"<w:tc>{properties}{_paragraph(text)}</w:tc>"


def _row(cells: list[str], *, merged_first: bool = False) -> str:
    if merged_first:
        return "<w:tr>" + _cell(cells[0], span=2) + "".join(_cell(c) for c in cells[2:]) + "</w:tr>"
    return "<w:tr>" + "".join(_cell(c) for c in cells) + "</w:tr>"


def _table(headers: list[str], rows: list[str]) -> str:
    """A table: a heading row, then rows already drawn by `_row`."""
    return (
        "<w:tbl><w:tblGrid>"
        + "<w:gridCol/>" * len(headers)
        + "</w:tblGrid>"
        + _row(headers)
        + "".join(rows)
        + "</w:tbl>"
    )


def _nested_cell() -> str:
    """A cell holding a table of its own, which a reader cannot flatten."""
    inner = "<w:tbl><w:tblGrid><w:gridCol/></w:tblGrid>" + _row(["Nested note"]) + "</w:tbl>"
    return f"<w:tc>{inner}{_paragraph('')}</w:tc>"


def _wrap(body: str) -> str:
    return f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="{W}"><w:body>{body}</w:body></w:document>'


#: A second fictional supplier's log: different headings, an extra Owner
#: column, a missing severity, and a cell holding a table.
EXTRA_HEADERS = [
    "Hazard ID",
    "Hazard",
    "Owner",
    "Causes",
    "Effects",
    "Potential harm",
    "Existing controls",
    "Severity",
    "Likelihood",
]


def extra_column_xml() -> str:
    rows = [
        _row(
            [
                "RS-1",
                "Result filed against the wrong request",
                "Integration team",
                "Order number reused",
                "A result is shown under another request",
                "A missed abnormal result",
                "Order numbers are unique per site",
                "4",
                "1",
            ]
        ),
        _row(
            [
                "RS-2",
                "Result delayed overnight",
                "Service desk",
                "Queue stalls",
                "A result arrives late",
                "Delayed treatment",
                "Queue monitored",
                "",
                "2",
            ]
        ),
        "<w:tr>"
        + _cell("RS-3")
        + _cell("Interface message truncated")
        + _nested_cell()
        + "".join(_cell(text) for text in ["", "", "", "", "3", "2"])
        + "</w:tr>",
    ]
    return _wrap(
        _paragraph("Fictional Results Systems safety case (fictional)", "Title")
        + _paragraph("Hazard register", "Heading1")
        + _table(EXTRA_HEADERS, rows)
    )


def continued_xml() -> str:
    """The example log split in two, repeating its headings, with a line break in a cell."""
    first = _table(HEADERS, [_row(ROWS[0])])
    broken = list(ROWS[1])
    second = _table(
        HEADERS,
        [
            "<w:tr>"
            + _cell(broken[0])
            + '<w:tc><w:p><w:r><w:t xml:space="preserve">Reminder</w:t><w:br/>'
            + '<w:t xml:space="preserve">not sent</w:t><w:tab/>'
            + '<w:t xml:space="preserve">(overnight)</w:t></w:r></w:p></w:tc>'
            + "".join(_cell(text) for text in broken[2:])
            + "</w:tr>"
        ],
    )
    return _wrap(
        _paragraph("ExampleRecord clinical safety case report (fictional)", "Title")
        + _paragraph("Hazard log", "Heading1")
        + first
        + _paragraph("Hazard log, continued", "Heading2")
        + second
    )


def misaligned_xml() -> str:
    """A log whose heading row spans two grid columns with one cell, so no row lines up with it."""
    heading = (
        "<w:tr>" + _cell("Ref", span=2) + "".join(_cell(text) for text in HEADERS[1:]) + "</w:tr>"
    )
    return _wrap(
        _paragraph("Hazard log", "Heading1")
        + "<w:tbl><w:tblGrid>"
        + "<w:gridCol/>" * (len(HEADERS) + 1)
        + "</w:tblGrid>"
        + heading
        + _row(ROWS[0])
        + '<w:tr><w:trPr><w:gridBefore w:val="1"/></w:trPr>'
        + "".join(_cell(text) for text in ROWS[1][1:])
        + "</w:tr></w:tbl>"
    )


def no_hazard_table_xml() -> str:
    """A document whose only table is its revision history."""
    history = _table(
        ["Version", "Date", "Author"],
        [_row(["3.0", "1 April 2026", "Fictional author"])],
    )
    return _wrap(
        _paragraph("ExampleRecord safety summary (fictional)", "Title")
        + _paragraph("Revision history", "Heading1")
        + history
        + _paragraph("The hazards are listed in an appendix supplied separately.")
    )


def document_xml() -> str:
    table = (
        "<w:tbl><w:tblGrid>"
        + "<w:gridCol/>" * len(HEADERS)
        + "</w:tblGrid>"
        + _row(HEADERS)
        + "".join(_row(row) for row in ROWS)
        + _row(["H-03 / H-04 (see appendix)", "", *MERGED_ROW[1:]], merged_first=True)
        + "</w:tbl>"
    )
    body = (
        _paragraph("ExampleRecord clinical safety case report (fictional)", "Title")
        + _paragraph(
            "Supplier: Example Supplier Ltd (fictional). Reference EXR-CSCR-0042, version 3.1, 1 May 2026."
        )
        + _paragraph("Hazard log", "Heading1")
        + table
    )
    return f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="{W}"><w:body>{body}</w:body></w:document>'


def _zip(parts: dict[str, str | bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as package:
        for name, content in parts.items():
            info = zipfile.ZipInfo(name, date_time=ZIP_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            package.writestr(info, content)
    return buffer.getvalue()


def word_document(
    *,
    main: str = DOCX_MAIN,
    extra: dict[str, str | bytes] | None = None,
    body: str | None = None,
) -> bytes:
    return _zip(
        {
            "[Content_Types].xml": CONTENT_TYPES.format(main=main),
            "_rels/.rels": RELS,
            "word/document.xml": body or document_xml(),
            **(extra or {}),
        }
    )


def _pdf(objects: list[bytes], *, details: int = 0) -> bytes:
    """A PDF from numbered objects, with a correct cross-reference table.

    `details` is the number of the object holding the document's title and
    author, if it has one.
    """
    info = f" /Info {details} 0 R" if details else ""
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(f"{number} 0 obj\n".encode() + body + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        out.write(f"{offset:010d} 00000 n \n".encode())
    out.write(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R{info} >>\n"
        f"startxref\n{xref}\n%%EOF\n".encode()
    )
    return out.getvalue()


def _stream(content: bytes, extra: str = "") -> bytes:
    return f"<< /Length {len(content)}{extra} >>\nstream\n".encode() + content + b"\nendstream"


def _pdf_text(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


#: Column widths of the PDF hazard table, in points, summing to 802.
PDF_WIDTHS = [40, 120, 110, 100, 90, 110, 50, 60, 40]
#: Characters on one line of a cell at 6pt, so a cell's text wraps.
PDF_LINE = 26


def _lines(text: str, width: int) -> list[str]:
    """A cell's words, wrapped onto lines no wider than the cell holds."""
    lines: list[str] = []
    for word in text.split():
        if lines and len(lines[-1]) + 1 + len(word) <= width:
            lines[-1] += f" {word}"
        else:
            lines.append(word)
    return lines or [""]


def _pdf_row(cells: list[tuple[str, int]], y: int, height: int = 36) -> list[str]:
    """One table row: each cell's text and how many columns it spans."""
    commands = []
    x, column = 20, 0
    for text, span in cells:
        width = sum(PDF_WIDTHS[column : column + span])
        commands.append(f"{x} {y - height} {width} {height} re S")
        for number, line in enumerate(_lines(text, PDF_LINE * width // PDF_WIDTHS[1] or 6)):
            commands.append(
                f"BT /F1 6 Tf {x + 2} {y - 9 - 7 * number} Td ({_pdf_text(line)}) Tj ET"
            )
        x += width
        column += span
    return commands


def _plain(row: list[str]) -> list[tuple[str, int]]:
    return [(text, 1) for text in row]


def _page(commands: list[str], *, logo: bool) -> tuple[bytes, bool]:
    if logo:
        # The supplier's logo, a small black and white image in the corner.
        # Real PDFs carry binary images like this, which is also what makes
        # Git and the hooks treat the file as binary.
        commands = [*commands, "q 40 0 0 40 780 545 cm /Logo Do Q"]
    return "\n".join(commands).encode(), logo


def _text_pdf(pages: list[list[str]]) -> bytes:
    """A landscape PDF of ruled hazard tables, one list of commands a page."""
    count = len(pages)
    # Objects: 1 catalog, 2 pages, 3 font, 4 logo, then a page and its
    # content for each page.
    kids = " ".join(f"{5 + 2 * n} 0 R" for n in range(count))
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {count} >>".encode(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        _stream(
            bytes([0, 255] * 32),
            " /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 8",
        ),
    ]
    for number, commands in enumerate(pages):
        content, _ = _page(commands, logo=number == 0)
        objects.append(
            (
                "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] "
                "/Resources << /Font << /F1 3 0 R >> /XObject << /Logo 4 0 R >> >> "
                f"/Contents {6 + 2 * number} 0 R >>"
            ).encode()
        )
        objects.append(_stream(content))
    return _pdf(objects)


def _title(text: str, heading: str) -> list[str]:
    return [
        f"BT /F1 14 Tf 20 560 Td ({_pdf_text(text)}) Tj ET",
        f"BT /F1 11 Tf 20 540 Td ({_pdf_text(heading)}) Tj ET",
    ]


def text_pdf() -> bytes:
    """The example log as a PDF: the same rows as the Word copy, merged row too."""
    commands = _title("ExampleRecord clinical safety case report (fictional)", "Hazard log")
    rows = [_plain(HEADERS), *(_plain(row) for row in ROWS)]
    rows.append([("H-03 / H-04 (see appendix)", 2), *_plain(MERGED_ROW[1:])])
    for number, row in enumerate(rows):
        commands += _pdf_row(row, 520 - number * 36)
    return _text_pdf([commands])


def split_pdf() -> bytes:
    """The example log split across two pages, its headings repeated on the second."""
    first = _title("ExampleRecord clinical safety case report (fictional)", "Hazard log")
    for number, row in enumerate([HEADERS, ROWS[0]]):
        first += _pdf_row(_plain(row), 520 - number * 36)
    second = ["BT /F1 11 Tf 20 560 Td (Hazard log, continued) Tj ET"]
    for number, row in enumerate([HEADERS, ROWS[1]]):
        second += _pdf_row(_plain(row), 540 - number * 36)
    return _text_pdf([first, second])


def scanned_pdf() -> bytes:
    """A page that is only an image: no text layer for Turva to read."""
    # Black and white, like a scan: the zero bytes also make the file binary,
    # as Git and the hooks judge a real PDF to be.
    pixels = bytes([0, 255] * 32)
    content = b"q 500 0 0 300 50 200 cm /Im1 Do Q"
    return _pdf(
        [
            b"<< /Type /Catalog /Pages 2 0 R >>",
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>",
            _stream(content),
            _stream(
                pixels,
                " /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 8",
            ),
        ]
    )


def compound_file(*, encrypted: bool) -> bytes:
    """The start of a Compound File container, as a .doc or a protected .docx begins.

    Enough for content detection; not a complete container.
    """
    header = bytes.fromhex("d0cf11e0a1b11ae1") + bytes(504)
    name = ("EncryptedPackage" if encrypted else "WordDocument").encode("utf-16-le")
    return header + name + bytes(512 - len(name))


# The messy report: one realistic, untidy DCB0129, as Word and as a PDF.
#
# The other fixtures each show one thing. This one is a whole report, as a
# supplier would send it: prose around everything, tables that are not the
# hazard log, a log with a two-row heading and merged cells, tracked changes,
# pictures and every kind of formatting noise. `test_messy_document.py` states
# what Turva must make of it. Still wholly invented.

R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
DRAWING = "http://schemas.openxmlformats.org/drawingml/2006/main"
PICTURE = "http://schemas.openxmlformats.org/drawingml/2006/picture"
VML = "urn:schemas-microsoft-com:vml"
PACKAGE_RELS = "http://schemas.openxmlformats.org/package/2006/relationships"
WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml"

# Characters a supplier's word processor puts in, written as escapes so this
# file itself holds none of them.
NBSP = "\u00a0"
SOFT_HYPHEN = "\u00ad"
NB_HYPHEN = "\u2011"
EN_DASH = "\u2013"
EM_DASH = "\u2014"
MINUS = "\u2212"
LEFT_QUOTE = "\u201c"
RIGHT_QUOTE = "\u201d"
APOSTROPHE = "\u2019"

# Run properties, in the order the schema lists them.
BOLD = "<w:b/>"
ITALIC = "<w:i/>"
RED = '<w:color w:val="C00000"/>'
BLUE = '<w:color w:val="1F4E79"/>'
GREY_TEXT = '<w:color w:val="808080"/>'
SMALL = '<w:sz w:val="16"/>'
HIGHLIGHT = '<w:highlight w:val="yellow"/>'
LINK = '<w:rStyle w:val="Hyperlink"/>'
SUPERSCRIPT = '<w:vertAlign w:val="superscript"/>'

GREY = "D9D9D9"
#: Who made the tracked changes, and when: fixed, so a rebuild is identical.
REVIEWER = 'w:author="R. Reviewer (fictional)" w:date="2026-04-22T09:30:00Z"'

LOG_HEADINGS = ["Ref", "Hazard", "Cause", "Effect", "Harm", "Existing controls"]
SCORE_HEADINGS = ["Severity", "Likelihood", "Risk"]
#: The twelve columns of the messy hazard log.
LOG_COLUMNS = len(LOG_HEADINGS) + 2 * len(SCORE_HEADINGS)

# Lines the Word and PDF copies of the report share.
PROSE_HAZARD = (
    "During the April workshop the team also identified H-14: a clinician working offline "
    "could be shown a cached medication list that is out of date. It has not yet been scored "
    "and is not in the hazard log in section 5."
)
APPENDIX_HAZARD = (
    "New hazard H-15: a merged patient record keeps the allergy list of only one of the two "
    "records. To be assessed and added to the hazard log."
)
BETWEEN_TABLES = (
    "The hazards in section 2 of the log relate to prescribing. They were re-scored after the "
    "April workshop, and the log continues in the table below."
)
FOOTNOTE = "A review here means a scheduled long-term condition review, not an urgent one."
PORTAL_NOTE = "The portal is for customers of the supplier only."
LOG_END = "End of hazard log: 13 hazards open at this issue"


def _font(name: str) -> str:
    return f'<w:rFonts w:ascii="{name}" w:hAnsi="{name}" w:cs="{name}"/>'


def _r(text: str, properties: str = "") -> str:
    """A run of text, with its run properties."""
    wrapped = f"<w:rPr>{properties}</w:rPr>" if properties else ""
    return f'<w:r>{wrapped}<w:t xml:space="preserve">{escape(text, quote=False)}</w:t></w:r>'


def _p(*parts: str, style: str = "", properties: str = "") -> str:
    """A paragraph of runs, hyperlinks and the like, already drawn."""
    named = f'<w:pStyle w:val="{style}"/>' if style else ""
    wrapped = f"<w:pPr>{named}{properties}</w:pPr>" if named or properties else ""
    return f"<w:p>{wrapped}{''.join(parts)}</w:p>"


def _text(text: str, style: str = "") -> str:
    return _p(_r(text), style=style)


def _bullet(*parts: str) -> str:
    """A bulleted paragraph: the bullet is numbering, so it is not in the text."""
    numbering = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
    return _p(*parts, style="ListParagraph", properties=numbering)


def _tc(*blocks: str, span: int = 1, merge: str = "", fill: str = "") -> str:
    """A table cell of paragraphs, already drawn.

    Args:
        *blocks: The cell's paragraphs or tables. An empty cell gets one empty paragraph.
        span: How many grid columns the cell is merged across.
        merge: "restart" for the first cell of a run merged down, "continue" for the rest.
        fill: A fill colour, as six hexadecimal digits.
    """
    properties = ""
    if span > 1:
        properties += f'<w:gridSpan w:val="{span}"/>'
    if merge:
        properties += f'<w:vMerge w:val="{merge}"/>'
    if fill:
        properties += f'<w:shd w:val="clear" w:color="auto" w:fill="{fill}"/>'
    wrapped = f"<w:tcPr>{properties}</w:tcPr>" if properties else ""

    return f"<w:tc>{wrapped}{''.join(blocks) or '<w:p/>'}</w:tc>"


def _t(text: str, properties: str = "", *, span: int = 1, merge: str = "", fill: str = "") -> str:
    """A cell holding one plain paragraph."""
    return _tc(_p(_r(text, properties)), span=span, merge=merge, fill=fill)


def _tr(*cells: str, properties: str = "") -> str:
    wrapped = f"<w:trPr>{properties}</w:trPr>" if properties else ""
    return f"<w:tr>{wrapped}{''.join(cells)}</w:tr>"


def _tbl(columns: int, *rows: str) -> str:
    """A table with ruled borders, as a supplier's template draws them."""
    borders = "".join(
        f'<w:{side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>'
        for side in ("top", "left", "bottom", "right", "insideH", "insideV")
    )
    return (
        '<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/>'
        f"<w:tblBorders>{borders}</w:tblBorders></w:tblPr><w:tblGrid>"
        + "<w:gridCol/>" * columns
        + "</w:tblGrid>"
        + "".join(rows)
        + "</w:tbl>"
    )


def _rows(*rows: list[str]) -> list[str]:
    """Plain rows of plain cells."""
    return [_tr(*(_t(text) for text in row)) for row in rows]


def _inserted(text: str, number: int) -> str:
    """Text added with tracked changes on: part of the document as it now reads."""
    return f'<w:ins w:id="{number}" {REVIEWER}>{_r(text)}</w:ins>'


def _deleted(text: str, number: int) -> str:
    """Text struck out with tracked changes on: no longer part of the document."""
    return (
        f'<w:del w:id="{number}" {REVIEWER}><w:r><w:delText xml:space="preserve">'
        f"{escape(text, quote=False)}</w:delText></w:r></w:del>"
    )


def _moved(text: str, number: int, *, arriving: bool) -> str:
    """Text a tracked change moved: gone from where it was, present where it went."""
    tag = "moveTo" if arriving else "moveFrom"
    edge = f'<w:{tag}RangeStart w:id="{number + 1}" w:name="move1" {REVIEWER}/>'
    return (
        f'{edge}<w:{tag} w:id="{number}" {REVIEWER}>{_r(text)}</w:{tag}>'
        f'<w:{tag}RangeEnd w:id="{number + 1}"/>'
    )


def _field(instruction: str, result: str) -> str:
    """A field: its code, which is not text, and the result a reader sees."""
    return (
        '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
        f'<w:r><w:instrText xml:space="preserve"> {escape(instruction, quote=False)} </w:instrText></w:r>'
        '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
        + _r(result)
        + '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
    )


def _hyperlink(text: str, *, relationship: str = "", anchor: str = "") -> str:
    target = f'r:id="{relationship}"' if relationship else f'w:anchor="{anchor}"'
    return f'<w:hyperlink {target} w:history="1">{_r(text, LINK)}</w:hyperlink>'


def _control(content: str, alias: str, *, placeholder: bool = False) -> str:
    """A content control around runs, paragraphs, a cell or a row."""
    showing = "<w:showingPlcHdr/>" if placeholder else ""
    return (
        f'<w:sdt><w:sdtPr><w:alias w:val="{alias}"/>{showing}</w:sdtPr>'
        f"<w:sdtContent>{content}</w:sdtContent></w:sdt>"
    )


def _picture(relationship: str, number: int, name: str, width: int, height: int) -> str:
    """A run holding an inline picture, `width` by `height` points."""
    across, down = width * 12700, height * 12700
    return (
        '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">'
        f'<wp:extent cx="{across}" cy="{down}"/>'
        f'<wp:docPr id="{number}" name="Picture {number}" descr="{name}"/>'
        f'<a:graphic xmlns:a="{DRAWING}"><a:graphicData uri="{PICTURE}">'
        f'<pic:pic xmlns:pic="{PICTURE}"><pic:nvPicPr><pic:cNvPr id="{number}" name="{name}"/>'
        "<pic:cNvPicPr/></pic:nvPicPr>"
        f'<pic:blipFill><a:blip r:embed="{relationship}"/><a:stretch><a:fillRect/></a:stretch>'
        f'</pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{across}" cy="{down}"/>'
        '</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>'
        "</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>"
    )


def _section(*, landscape: bool, last: bool = False) -> str:
    """The end of a section: its page size, and the running header and footer."""
    size = (
        '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
        if landscape
        else '<w:pgSz w:w="11906" w:h="16838"/>'
    )
    section = (
        '<w:sectPr><w:headerReference w:type="default" r:id="rId5"/>'
        f'<w:footerReference w:type="default" r:id="rId6"/>{size}'
        '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" '
        'w:footer="567" w:gutter="0"/></w:sectPr>'
    )

    return section if last else _p(properties=section)


Colour = tuple[int, int, int]


def _pixels(width: int, height: int, colour: Colour, mark: Colour) -> list[bytes]:
    """The rows of a small picture: a block of one colour with diagonal bands of another."""
    return [
        b"".join(bytes(mark if (x + y) % 6 < 2 else colour) for x in range(width))
        for y in range(height)
    ]


#: The pictures in the report: each one's size, then its two colours.
PICTURES: dict[str, tuple[int, int, Colour, Colour]] = {
    "Logo": (48, 16, (31, 78, 121), (255, 255, 255)),
    "Icon": (12, 12, (255, 192, 0), (0, 0, 0)),
    "Block": (12, 12, (255, 102, 0), (255, 102, 0)),
    "Signature": (36, 9, (255, 255, 255), (40, 40, 120)),
}


def _png(name: str) -> bytes:
    """One of the report's pictures as a PNG file.

    Stored without compression, so the bytes do not depend on the zlib in use.
    """

    def chunk(kind: bytes, data: bytes) -> bytes:
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    width, height, colour, mark = PICTURES[name]
    rows = b"".join(b"\x00" + row for row in _pixels(width, height, colour, mark))
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(rows, 0))
        + chunk(b"IEND", b"")
    )


def _log_headings() -> list[str]:
    """The hazard log's two heading rows: the score headings sit under two merged ones."""
    first = _tr(
        *(_tc(_p(_r(text, BOLD)), merge="restart", fill=GREY) for text in LOG_HEADINGS[:-1]),
        # "Existing controls" is broken over two lines by hand.
        _tc(
            _p("<w:r><w:rPr><w:b/></w:rPr><w:t>Existing</w:t><w:br/><w:t>controls</w:t></w:r>"),
            merge="restart",
            fill=GREY,
        ),
        _t("Initial risk", BOLD, span=3, fill=GREY),
        _t("Residual risk", BOLD, span=3, fill=GREY),
        properties="<w:tblHeader/>",
    )
    second = _tr(
        *(_tc(merge="continue", fill=GREY) for _ in LOG_HEADINGS),
        *(_t(text, BOLD, fill=GREY) for text in SCORE_HEADINGS * 2),
        properties="<w:tblHeader/>",
    )

    return [first, second]


def _sub_heading(text: str) -> str:
    return _tr(_t(text, BOLD, span=LOG_COLUMNS, fill="F2F2F2"))


def _log_part_one() -> str:
    """Section 1 of the hazard log: records and results."""
    h01 = _tr(
        _t("H-01"),
        # One word split across runs by its formatting.
        _tc(
            _p(
                _r("Wr", BOLD + RED),
                _r("ong", ITALIC),
                '<w:proofErr w:type="spellStart"/>',
                _r(" patient record ", _font("Times New Roman")),
                '<w:proofErr w:type="spellEnd"/>',
                _r("dis", HIGHLIGHT),
                _r("played", _font("Courier New") + SMALL),
            )
        ),
        _tc(
            _p(
                _r("Two patients share a name and date of birth (see "),
                _hyperlink("the identity matching specification", relationship="rId12"),
                _r(")"),
            )
        ),
        _t(f"{LEFT_QUOTE}A clinician reads another patient{APOSTROPHE}s results{RIGHT_QUOTE}"),
        _t(f"Treatment based on the wrong results within 24{NBSP}hours"),
        # Several paragraphs and a bullet list in one cell.
        _tc(
            _text("NHS number shown on every screen."),
            _bullet(_r("Banner turns amber when two open records share a surname")),
            _bullet(_r("Second identifier asked for before results open")),
            _p(
                _r("Reviewed at the hazard workshop on "),
                '<w:smartTag w:uri="urn:schemas-microsoft-com:office:smarttags" w:element="date">'
                + _r("14 April 2026")
                + "</w:smartTag>",
            ),
        ),
        *(_t(text) for text in ["4", "3", "High", "4", "1", "Medium"]),
    )
    h02 = _tr(
        _t("H-02"),
        _t("Reminder not sent"),
        # A tracked change, with a comment on it.
        _tc(
            _p(
                _r("The reminder service is paused during "),
                '<w:commentRangeStart w:id="0"/>',
                _deleted("an upgrade", 101),
                _inserted("planned maintenance", 102),
                '<w:commentRangeEnd w:id="0"/>',
                '<w:r><w:commentReference w:id="0"/></w:r>',
            )
        ),
        _tc(
            _p(
                _r("A patient misses a review"),
                f'<w:r><w:rPr>{SUPERSCRIPT}</w:rPr><w:footnoteReference w:id="1"/></w:r>',
            )
        ),
        _t("Delayed treatment"),
        _tc(
            _p(
                _r("Upgrade checklist confirms reminders resume (see "),
                '<w:bookmarkStart w:id="7" w:name="_Ref042"/><w:bookmarkEnd w:id="7"/>',
                _field("REF _Ref042 \\h", "section 4.2"),
                _r(")"),
            )
        ),
        *(
            _t(text)
            for text in [
                f"3 {EN_DASH} Moderate",
                "3",
                "Medium",
                f"3 {EN_DASH} Moderate",
                "2",
                "Low",
            ]
        ),
    )
    # Two hazards share one row: its first two cells are merged across.
    h03 = _tr(
        _t("H-03 / H-04: Results filed late or to the wrong clinician (see appendix B)", span=2),
        _t("Interface queue stalls"),
        _t("A result waits unseen"),
        _t("Delayed diagnosis"),
        _t("Queue length shown on the service dashboard"),
        *(_t(text) for text in ["3", "2", "Medium", "3", "1", "Low"]),
    )
    spacer = _tr(*(_tc() for _ in range(LOG_COLUMNS)))
    # Two hazards share one Harm cell, merged down.
    h05 = _tr(
        _t("H-05"),
        _t("Discharge summary sent to the wrong practice"),
        _t("Practice code out of date"),
        _t("The registered practice is not told"),
        _t("Delayed follow-up after discharge", merge="restart"),
        _t("Practice codes refreshed weekly"),
        *(_t(text) for text in ["2", "4", "Medium", "2", "2", "Low"]),
    )
    h06 = _tr(
        _t("H-06"),
        _t("Discharge summary not sent"),
        _t("Message queue full"),
        _t("No practice is told"),
        _tc(merge="continue"),
        _t("Unsent summaries listed for the ward clerk"),
        *(_t(text) for text in ["3", "2", "Medium", "3", "1", "Low"]),
    )
    # A table inside the Controls cell.
    inner = _tbl(
        2,
        *_rows(
            ["Control", "Owner"],
            ["Reference ranges checked at go-live", "Laboratory lead"],
            ["Monthly audit of unflagged results", "Clinical safety team"],
        ),
    )
    h07 = _tr(
        _t("H-07"),
        _t("Abnormal result not flagged"),
        _t("Reference ranges not loaded for a new analyser"),
        _t("An abnormal result is shown as normal"),
        _t("Missed diagnosis"),
        _tc(_text("Two controls, owned as follows:"), inner, "<w:p/>"),
        *(_t(text) for text in ["4", "2", "High", "4", "1", "Medium"]),
    )
    # A whole row struck out with tracked changes on: not part of the log now.
    struck = [
        "H-16",
        "Duplicate reminder sent",
        "Retry after a timeout",
        "A patient is reminded twice",
        "None expected",
        "Covered by H-02",
        "1",
        "2",
        "Low",
        "1",
        "1",
        "Low",
    ]
    h16 = _tr(
        *(_tc(_p(_deleted(text, 110 + number))) for number, text in enumerate(struck)),
        properties=f'<w:del w:id="109" {REVIEWER}/>',
    )

    return _tbl(
        LOG_COLUMNS,
        *_log_headings(),
        _sub_heading("Section 1: Records and results"),
        h01,
        h02,
        h03,
        spacer,
        h05,
        h06,
        h07,
        h16,
    )


def _log_part_two() -> str:
    """Section 2 of the hazard log, in a second table: prescribing."""
    h08 = _tr(
        _t("H-08"),
        # A warning icon beside the hazard's name.
        _tc(_p(_picture("rId9", 2, "Warning icon", 10, 10), _r(" Allergy alert not shown"))),
        # A line break and a tab typed inside the cell.
        _tc(
            _p(
                "<w:r><w:t>Allergy recorded as free text</w:t><w:br/><w:t>(not coded)</w:t>"
                "<w:tab/><w:t>legacy records only</w:t></w:r>"
            )
        ),
        _t("A prescriber is not warned"),
        _t("Allergic reaction"),
        _t("Free-text allergies listed on the prescribing screen"),
        *(_t(text) for text in ["Major", "M", "High", "Major", "L", "Medium"]),
    )
    h09 = _tr(
        _t("H-09"),
        # An optional hyphen, shown only when the word breaks over a line.
        _tc(_p("<w:r><w:t>Anti</w:t><w:softHyphen/><w:t>coagulant dose not adjusted</w:t></w:r>")),
        # A hyphen that keeps its word on one line, and a character from a symbol font.
        _tc(
            _p(
                f'<w:r><w:t xml:space="preserve">Renal function result is 2{EN_DASH}4 days old '
                '(co</w:t><w:noBreakHyphen/><w:t xml:space="preserve">prescribing not checked), '
                "so the dose is not reduced when eGFR is </w:t></w:r>"
                '<w:r><w:sym w:font="Symbol" w:char="F0A3"/></w:r>',
                _r(" 30"),
            )
        ),
        _t(
            f"The dose stays at the full rate {EM_DASH} not the reduced one {EM_DASH} for a "
            f"long{NB_HYPHEN}term patient"
        ),
        _t(f"Major bleed (re{SOFT_HYPHEN}admission likely); INR change of {MINUS}0.5 missed"),
        _tc(
            _p(
                _r("Renal function shown beside the dose."),
                _moved(" Pharmacist reviews every new prescription.", 130, arriving=True),
            )
        ),
        _t("High (4)"),
        _t(""),
        # A risk shown only by the cell's colour: there is no text to read.
        _tc(fill="FF0000"),
        _t("N/A"),
        _t("TBC"),
        _t(""),
    )
    h10 = _tr(
        _t("H-10"),
        _t("Opioid patch strength doubled"),
        _t("Two patch strengths look alike in the pick list"),
        _t("The stronger patch is prescribed"),
        _t("Respiratory depression"),
        _t("Strength shown in bold in the pick list"),
        # A severity shown only as a picture of a coloured block.
        _tc(_p(_picture("rId10", 3, "Severity block", 12, 12))),
        _t("2"),
        _t("High"),
        _t("5"),
        _t("1"),
        _t("Medium"),
    )
    choose = _control(_r("Choose an item.", GREY_TEXT), "Residual likelihood", placeholder=True)
    h11 = _tr(
        _t("H-11"),
        # A content control around the cell's paragraph.
        _tc(_control(_text("Duplicate prescription issued"), "Hazard")),
        _tc(_p(_r("The "), _control(_r("Issue"), "Button"), _r(" button is pressed twice"))),
        _t("Two prescriptions reach the pharmacy"),
        _t("Double dose taken"),
        _t("The button is disabled after the first press"),
        # A drop-down list inside the paragraph.
        _tc(_p(_control(_r("5"), "Initial severity"))),
        # A content control around the whole cell.
        _control(_t("1"), "Initial likelihood"),
        _t("Medium"),
        _t("5"),
        # A drop-down list nobody filled in: it shows its prompt.
        _tc(_p(choose)),
        _t("Low"),
    )
    # A content control around the whole row, as a repeating section draws one.
    h12 = _control(
        _tr(
            _t("H-12"),
            _t("Repeat prescription issued after the stop date"),
            _t("Stop date held in a note, not in the stop date field"),
            _t("A stopped medicine is issued again"),
            _t("Avoidable side effects"),
            _t("Stop date field is mandatory on new prescriptions"),
            *(_t(text) for text in ["3", "3", "Medium", "3", "1", "Low"]),
        ),
        "Hazard row",
    )
    h13 = _tr(
        _t("H-13"),
        _t("Interaction warning overridden without a reason"),
        _tc(_p("<w:r><w:lastRenderedPageBreak/><w:t>The reason box is optional</w:t></w:r>")),
        _t("No record of why a warning was overridden"),
        _t("An avoidable interaction"),
        _tc(
            _p(
                _r("Override reasons are audited monthly."),
                _moved(" Pharmacist reviews every new prescription.", 132, arriving=False),
            )
        ),
        *(_t(text) for text in ["2", "5", "Medium", "2", "3", "Low"]),
    )
    total = _tr(_t(LOG_END, ITALIC, span=LOG_COLUMNS))

    return _tbl(
        LOG_COLUMNS,
        *_log_headings(),
        _sub_heading("Section 2: Prescribing"),
        h08,
        h09,
        # The headings pasted in again part way down, as a long log often has.
        *_log_headings(),
        h10,
        h11,
        h12,
        h13,
        total,
    )


#: The risk matrix: likelihood down the side, severity along the top.
MATRIX_SEVERITIES = ["1 Minor", "2 Significant", "3 Considerable", "4 Major", "5 Catastrophic"]
MATRIX_ROWS = [
    ("5 Very high", ["3", "4", "4", "5", "5"]),
    ("4 High", ["2", "3", "3", "4", "5"]),
    ("3 Medium", ["2", "2", "3", "3", "4"]),
    ("2 Low", ["1", "2", "2", "3", "4"]),
    ("1 Very low", ["1", "1", "2", "2", "3"]),
]
MATRIX_FILLS = {"1": "92D050", "2": "FFFF00", "3": "FFC000", "4": "FF6600", "5": "FF0000"}

CONTROL_ROWS = [
    ["Document title", "ExampleRecord clinical safety case report"],
    ["Document reference", "EXR-CSCR-0042"],
    ["Version", "3.2 DRAFT"],
    ["Date", "1 May 2026"],
    ["Classification", "Commercial in confidence (fictional)"],
    ["Author", "Dr A. Example (fictional), Clinical Safety Officer"],
    ["Hazard log reference", "EXR-HL-0007 issue 9"],
]
HISTORY_ROWS = [
    ["Version", "Date", "Author", "Summary of change"],
    ["3.0", "12 January 2026", "A. Example (fictional)", "Issued for release 7"],
    [
        "3.1",
        "2 March 2026",
        "A. Example (fictional)",
        "Hazard H-07 added. Severity of H-02 revised from 4 to 3",
    ],
    ["3.2", "1 May 2026", "B. Sample (fictional)", "Prescribing hazards re-scored. Draft"],
]
SEVERITY_ROWS = [
    ["Severity", "Interpretation", "Patients affected"],
    ["1 Minor", "Inconvenience, with no lasting effect", "One"],
    ["3 Considerable", "Harm needing treatment, with full recovery expected", "One or a few"],
    ["5 Catastrophic", "Death or permanent life-changing harm", "Many"],
]
LIKELIHOOD_ROWS = [
    ["Likelihood", "Interpretation"],
    ["1 Very low", "Not expected in the life of the system"],
    ["3 Medium", "Possible in any year"],
    ["5 Very high", "Expected most weeks"],
]
SIGN_OFF_ROWS = [
    ["Role", "Name", "Signature", "Date"],
    ["Clinical Safety Officer", "Dr A. Example (fictional)", "", "1 May 2026"],
    ["Head of Product", "B. Sample (fictional)", "", ""],
]
GLOSSARY_ROWS = [
    ["Term", "Definition"],
    ["Hazard", "A potential source of harm to a patient"],
    ["Harm", "Death, injury or damage to the health of a patient"],
    ["Severity", "How bad the harm would be, on the scale in section 3"],
    ["Likelihood", "How often the harm is expected, on the scale in section 3"],
    ["CSO", "Clinical Safety Officer"],
]
ACTION_ROWS = [
    ["Item", "Description", "Owner", "Target date"],
    ["A-07", APPENDIX_HAZARD, "Clinical safety team", "30 June 2026"],
    [
        "A-08",
        "Re-test the reminder service after the planned maintenance window",
        "Service desk",
        "15 May 2026",
    ],
]
#: Known software defects: not hazards, though the headings look like a hazard log's.
DEFECT_ROWS = [
    ["ID", "Title", "Severity", "Status"],
    ["DEF-101", "Print preview clips the last line of a long address", "3", "Open"],
    ["DEF-117", "Search is slow for surnames with an apostrophe", "2", "Fix scheduled"],
]
DEFECT_NOTE = "These are software defects, not clinical hazards. None affects patient safety."
CONTENTS = [
    ("1 Introduction", "2"),
    ("2 Scope", "2"),
    ("3 Clinical risk management system", "3"),
    ("4 Assumptions and known gaps", "4"),
    ("5 Hazard log", "5"),
    ("6 Summary safety statement", "10"),
    ("Appendix A: Glossary", "10"),
    ("Appendix B: Open actions", "11"),
    ("Appendix C: Known defects", "11"),
]
INTRODUCTION = (
    "This report sets out the clinical safety case for ExampleRecord release 8, a fictional "
    "electronic patient record supplied by Example Supplier Ltd, which is also fictional. It "
    "has been written to meet DCB0129 and should be read with the hazard log in section 5."
)
PORTAL = f"The supplier{APOSTROPHE}s clinical risk management plan is published on "
SCOPE = (
    "The report covers the records, results and prescribing modules. It does not cover the "
    "patient portal, which has a safety case of its own, or any local configuration a "
    "deploying organisation makes."
)
SCOPE_BULLETS = [
    "Records: demographics, summaries and discharge letters",
    "Results: requesting, filing and flagging",
    "Prescribing: acute and repeat prescriptions, with allergy and interaction warnings",
]
RISK_SYSTEM = (
    "Hazards are found in workshops, scored for severity and likelihood on the scales below, "
    "and given a risk from the matrix. A severity of 4 with a likelihood of 3 gives a risk "
    "of 4, for example. Risks of 4 or 5 need the Clinical Safety Officer to accept them."
)
ASSUMPTIONS = (
    "The supplier assumes that every user has had the standard training, and that the "
    "deploying organisation keeps its practice codes and reference ranges up to date."
)
LOG_INTRODUCTION = "Table 4 lists every open hazard. Scores use the scales in "
STATEMENT = (
    "On the evidence in this report, and subject to the open actions in appendix B, the "
    f"Clinical Safety Officer{APOSTROPHE}s view is that the residual clinical risk of "
    "ExampleRecord release 8 is acceptable for deployment. This is a draft and is not yet "
    "signed."
)


def _matrix() -> str:
    """The five-by-five risk matrix: a table of bare scores that is not the hazard log."""
    rows = [
        _tr(_t("Likelihood", BOLD, merge="restart"), _t("Severity", BOLD, span=5)),
        _tr(_tc(merge="continue"), *(_t(text, BOLD) for text in MATRIX_SEVERITIES)),
    ]

    for likelihood, risks in MATRIX_ROWS:
        rows.append(
            _tr(_t(likelihood, BOLD), *(_t(risk, fill=MATRIX_FILLS[risk]) for risk in risks))
        )

    return _tbl(6, *rows)


def _contents() -> list[str]:
    """A table of contents: a field whose result is a list of links and page numbers."""
    entries = []

    for number, (title, page) in enumerate(CONTENTS):
        link = (
            f'<w:hyperlink w:anchor="_Toc{number:03d}" w:history="1">'
            + _r(title, LINK)
            + "<w:r><w:tab/></w:r>"
            + _r(page)
            + "</w:hyperlink>"
        )
        start = (
            '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
            '<w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r>'
            '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
            if number == 0
            else ""
        )
        end = '<w:r><w:fldChar w:fldCharType="end"/></w:r>' if number == len(CONTENTS) - 1 else ""
        entries.append(_p(start, link, end, style="TOC1"))

    return entries


def _heading(number: int, text: str) -> str:
    """A numbered heading the table of contents links to."""
    bookmark = (
        f'<w:bookmarkStart w:id="{20 + number}" w:name="_Toc{number:03d}"/>'
        f'<w:bookmarkEnd w:id="{20 + number}"/>'
    )
    return _p(bookmark, _r(text), style="Heading1")


def messy_document_xml() -> str:
    """The body of the messy report."""
    page_break = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
    cover = [
        _p(_picture("rId8", 1, "Example Supplier Ltd logo (fictional)", 96, 32)),
        _p(
            _r("ExampleRecord", _font("Georgia") + BOLD + BLUE),
            _r(" clinical safety case report"),
            style="Title",
        ),
        _p(_r("Release 8", ITALIC), _r(" "), _r("DRAFT", BOLD + RED + HIGHLIGHT), style="Subtitle"),
        _p(
            _r("Example Supplier Ltd (fictional). ", _font("Arial")),
            _r("Commercial in confidence.", _font("Arial") + BOLD + SMALL),
        ),
        _text("Document control", "Heading2"),
        _tbl(2, *_rows(*CONTROL_ROWS)),
        page_break,
        _text("Version history", "Heading2"),
        _tbl(
            4,
            *_rows(*HISTORY_ROWS[:-1]),
            _tr(
                *(_t(text) for text in HISTORY_ROWS[-1][:3]),
                _tc(_p(_r("Prescribing hazards re-scored."), _inserted(" Draft", 103))),
            ),
        ),
        _text("Contents", "Heading2"),
        *_contents(),
        page_break,
    ]
    front = [
        _heading(0, "1 Introduction"),
        _p(
            _r(f"{INTRODUCTION} {PORTAL}"),
            _hyperlink("the supplier portal", relationship="rId12"),
            _r("."),
            f'<w:r><w:rPr>{SUPERSCRIPT}</w:rPr><w:footnoteReference w:id="2"/></w:r>',
        ),
        _heading(1, "2 Scope"),
        _text(SCOPE),
        *(_bullet(_r(text)) for text in SCOPE_BULLETS),
        _heading(2, "3 Clinical risk management system"),
        _text(RISK_SYSTEM),
        _text("Table 1: risk matrix", "Caption"),
        _matrix(),
        _text("Table 2: severity", "Caption"),
        _tbl(3, *_rows(*SEVERITY_ROWS)),
        _text("Table 3: likelihood", "Caption"),
        _tbl(2, *_rows(*LIKELIHOOD_ROWS)),
        _heading(3, "4 Assumptions and known gaps"),
        _text(ASSUMPTIONS),
        _p(_r(PROSE_HAZARD), _deleted(" It will be assessed in release 9.", 104)),
        # The report turns to landscape pages for the hazard log.
        _section(landscape=False),
    ]
    log = [
        _heading(4, "5 Hazard log"),
        _p(_r(LOG_INTRODUCTION), _hyperlink("section 3", anchor="_Toc002"), _r(".")),
        _log_part_one(),
        _text(BETWEEN_TABLES),
        _log_part_two(),
        _section(landscape=True),
    ]
    signature = _tc(_p(_picture("rId11", 4, "Signature (fictional)", 72, 18)))
    back = [
        _heading(5, "6 Summary safety statement"),
        _text(STATEMENT),
        _tbl(
            4,
            *_rows(SIGN_OFF_ROWS[0]),
            _tr(*(_t(text) for text in SIGN_OFF_ROWS[1][:2]), signature, _t(SIGN_OFF_ROWS[1][3])),
            *_rows(SIGN_OFF_ROWS[2]),
        ),
        _heading(6, "Appendix A: Glossary"),
        _tbl(2, *_rows(*GLOSSARY_ROWS)),
        _heading(7, "Appendix B: Open actions"),
        _tbl(4, *_rows(*ACTION_ROWS)),
        _heading(8, "Appendix C: Known defects"),
        _text(DEFECT_NOTE),
        _tbl(4, *_rows(*DEFECT_ROWS)),
        _section(landscape=False, last=True),
    ]
    body = "".join([*cover, *front, *log, *back])

    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:document xmlns:w="{W}" xmlns:r="{R}" xmlns:wp="{WP}"><w:body>{body}</w:body>'
        "</w:document>"
    )


def _part(root: str, content: str, namespaces: str = "") -> str:
    """One of the package's other XML parts."""
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<w:{root} xmlns:w="{W}"{namespaces}>{content}</w:{root}>'
    )


def _styles_xml() -> str:
    def style(name: str, kind: str, properties: str = "") -> str:
        parent = '<w:basedOn w:val="Normal"/>' if kind == "paragraph" and name != "Normal" else ""
        # Normal is the style a paragraph has when it names none.
        default = ' w:default="1"' if name == "Normal" else ""
        return (
            f'<w:style w:type="{kind}"{default} w:styleId="{name}"><w:name w:val="{name}"/>'
            f"{parent}{properties}</w:style>"
        )

    defaults = (
        "<w:docDefaults><w:rPrDefault><w:rPr>"
        + _font("Calibri")
        + '<w:sz w:val="22"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault></w:docDefaults>'
    )
    big = '<w:rPr><w:b/><w:sz w:val="{size}"/></w:rPr>'
    link = '<w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr>'
    styles = [
        style("Normal", "paragraph"),
        style("Title", "paragraph", big.format(size=52)),
        style("Subtitle", "paragraph", '<w:rPr><w:sz w:val="32"/></w:rPr>'),
        style("Heading1", "paragraph", big.format(size=32)),
        style("Heading2", "paragraph", big.format(size=26)),
        style("Caption", "paragraph", '<w:rPr><w:i/><w:sz w:val="18"/></w:rPr>'),
        style("ListParagraph", "paragraph", '<w:pPr><w:ind w:left="720"/></w:pPr>'),
        style("TOC1", "paragraph"),
        style("FootnoteText", "paragraph", '<w:rPr><w:sz w:val="18"/></w:rPr>'),
        style("Hyperlink", "character", link),
        style("TableGrid", "table"),
    ]

    return _part("styles", defaults + "".join(styles))


def _numbering_xml() -> str:
    bullet = (
        '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/>'
        '<w:numFmt w:val="bullet"/><w:lvlText w:val="&#8226;"/><w:lvlJc w:val="left"/>'
        '<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>'
        '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'
    )
    return _part("numbering", bullet)


def _footnotes_xml() -> str:
    def note(number: int, text: str) -> str:
        marker = f"<w:r><w:rPr>{SUPERSCRIPT}</w:rPr><w:footnoteRef/></w:r>"
        paragraph = _p(marker, _r(f" {text}"), style="FootnoteText")
        return f'<w:footnote w:id="{number}">{paragraph}</w:footnote>'

    separators = (
        '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p>'
        '</w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r>'
        "<w:continuationSeparator/></w:r></w:p></w:footnote>"
    )

    return _part("footnotes", separators + note(1, FOOTNOTE) + note(2, PORTAL_NOTE))


def _comments_xml() -> str:
    comment = (
        f'<w:comment w:id="0" {REVIEWER} w:initials="RR">'
        + _text("Is it only maintenance? Check H-02 with the service desk before issue.")
        + "</w:comment>"
    )
    return _part("comments", comment)


#: The running header's three boxes.
RUNNING_HEADER = [
    "Example Supplier Ltd (fictional)",
    "EXR-CSCR-0042 v3.2",
    "Commercial in confidence",
]
RUNNING_FOOTER = "ExampleRecord clinical safety case report. Page "


def _header_xml() -> str:
    """The running header: a DRAFT watermark behind the page, and a ruled title strip."""
    watermark = (
        '<w:p><w:r><w:pict><v:shape id="Watermark" type="#_x0000_t136" '
        'style="position:absolute;width:400pt;height:130pt;rotation:315;z-index:-251658752" '
        'fillcolor="silver" stroked="f"><v:textpath style="font-family:Arial" string="DRAFT"/>'
        "</v:shape></w:pict></w:r></w:p>"
    )
    return _part("hdr", watermark + _tbl(3, *_rows(RUNNING_HEADER)) + "<w:p/>", f' xmlns:v="{VML}"')


def _footer_xml() -> str:
    page = _p(
        _r(RUNNING_FOOTER),
        _field("PAGE", "1"),
        _r(" of "),
        _field("NUMPAGES", "11"),
        properties='<w:jc w:val="center"/>',
    )
    return _part("ftr", page)


def messy_word() -> bytes:
    """The messy report as a Word package, with every part a real one has."""
    # Each part's name, and the kind its content type and relationship name it by.
    parts = {
        "styles": "styles",
        "numbering": "numbering",
        "footnotes": "footnotes",
        "comments": "comments",
        "header1": "header",
        "footer1": "footer",
        "settings": "settings",
    }
    overrides = "".join(
        f'<Override PartName="/word/{name}.xml" ContentType="{WORD_TYPE}.{kind}+xml"/>'
        for name, kind in parts.items()
    )
    content_types = CONTENT_TYPES.format(main=DOCX_MAIN).replace(
        "</Types>", f'<Default Extension="png" ContentType="image/png"/>{overrides}</Types>'
    )
    targets = [
        *((kind, f"{name}.xml") for name, kind in parts.items()),
        *(("image", f"media/image{number}.png") for number in range(1, 5)),
    ]
    relationships = "".join(
        f'<Relationship Id="rId{number}" Type="{R}/{kind}" Target="{target}"/>'
        for number, (kind, target) in enumerate(targets, start=1)
    )
    # A link out of the document, to a made-up address that cannot exist.
    relationships += (
        f'<Relationship Id="rId12" Type="{R}/hyperlink" '
        'Target="https://portal.supplier.example/clinical-safety" TargetMode="External"/>'
    )

    return _zip(
        {
            "[Content_Types].xml": content_types,
            "_rels/.rels": RELS,
            "word/document.xml": messy_document_xml(),
            "word/_rels/document.xml.rels": (
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                f'<Relationships xmlns="{PACKAGE_RELS}">{relationships}</Relationships>'
            ),
            "word/styles.xml": _styles_xml(),
            "word/numbering.xml": _numbering_xml(),
            "word/footnotes.xml": _footnotes_xml(),
            "word/comments.xml": _comments_xml(),
            "word/header1.xml": _header_xml(),
            "word/footer1.xml": _footer_xml(),
            "word/settings.xml": _part("settings", "<w:trackRevisions/>"),
            # The logo, a warning icon, a severity block and a signature.
            **{
                f"word/media/image{number}.png": _png(name)
                for number, name in enumerate(PICTURES, start=1)
            },
        }
    )


#: Helvetica's widths for the printable ASCII characters, in thousandths of the
#: font size, so the PDF's text is wrapped where a real one would wrap it.
HELVETICA_WIDTHS = [
    *(278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278),
    *(556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556),
    *(1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778),
    *(667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556),
    *(333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556),
    *(556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584),
]
BULLET = "\u2022"
#: Drawn from the Symbol font, as a word processor draws it.
LESS_OR_EQUAL = "\u2264"
OTHER_WIDTHS = {
    NBSP: 278,
    SOFT_HYPHEN: 333,
    APOSTROPHE: 222,
    LEFT_QUOTE: 333,
    RIGHT_QUOTE: 333,
    EN_DASH: 556,
    EM_DASH: 1000,
    BULLET: 350,
    LESS_OR_EQUAL: 549,
}
#: The PDF's fonts, by the names its pages call them. F6 is the Symbol font.
PDF_FONTS = {
    "F1": "Helvetica",
    "F2": "Helvetica-Bold",
    "F3": "Helvetica-Oblique",
    "F4": "Times-Roman",
    "F5": "Courier",
}
#: The space between a cell's edge and its text, in points.
PAD = 3.0
BLACK = "0 0 0"
PDF_RED = "0.75 0 0"
PDF_BLUE = "0.12 0.31 0.47"
PDF_GREY = "0.85 0.85 0.85"
PDF_PALE = "0.95 0.95 0.95"
MATRIX_PDF_FILLS = {
    "1": "0.57 0.82 0.31",
    "2": "1 1 0",
    "3": "1 0.75 0",
    "4": "1 0.4 0",
    "5": "1 0 0",
}
PORTAL_ADDRESS = "https://portal.supplier.example/clinical-safety"


class PdfCell(NamedTuple):
    """One cell of a table drawn in the PDF.

    Attributes:
        text: The cell's text. A line feed starts a new line.
        span: How many columns the cell is merged across.
        down: How many rows the cell is merged down.
        fill: A fill colour, as three numbers from 0 to 1.
        font: The font's name on the page.
        picture: The name of a picture drawn in the cell, before any text.
        inner: The rows of a two-column table drawn inside the cell.
        note: A footnote marker, drawn small and raised after the text.
    """

    text: str = ""
    span: int = 1
    down: int = 1
    fill: str = ""
    font: str = "F1"
    picture: str = ""
    inner: tuple[tuple[str, str], ...] = ()
    note: str = ""


#: A row of a PDF table. None stands for a column a cell above is merged down into.
PdfRow = list[PdfCell | None]


def _width(text: str, size: float, font: str = "F1") -> float:
    """How wide a line of text is drawn, in points."""
    units = sum(
        HELVETICA_WIDTHS[ord(character) - 32]
        if 32 <= ord(character) < 127
        else OTHER_WIDTHS.get(character, 556)
        for character in text
    )

    return units * size / 1000 * (1.08 if font == "F2" else 1.0)


def _fit(text: str, width: float, size: float, font: str = "F1") -> list[str]:
    """Text wrapped onto lines no wider than `width`, breaking only at plain spaces."""
    lines: list[str] = []

    for paragraph in text.split("\n"):
        line = ""
        for word in paragraph.split(" "):
            longer = f"{line} {word}" if line else word
            if line and _width(longer, size, font) > width:
                lines.append(line)
                line = word
            else:
                line = longer
        lines.append(line)

    return lines


def _pdf_string(text: str) -> str:
    """Text as a PDF string in the Windows code page, with its other bytes as escapes."""
    out = []

    for byte in text.encode("cp1252"):
        if byte in b"\\()":
            out.append(f"\\{chr(byte)}")
        elif 32 <= byte < 127:
            out.append(chr(byte))
        else:
            out.append(f"\\{byte:03o}")

    return "".join(out)


def _show(
    text: str, x: float, y: float, size: float, font: str = "F1", colour: str = BLACK
) -> list[str]:
    """Commands that draw one line of text, switching font for a symbol character."""
    commands = []

    for number, piece in enumerate(text.split(LESS_OR_EQUAL)):
        if number:
            commands.append(f"{colour} rg BT /F6 {size:g} Tf {x:.2f} {y:.2f} Td (\\243) Tj ET")
            x += _width(LESS_OR_EQUAL, size)
        if piece:
            commands.append(
                f"{colour} rg BT /{font} {size:g} Tf {x:.2f} {y:.2f} Td "
                f"({_pdf_string(piece)}) Tj ET"
            )
            x += _width(piece, size, font)

    return commands


def _ruled(
    rows: list[PdfRow], widths: list[float], x: float, top: float, size: float
) -> tuple[list[str], float]:
    """A ruled table drawn down from `top`.

    Every cell is its own rectangle, so a merged cell has no lines through
    it, as in a PDF a word processor writes.

    Returns:
        The commands that draw the table, and its height in points.
    """
    leading = size + 1

    def inner_rows(cell: PdfCell) -> list[PdfRow]:
        return [[PdfCell(text) for text in row] for row in cell.inner]

    def lines_of(cell: PdfCell, width: float) -> list[str]:
        room = width - 2 * PAD - (11 if cell.picture else 0)
        return _fit(cell.text, room, size, cell.font) if cell.text else []

    def needed(cell: PdfCell, width: float) -> float:
        height = max(len(lines_of(cell, width)), 1) * leading + 2 * PAD
        if cell.inner:
            height += _ruled(inner_rows(cell), [(width - 10) / 2] * 2, 0, 0, size - 1)[1] + 5
        return height

    heights = []
    for row in rows:
        column, tallest = 0, leading + 2 * PAD
        for cell in row:
            if cell is not None and cell.down == 1:
                tallest = max(tallest, needed(cell, sum(widths[column : column + cell.span])))
            column += cell.span if cell is not None else 1
        heights.append(tallest)

    commands = []
    y = top
    for number, row in enumerate(rows):
        column, left = 0, x
        for cell in row:
            if cell is None:
                left += widths[column]
                column += 1
                continue
            width = sum(widths[column : column + cell.span])
            height = sum(heights[number : number + cell.down])
            box = f"{left:.2f} {y - height:.2f} {width:.2f} {height:.2f} re"
            commands.append(f"{cell.fill} rg {box} B" if cell.fill else f"{box} S")
            lines = lines_of(cell, width)
            start = left + PAD + (11 if cell.picture else 0)
            for line_number, line in enumerate(lines):
                base = y - PAD - size * 0.8 - leading * line_number
                commands += _show(line, start, base, size, cell.font)
            if cell.picture:
                commands.append(
                    f"q 8 0 0 8 {left + PAD:.2f} {y - PAD - 8:.2f} cm /{cell.picture} Do Q"
                )
            if cell.note:
                base = y - PAD - size * 0.8 - leading * (len(lines) - 1)
                after = start + _width(lines[-1], size, cell.font) + 0.5
                commands += _show(cell.note, after, base + size * 0.35, size * 0.6)
            if cell.inner:
                inner_top = y - PAD - len(lines) * leading - 2
                commands += _ruled(
                    inner_rows(cell), [(width - 10) / 2] * 2, left + 5, inner_top, size - 1
                )[0]
            left += width
            column += cell.span
        y -= heights[number]

    return commands, top - y


def _plain_rows(rows: list[list[str]]) -> list[PdfRow]:
    """Plain rows of plain cells, the first row in bold."""
    return [
        [PdfCell(text, font="F2" if number == 0 else "F1") for text in row]
        for number, row in enumerate(rows)
    ]


class _Sheet:
    """One page of the PDF being drawn, from the top down."""

    def __init__(self, number: int, *, landscape: bool = False) -> None:
        self.number = number
        self.width, self.height = (842, 595) if landscape else (595, 842)
        self.left = 30.0 if landscape else 50.0
        self.across = self.width - 2 * self.left
        self.y = self.height - 62.0
        self.commands: list[str] = []
        self.links: list[str] = []

    def gap(self, points: float) -> None:
        self.y -= points

    def line(
        self,
        text: str,
        *,
        size: float = 10,
        font: str = "F1",
        colour: str = BLACK,
        indent: float = 0,
    ) -> None:
        """One line of text at the cursor, which moves down past it."""
        self.commands += _show(text, self.left + indent, self.y - size * 0.8, size, font, colour)
        self.y -= size * 1.35

    def heading(self, text: str, size: float = 14) -> None:
        self.gap(6)
        self.line(text, size=size, font="F2")
        self.gap(2)

    def prose(self, text: str, *, size: float = 10, font: str = "F1", indent: float = 0) -> None:
        """A paragraph, wrapped to the page."""
        for line in _fit(text, self.across - indent, size, font):
            self.line(line, size=size, font=font, indent=indent)
        self.gap(4)

    def table(self, rows: list[PdfRow], widths: list[float], size: float = 8) -> None:
        commands, height = _ruled(rows, widths, self.left, self.y, size)
        self.commands += commands
        self.y -= height + 8

    def picture(self, name: str, width: float, height: float) -> None:
        self.commands.append(
            f"q {width:g} 0 0 {height:g} {self.left:.2f} {self.y - height:.2f} cm /{name} Do Q"
        )
        self.y -= height + 8

    def footnote(self, marker: str, text: str) -> None:
        """A footnote at the foot of the page, above the running footer."""
        self.commands.append(f"{self.left:.2f} 52 m {self.left + 120:.2f} 52 l S")
        self.commands += _show(f"{marker} {text}", self.left, 42, 7)

    def content(self, pages: int) -> bytes:
        """The page's content stream: watermark, running header and footer, then the page."""
        start = (self.width - 290) / 2, (self.height - 250) / 2
        watermark = (
            f"q {PDF_GREY} rg BT /F2 120 Tf 0.7071 0.7071 -0.7071 0.7071 "
            f"{start[0]:.2f} {start[1]:.2f} Tm (DRAFT) Tj ET Q"
        )
        strip, _ = _ruled(
            [[PdfCell(text) for text in RUNNING_HEADER]],
            [self.across / 3] * 3,
            self.left,
            self.height - 24,
            7,
        )
        footer = _show(f"{RUNNING_FOOTER}{self.number} of {pages}", self.left, 24, 8)

        return "\n".join(["0.5 w", watermark, *strip, *self.commands, *footer]).encode()


def _pdf_log_headings() -> list[PdfRow]:
    """The log's two heading rows, as in the Word copy."""
    headings = [*LOG_HEADINGS[:-1], "Existing\ncontrols"]
    first: PdfRow = [
        *(PdfCell(text, down=2, fill=PDF_GREY, font="F2") for text in headings),
        PdfCell("Initial risk", span=3, fill=PDF_GREY, font="F2"),
        PdfCell("Residual risk", span=3, fill=PDF_GREY, font="F2"),
    ]
    second: PdfRow = [
        *(None for _ in LOG_HEADINGS),
        *(PdfCell(text, fill=PDF_GREY, font="F2") for text in SCORE_HEADINGS * 2),
    ]

    return [first, second]


def _cells_of(*cells: str | PdfCell) -> PdfRow:
    return [PdfCell(cell) if isinstance(cell, str) else cell for cell in cells]


#: The PDF copy's hazard rows. The text is the Word copy's as a reader sees it
#: on the page: struck-out text is gone, and bullets and footnote markers are
#: characters like any other.
PDF_HAZARDS: dict[str, PdfRow] = {
    "H-01": _cells_of(
        "H-01",
        "Wrong patient record displayed",
        "Two patients share a name and date of birth (see the identity matching specification)",
        f"{LEFT_QUOTE}A clinician reads another patient{APOSTROPHE}s results{RIGHT_QUOTE}",
        f"Treatment based on the wrong results within 24{NBSP}hours",
        "NHS number shown on every screen.\n"
        f"{BULLET} Banner turns amber when two open records share a surname\n"
        f"{BULLET} Second identifier asked for before results open\n"
        "Reviewed at the hazard workshop on 14 April 2026",
        *("4", "3", "High", "4", "1", "Medium"),
    ),
    "H-02": _cells_of(
        "H-02",
        "Reminder not sent",
        "The reminder service is paused during planned maintenance",
        PdfCell("A patient misses a review", note="1"),
        "Delayed treatment",
        "Upgrade checklist confirms reminders resume (see section 4.2)",
        *(f"3 {EN_DASH} Moderate", "3", "Medium", f"3 {EN_DASH} Moderate", "2", "Low"),
    ),
    "H-03": _cells_of(
        PdfCell(
            "H-03 / H-04: Results filed late or to the wrong clinician (see appendix B)", span=2
        ),
        "Interface queue stalls",
        "A result waits unseen",
        "Delayed diagnosis",
        "Queue length shown on the service dashboard",
        *("3", "2", "Medium", "3", "1", "Low"),
    ),
    "H-05": _cells_of(
        "H-05",
        "Discharge summary sent to the wrong practice",
        "Practice code out of date",
        "The registered practice is not told",
        PdfCell("Delayed follow-up after discharge", down=2),
        "Practice codes refreshed weekly",
        *("2", "4", "Medium", "2", "2", "Low"),
    ),
    "H-06": [
        *_cells_of(
            "H-06", "Discharge summary not sent", "Message queue full", "No practice is told"
        ),
        None,
        *_cells_of(
            "Unsent summaries listed for the ward clerk", "3", "2", "Medium", "3", "1", "Low"
        ),
    ],
    "H-07": _cells_of(
        "H-07",
        "Abnormal result not flagged",
        "Reference ranges not loaded for a new analyser",
        "An abnormal result is shown as normal",
        "Missed diagnosis",
        PdfCell(
            "Two controls, owned as follows:",
            inner=(
                ("Control", "Owner"),
                ("Reference ranges checked at go-live", "Laboratory lead"),
                ("Monthly audit of unflagged results", "Clinical safety team"),
            ),
        ),
        *("4", "2", "High", "4", "1", "Medium"),
    ),
    "H-08": _cells_of(
        "H-08",
        PdfCell("Allergy alert not shown", picture="Icon"),
        "Allergy recorded as free text\n(not coded)    legacy records only",
        "A prescriber is not warned",
        "Allergic reaction",
        "Free-text allergies listed on the prescribing screen",
        *("Major", "M", "High", "Major", "L", "Medium"),
    ),
    "H-09": _cells_of(
        "H-09",
        # A word hyphenated where its line breaks.
        "Anticoagu-\nlant dose not adjusted",
        f"Renal function result is 2{EN_DASH}4 days old (co-prescribing not checked), so the dose "
        f"is not reduced when eGFR is {LESS_OR_EQUAL} 30",
        f"The dose stays at the full rate {EM_DASH} not the reduced one {EM_DASH} for a "
        "long-term patient",
        f"Major bleed (readmission likely); INR change of {EN_DASH}0.5 missed",
        "Renal function shown beside the dose. Pharmacist reviews every new prescription.",
        "High (4)",
        "",
        # A risk shown only by the cell's colour.
        PdfCell(fill="1 0 0"),
        *("N/A", "TBC", ""),
    ),
    "H-10": _cells_of(
        "H-10",
        "Opioid patch strength doubled",
        "Two patch strengths look alike in the pick list",
        "The stronger patch is prescribed",
        "Respiratory depression",
        "Strength shown in bold in the pick list",
        # A severity shown only as a picture.
        PdfCell(picture="Block"),
        *("2", "High", "5", "1", "Medium"),
    ),
    "H-11": _cells_of(
        "H-11",
        "Duplicate prescription issued",
        "The Issue button is pressed twice",
        "Two prescriptions reach the pharmacy",
        "Double dose taken",
        "The button is disabled after the first press",
        *("5", "1", "Medium", "5", "Choose an item.", "Low"),
    ),
    "H-12": _cells_of(
        "H-12",
        "Repeat prescription issued after the stop date",
        "Stop date held in a note, not in the stop date field",
        "A stopped medicine is issued again",
        "Avoidable side effects",
        "Stop date field is mandatory on new prescriptions",
        *("3", "3", "Medium", "3", "1", "Low"),
    ),
    "H-13": _cells_of(
        "H-13",
        "Interaction warning overridden without a reason",
        "The reason box is optional",
        "No record of why a warning was overridden",
        "An avoidable interaction",
        "Override reasons are audited monthly.",
        *("2", "5", "Medium", "2", "3", "Low"),
    ),
}
#: The widths of the log's twelve columns on a landscape page.
PDF_LOG_WIDTHS: list[float] = [34, 100, 110, 100, 90, 120, 38, 38, 38, 38, 38, 38]


def _pdf_sub_heading(text: str) -> PdfRow:
    return [PdfCell(text, span=LOG_COLUMNS, fill=PDF_PALE, font="F2")]


def _front_sheets() -> list[_Sheet]:
    """The portrait pages before the hazard log."""
    cover = _Sheet(1)
    cover.picture("Logo", 96, 32)
    cover.gap(30)
    y = cover.y - 20
    cover.commands += _show("ExampleRecord", cover.left, y, 24, "F2", PDF_BLUE)
    after = cover.left + _width("ExampleRecord", 24, "F2")
    cover.commands += _show(" clinical safety case report", after, y, 24, "F4")
    cover.gap(40)
    cover.commands += _show("Release 8", cover.left, cover.y, 16, "F3")
    cover.commands += _show("DRAFT", cover.left + 80, cover.y, 16, "F2", PDF_RED)
    cover.gap(20)
    cover.line("Example Supplier Ltd (fictional). Commercial in confidence.", font="F5", size=9)
    cover.heading("Document control", 12)
    cover.table([[PdfCell(text) for text in row] for row in CONTROL_ROWS], [150, 345])

    history = _Sheet(2)
    history.heading("Version history", 12)
    history.table(_plain_rows(HISTORY_ROWS), [50, 90, 130, 225])
    history.heading("Contents", 12)
    for title, page in CONTENTS:
        dots = "." * int((history.across - _width(title + page, 10) - 12) / _width(".", 10))
        history.line(f"{title} {dots} {page}")
    history.heading("1 Introduction")
    history.prose(f"{INTRODUCTION} {PORTAL}the supplier portal.")
    # The link out of the document sits over the last line of the paragraph.
    history.links.append(
        f"<< /Type /Annot /Subtype /Link /Rect [{history.left:.0f} {history.y:.0f} "
        f"{history.left + 200:.0f} {history.y + 18:.0f}] /Border [0 0 0] "
        f"/A << /S /URI /URI ({PORTAL_ADDRESS}) >> >>"
    )
    history.heading("2 Scope")
    history.prose(SCOPE)
    for text in SCOPE_BULLETS:
        history.prose(f"{BULLET} {text}", indent=14)
    history.footnote("2", PORTAL_NOTE)

    system = _Sheet(3)
    system.heading("3 Clinical risk management system")
    system.prose(RISK_SYSTEM)
    system.line("Table 1: risk matrix", size=8, font="F3")
    matrix: list[PdfRow] = [
        [PdfCell("Likelihood", down=2, font="F2"), PdfCell("Severity", span=5, font="F2")],
        [None, *(PdfCell(text, font="F2") for text in MATRIX_SEVERITIES)],
    ]
    for likelihood, risks in MATRIX_ROWS:
        matrix.append(
            [
                PdfCell(likelihood, font="F2"),
                *(PdfCell(risk, fill=MATRIX_PDF_FILLS[risk]) for risk in risks),
            ]
        )
    system.table(matrix, [95, 80, 80, 80, 80, 80])
    system.line("Table 2: severity", size=8, font="F3")
    system.table(_plain_rows(SEVERITY_ROWS), [100, 280, 115])
    system.line("Table 3: likelihood", size=8, font="F3")
    system.table(_plain_rows(LIKELIHOOD_ROWS), [100, 395])

    gaps = _Sheet(4)
    gaps.heading("4 Assumptions and known gaps")
    gaps.prose(ASSUMPTIONS)
    gaps.prose(PROSE_HAZARD)

    return [cover, history, system, gaps]


def _log_sheets() -> list[_Sheet | None]:
    """The landscape pages of the hazard log. None is the scanned page among them."""
    rows = PDF_HAZARDS
    spacer: PdfRow = [PdfCell() for _ in range(LOG_COLUMNS)]

    first = _Sheet(5, landscape=True)
    first.heading("5 Hazard log")
    first.prose(f"{LOG_INTRODUCTION}section 3.", size=9)
    first.table(
        [
            *_pdf_log_headings(),
            _pdf_sub_heading("Section 1: Records and results"),
            rows["H-01"],
            rows["H-02"],
            rows["H-03"],
            spacer,
            rows["H-05"],
            rows["H-06"],
        ],
        PDF_LOG_WIDTHS,
        6,
    )
    first.footnote("1", FOOTNOTE)

    # The table runs over the page, and its headings are drawn again.
    second = _Sheet(7, landscape=True)
    second.table([*_pdf_log_headings(), rows["H-07"]], PDF_LOG_WIDTHS, 6)
    second.prose(BETWEEN_TABLES, size=9)
    second.line("Table 4 (continued): hazard log, section 2", size=8, font="F3")
    second.gap(6)
    second.table(
        [
            *_pdf_log_headings(),
            _pdf_sub_heading("Section 2: Prescribing"),
            rows["H-08"],
            rows["H-09"],
        ],
        PDF_LOG_WIDTHS,
        6,
    )

    third = _Sheet(8, landscape=True)
    third.table(
        [
            *_pdf_log_headings(),
            rows["H-10"],
            # The headings pasted in again part way down, as in the Word copy.
            *_pdf_log_headings(),
            rows["H-11"],
        ],
        PDF_LOG_WIDTHS,
        6,
    )

    # On this page the headings sit where the watermark's last letter crosses
    # them, as happens somewhere in any long watermarked log.
    last = _Sheet(9, landscape=True)
    last.heading("5 Hazard log (continued)")
    last.prose("The last hazards in section 2 of the log follow.", size=9)
    last.gap(18)
    last.table(
        [
            *_pdf_log_headings(),
            rows["H-12"],
            rows["H-13"],
            [PdfCell(LOG_END, span=LOG_COLUMNS, font="F3")],
        ],
        PDF_LOG_WIDTHS,
        6,
    )

    return [first, None, second, third, last]


def _back_sheets() -> list[_Sheet]:
    """The portrait pages after the hazard log."""
    statement = _Sheet(10)
    statement.heading("6 Summary safety statement")
    statement.prose(STATEMENT)
    sign_off = _plain_rows(SIGN_OFF_ROWS)
    sign_off[1][2] = PdfCell(picture="Signature")
    statement.table(sign_off, [140, 150, 105, 100])
    statement.heading("Appendix A: Glossary")
    statement.table(_plain_rows(GLOSSARY_ROWS), [100, 395])

    appendices = _Sheet(11)
    appendices.heading("Appendix B: Open actions")
    appendices.table(_plain_rows(ACTION_ROWS), [45, 250, 110, 90])
    appendices.heading("Appendix C: Known defects")
    appendices.prose(DEFECT_NOTE)
    appendices.table(_plain_rows(DEFECT_ROWS), [70, 260, 65, 100])

    return [statement, appendices]


def _scan() -> bytes:
    """A grey picture of a ruled page, as a scanner would make of a page of the log.

    It has no text for Turva to read: whatever rows that page held are only
    in the picture.
    """
    width, height = 96, 68
    rows = []

    for y in range(height):
        row = bytearray()
        for x in range(width):
            ruled = y % 9 == 4 or x in (6, 18, 40, 62, 84)
            written = y % 9 in (0, 7) and x % 22 not in (6, 18, 19, 20) and (x * 7 + y * 3) % 5 > 1
            speckle = (x * 31 + y * 17) % 23 == 0
            row.append(70 if ruled else 110 if written else 215 if speckle else 238)
        rows.append(bytes(row))

    return b"".join(rows)


def messy_pdf() -> bytes:
    """The messy report as a PDF of eleven pages, one of them a scan."""
    sheets = [*_front_sheets(), *_log_sheets(), *_back_sheets()]
    image = " /Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /Device{} /BitsPerComponent 8"
    to_unicode = (
        "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n"
        "/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n"
        "1 begincodespacerange\n<00> <FF>\nendcodespacerange\n"
        "1 beginbfchar\n<A3> <2264>\nendbfchar\nendcmap\n"
        "CMapName currentdict /CMap defineresource pop\nend\nend"
    )
    # Objects: 1 catalog, 2 pages, 3 to 7 the fonts, 8 the Symbol font and 9
    # its character map, 10 to 13 the pictures, 14 the scan, 15 the document's
    # details, then a page and its content for each page.
    kids = " ".join(f"{16 + 2 * number} 0 R" for number in range(len(sheets)))
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {len(sheets)} >>".encode(),
        *(
            f"<< /Type /Font /Subtype /Type1 /BaseFont /{name} /Encoding /WinAnsiEncoding >>".encode()
            for name in PDF_FONTS.values()
        ),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Symbol /ToUnicode 9 0 R >>",
        _stream(to_unicode.encode()),
        *(
            _stream(
                b"".join(_pixels(width, height, colour, mark)), image.format(width, height, "RGB")
            )
            for width, height, colour, mark in PICTURES.values()
        ),
        _stream(_scan(), image.format(96, 68, "Gray")),
        (
            b"<< /Title (ExampleRecord clinical safety case report \\(fictional\\)) "
            b"/Author (Example Supplier Ltd \\(fictional\\)) "
            b"/Producer (Fictional document writer) /CreationDate (D:20260501090000Z) >>"
        ),
    ]
    fonts = " ".join(f"/F{number} {number + 2} 0 R" for number in range(1, 7))
    pictures = " ".join(f"/{name} {10 + number} 0 R" for number, name in enumerate(PICTURES))
    resources = f"<< /Font << {fonts} >> /XObject << {pictures} /Scan 14 0 R >> >>"

    for number, sheet in enumerate(sheets):
        if sheet is None:
            # The scanned page: a picture the size of the page, and nothing else.
            box, links, content = "0 0 842 595", "", b"q 842 0 0 595 0 0 cm /Scan Do Q"
        else:
            box = f"0 0 {sheet.width} {sheet.height}"
            links = f" /Annots [{' '.join(sheet.links)}]" if sheet.links else ""
            content = sheet.content(len(sheets))
        objects.append(
            (
                f"<< /Type /Page /Parent 2 0 R /MediaBox [{box}] /Resources {resources} "
                f"/Contents {17 + 2 * number} 0 R{links} >>"
            ).encode()
        )
        objects.append(_stream(content))

    return _pdf(objects, details=15)


# Documents that run or fetch content when opened (TH-012). None holds a
# working payload: each field, formula or link names a harmless, made-up
# target, which is all the upload checks need to see.
SML = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
OLE_OBJECT_TYPE = "application/vnd.openxmlformats-officedocument.oleObject"
SHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml"
XLSX_MAIN = f"{SHEET_TYPE}.sheet.main+xml"
XLSM_MAIN = "application/vnd.ms-excel.sheet.macroEnabled.main+xml"
DOCX_PACKAGE = f"{WORD_TYPE}.document"
XLSX_PACKAGE = f"{SHEET_TYPE}.sheet"


def _relationships(*relationships: str) -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<Relationships xmlns="{PACKAGE_RELS}">{"".join(relationships)}</Relationships>'
    )


def _relationship(number: int, kind: str, target: str, *, external: bool = False) -> str:
    mode = ' TargetMode="External"' if external else ""
    return f'<Relationship Id="rId{number}" Type="{R}/{kind}" Target="{target}"{mode}/>'


def active_word(
    *,
    body: str = "",
    types: str = "",
    relationships: tuple[str, ...] = (),
    parts: dict[str, str | bytes] | None = None,
) -> bytes:
    """The example report, with an extra paragraph, parts and relationships."""
    document = document_xml().replace(
        f'<w:document xmlns:w="{W}">', f'<w:document xmlns:w="{W}" xmlns:r="{R}">'
    )
    extra = (
        {"word/_rels/document.xml.rels": _relationships(*relationships)} if relationships else {}
    )

    return _zip(
        {
            "[Content_Types].xml": CONTENT_TYPES.format(main=DOCX_MAIN).replace(
                "</Types>", f"{types}</Types>"
            ),
            "_rels/.rels": RELS,
            "word/document.xml": document.replace("</w:body>", f"{body}</w:body>"),
            **extra,
            **(parts or {}),
        }
    )


def _field_runs(*pieces: str) -> str:
    """A complex field whose instruction is split across several runs."""
    instruction = "".join(
        f'<w:r><w:instrText xml:space="preserve">{escape(piece, quote=False)}</w:instrText></w:r>'
        for piece in pieces
    )
    return (
        '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r>'
        f"{instruction}"
        '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
        "<w:r><w:t>Fictional result</w:t></w:r>"
        '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
    )


def workbook(
    *, main: str = XLSX_MAIN, formula: str = "", extra: dict[str, str | bytes] | None = None
) -> bytes:
    """A one-sheet fictional workbook, with a formula in A2 when one is given."""
    cell = f'<c r="A2"><f>{escape(formula, quote=False)}</f><v>0</v></c>' if formula else ""
    sheet = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<worksheet xmlns="{SML}"><sheetData>'
        '<row r="1"><c r="A1" t="inlineStr"><is><t>Fictional hazard</t></is></c></row>'
        f'<row r="2">{cell}</row>'
        "</sheetData></worksheet>"
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        f'<workbook xmlns="{SML}" xmlns:r="{R}"><sheets>'
        '<sheet name="Hazards" sheetId="1" r:id="rId1"/></sheets></workbook>'
    )
    types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        f'<Override PartName="/xl/workbook.xml" ContentType="{main}"/>'
        f'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="{SHEET_TYPE}.worksheet+xml"/>'
        "</Types>"
    )

    return _zip(
        {
            "[Content_Types].xml": types,
            "_rels/.rels": _relationships(_relationship(1, "officeDocument", "xl/workbook.xml")),
            "xl/workbook.xml": workbook_xml,
            "xl/_rels/workbook.xml.rels": _relationships(
                _relationship(1, "worksheet", "worksheets/sheet1.xml")
            ),
            "xl/worksheets/sheet1.xml": sheet,
            **(extra or {}),
        }
    )


def embedding(data: bytes, extension: str, package_type: str) -> bytes:
    """The example report with `data` embedded as Word embeds a workbook."""
    name = f"word/embeddings/Fictional_Object1.{extension}"
    return active_word(
        types=f'<Default Extension="{extension}" ContentType="{package_type}"/>',
        relationships=(_relationship(1, "package", f"embeddings/Fictional_Object1.{extension}"),),
        parts={name: data},
    )


def active_content() -> dict[str, bytes]:
    """Every Word document the upload refuses as active content, and the clean embeddings it takes."""
    linked_workbook = workbook(
        extra={
            "xl/externalLinks/externalLink1.xml": (
                f'<externalLink xmlns="{SML}"><externalBook xmlns:r="{R}" r:id="rId1"/></externalLink>'
            ),
            "xl/externalLinks/_rels/externalLink1.xml.rels": _relationships(
                _relationship(
                    1,
                    "externalLinkPath",
                    "https://files.supplier.example/other-workbook.xlsx",
                    external=True,
                )
            ),
        }
    )
    macro_workbook = workbook(main=XLSM_MAIN, extra={"xl/vbaProject.bin": b"fictional"})

    return {
        "activex-control.docx": active_word(
            types=(
                '<Override PartName="/word/activeX/activeX1.xml" '
                'ContentType="application/vnd.ms-office.activeX+xml"/>'
            ),
            relationships=(_relationship(1, "control", "activeX/activeX1.xml"),),
            parts={
                "word/activeX/activeX1.xml": (
                    '<ax:ocx xmlns:ax="http://schemas.microsoft.com/office/2006/activeX" '
                    'ax:classid="{00000000-0000-0000-0000-000000000000}"/>'
                )
            },
        ),
        "ole-object.docx": active_word(
            types=f'<Default Extension="bin" ContentType="{OLE_OBJECT_TYPE}"/>',
            relationships=(_relationship(1, "oleObject", "embeddings/oleObject1.bin"),),
            parts={"word/embeddings/oleObject1.bin": compound_file(encrypted=False)},
        ),
        "remote-template.docx": active_word(
            types=(
                f'<Override PartName="/word/settings.xml" ContentType="{WORD_TYPE}.settings+xml"/>'
            ),
            relationships=(_relationship(1, "settings", "settings.xml"),),
            parts={
                "word/settings.xml": (
                    f'<w:settings xmlns:w="{W}" xmlns:r="{R}"><w:attachedTemplate r:id="rId1"/></w:settings>'
                ),
                "word/_rels/settings.xml.rels": _relationships(
                    _relationship(
                        1,
                        "attachedTemplate",
                        "https://templates.supplier.example/fictional.dotm",
                        external=True,
                    )
                ),
            },
        ),
        # Split across runs, in mixed case, as these fields are usually hidden.
        "dde-field.docx": active_word(body=_field_runs(" dd", "EaU", 'to "fictional" "harmless" ')),
        "alt-chunk.docx": active_word(
            body='<w:altChunk r:id="rId1"/>',
            types='<Default Extension="mht" ContentType="message/rfc822"/>',
            relationships=(_relationship(1, "aFChunk", "fictional.mht"),),
            parts={"word/fictional.mht": "MIME-Version: 1.0\r\n\r\nFictional imported text."},
        ),
        "embedded-macro-workbook.docx": embedding(
            macro_workbook, "xlsm", "application/vnd.ms-excel.sheet.macroEnabled.12"
        ),
        "embedded-linked-workbook.docx": embedding(linked_workbook, "xlsx", XLSX_PACKAGE),
        "embedded-dde-workbook.docx": embedding(
            workbook(formula="fictional|'harmless'!A0"), "xlsx", XLSX_PACKAGE
        ),
        "embedded-nested.docx": embedding(
            embedding(workbook(), "xlsx", XLSX_PACKAGE), "docx", DOCX_PACKAGE
        ),
        # Accepted: plain packages that pass the same checks.
        "embedded-workbook.docx": embedding(workbook(), "xlsx", XLSX_PACKAGE),
        "embedded-document.docx": embedding(word_document(), "docx", DOCX_PACKAGE),
    }


def active_pdf(*, catalog: str = "", extra: list[bytes] | None = None) -> bytes:
    """A one-page fictional PDF, with more in its catalog and objects from 5 on."""
    content = b"BT /F1 12 Tf 72 720 Td (Fictional hazard log) Tj ET"
    return _pdf(
        [
            f"<< /Type /Catalog /Pages 2 0 R{catalog} >>".encode(),
            b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            (
                b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
                b"/Resources << /Font << /F1 << /Type /Font /Subtype /Type1 "
                b"/BaseFont /Helvetica >> >> >> /Contents 4 0 R >>"
            ),
            _stream(content),
            *(extra or []),
        ]
    )


def object_stream(objects: dict[int, bytes]) -> bytes:
    """A compressed object stream holding `objects`, as most PDF writers pack them."""
    body = b""
    offsets = []
    for value in objects.values():
        offsets.append(len(body))
        body += value + b" "
    header = " ".join(f"{number} {offset}" for number, offset in zip(objects, offsets, strict=True))
    first = header.encode() + b" "

    return _stream(
        zlib.compress(first + body, 9),
        f" /Type /ObjStm /N {len(objects)} /First {len(first)} /Filter /FlateDecode",
    )


def active_pdfs() -> dict[str, bytes]:
    """Every PDF the upload refuses as active content, and one opening at a zoom it takes."""
    return {
        # Packed and compressed, so a search of the raw bytes would miss it.
        "pdf-javascript-in-object-stream.pdf": active_pdf(
            extra=[object_stream({6: b"<< /S /JavaScript /JS (void 0) >>"})]
        ),
        # `#61` is "a" and `#53` is "S": the names a reader sees are
        # /JavaScript and /JS.
        "pdf-escaped-javascript.pdf": active_pdf(
            extra=[b"<< /Type /Action /S /J#61vaScript /J#53 (void 0) >>"]
        ),
        "pdf-launch-action.pdf": active_pdf(extra=[b"<< /S /Launch /F (harmless.txt) >>"]),
        "pdf-embedded-file.pdf": active_pdf(
            catalog=" /Names << /EmbeddedFiles 6 0 R >>",
            extra=[
                _stream(b"Fictional attachment", " /Type /EmbeddedFile"),
                b"<< /Names [(fictional.txt) 7 0 R] >>",
                b"<< /Type /Filespec /F (fictional.txt) /EF << /F 5 0 R >> >>",
            ],
        ),
        "pdf-xfa-form.pdf": active_pdf(
            catalog=" /AcroForm << /Fields [] /XFA 5 0 R >>",
            extra=[_stream(b'<xdp:xdp xmlns:xdp="http://ns.adobe.com/xdp/"/>')],
        ),
        # Accepted: opening at the first page and a zoom runs nothing.
        "pdf-open-at-zoom.pdf": active_pdf(catalog=" /OpenAction [3 0 R /XYZ null null 1]"),
    }


def build() -> dict[str, bytes]:
    word = word_document()
    return {
        "example-dcb0129.docx": word,
        "example-dcb0129.pdf": text_pdf(),
        "split-table.pdf": split_pdf(),
        "scanned-dcb0129.pdf": scanned_pdf(),
        # A legacy Word file renamed to look like a .docx.
        "renamed-legacy.docx": compound_file(encrypted=False),
        "truncated.docx": word[: len(word) // 2],
        "password-protected.docx": compound_file(encrypted=True),
        "extra-column.docx": word_document(body=extra_column_xml()),
        "no-hazard-table.docx": word_document(body=no_hazard_table_xml()),
        "continued-table.docx": word_document(body=continued_xml()),
        "misaligned-headings.docx": word_document(body=misaligned_xml()),
        "macro-enabled.docx": word_document(
            main=DOCM_MAIN, extra={"word/vbaProject.bin": b"fictional"}
        ),
        "messy-dcb0129.docx": messy_word(),
        "messy-dcb0129.pdf": messy_pdf(),
        **active_content(),
        **active_pdfs(),
    }


if __name__ == "__main__":
    for name, data in build().items():
        (HERE / name).write_bytes(data)
        print(f"wrote {name} ({len(data)} bytes)")

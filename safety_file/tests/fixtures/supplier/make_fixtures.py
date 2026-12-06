"""Build the fictional supplier documents the tests read.

Every document here is invented: a made-up system, ExampleRecord, from a
made-up supplier. None is, or is copied from, a real supplier's DCB0129.
The files are committed so a reviewer can open them; `test_intake.py` checks
they still match what this script builds.

    .venv/bin/python safety_file/tests/fixtures/supplier/make_fixtures.py
"""

from __future__ import annotations

import io
import zipfile
from html import escape
from pathlib import Path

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


def _pdf(objects: list[bytes]) -> bytes:
    """A PDF from numbered objects, with a correct cross-reference table."""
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
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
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
    }


if __name__ == "__main__":
    for name, data in build().items():
        (HERE / name).write_bytes(data)
        print(f"wrote {name} ({len(data)} bytes)")

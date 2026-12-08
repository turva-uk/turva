"""Pictures of a supplier PDF's pages, for the reading pages' frame.

The reading pages show a supplier's PDF as pictures of its own pages, with
the table or row Turva read outlined on them, so the CSO can see where each
row came from and look around it. Each page is drawn by `pypdfium2`, the
PDF engine `pdfplumber` already brings, as a fresh PNG: the PDF itself never
reaches the browser this way.

The document is untrusted. `detect_media_type` bounds its size and refuses
an encrypted or incomplete PDF before `pypdfium2` opens it. Forms and
scripts are never started, so only the page's own drawing is shown, and
nothing is fetched. A page is drawn at a bounded size, whatever size the
PDF claims. The app runs these in a separate process with limits on memory
and time (`app/safetyfiles/page_worker.py`), as ADR 0005's exports are.

Nothing here is saved: a picture is made from the original each time it is
asked for.
"""

from __future__ import annotations

import io
import math
from dataclasses import dataclass

# pypdfium2 ships no type information; what it returns is checked here.
import pypdfium2 as pdfium  # type: ignore[import-untyped]

from ..errors import ValidationError
from .intake import DEFAULT_MAX_BYTES, PDF, detect_media_type
from .pdf import MAX_PAGES

#: How wide a page is drawn, in pixels: sharp on a wide screen, and at 200% zoom.
PAGE_WIDTH_PIXELS = 1240
#: A small page is drawn no larger than three times its own size.
MAX_SCALE = 3.0
#: However large a page claims to be, it is drawn in no more pixels than this.
MAX_PAGE_PIXELS = 20_000_000

DAMAGED = "The PDF could not be read: its contents are damaged. Ask the supplier for a fresh copy."


@dataclass(frozen=True)
class PageSize:
    """One page's size as it is shown, turned the way its PDF says, in points."""

    number: int
    width: float
    height: float

    def to_dict(self) -> dict[str, float | int]:
        return {"number": self.number, "width": self.width, "height": self.height}


def _open(data: bytes, max_bytes: int) -> pdfium.PdfDocument:
    if detect_media_type(data, max_bytes=max_bytes) != PDF:
        raise ValidationError("Turva draws the pages of a PDF only.")
    try:
        document = pdfium.PdfDocument(data)
    except pdfium.PdfiumError as exc:
        raise ValidationError(DAMAGED) from exc

    if len(document) > MAX_PAGES:
        count = len(document)
        document.close()
        raise ValidationError(f"The PDF has {count} pages, more than Turva reads ({MAX_PAGES}).")
    return document


def pdf_pages(data: bytes, *, max_bytes: int = DEFAULT_MAX_BYTES) -> list[PageSize]:
    """Every page's size as it is shown, so the frame can lay the pages out before they load."""
    document = _open(data, max_bytes)
    sizes: list[PageSize] = []

    try:
        for index in range(len(document)):
            width, height = document[index].get_size()
            sizes.append(PageSize(number=index + 1, width=round(width, 2), height=round(height, 2)))
    except pdfium.PdfiumError as exc:
        raise ValidationError(DAMAGED) from exc
    finally:
        document.close()

    return sizes


def scale_for(width: float, height: float) -> float:
    """How much to enlarge a page so it is drawn PAGE_WIDTH_PIXELS wide, within the limits."""
    if width <= 0 or height <= 0:
        raise ValidationError(DAMAGED)

    scale = min(PAGE_WIDTH_PIXELS / width, MAX_SCALE)
    if width * height * scale * scale > MAX_PAGE_PIXELS:
        scale = math.sqrt(MAX_PAGE_PIXELS / (width * height))
    return scale


def pdf_page_picture(
    data: bytes, number: int, *, max_bytes: int = DEFAULT_MAX_BYTES
) -> bytes | None:
    """Page `number`, counted from 1, drawn as a fresh PNG, or None if there is no such page."""
    document = _open(data, max_bytes)

    try:
        if not 1 <= number <= len(document):
            return None
        page = document[number - 1]
        width, height = page.get_size()
        # Forms are never started, so no form field or script is drawn or run.
        bitmap = page.render(scale=scale_for(width, height), may_draw_forms=False)
        picture = bitmap.to_pil()
    except pdfium.PdfiumError as exc:
        raise ValidationError(DAMAGED) from exc
    finally:
        document.close()

    output = io.BytesIO()
    picture.save(output, format="PNG")
    return output.getvalue()

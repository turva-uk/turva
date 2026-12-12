"""TH-010: pictures of a supplier PDF's pages, for the reading pages' frame.

Each page is drawn as a fresh PNG at a bounded size, from the fictional
documents in `fixtures/supplier/`. Needs `pypdfium2`, from
`safety_file/requirements.in`.
"""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from PIL import Image

from safety_file.errors import UnacceptableDocumentError, ValidationError
from safety_file.sources import pdf_pages
from safety_file.sources.pdf_pages import (
    MAX_PAGE_PIXELS,
    PAGE_WIDTH_PIXELS,
    pdf_page_picture,
    scale_for,
)
from safety_file.sources.pdf_pages import (
    pdf_pages as page_sizes,
)

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"


def fixture(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


class TestThePages:
    def test_each_page_s_size_is_given_as_shown(self) -> None:
        assert [size.to_dict() for size in page_sizes(fixture("split-table.pdf"))] == [
            {"number": 1, "width": 842.0, "height": 595.0},
            {"number": 2, "width": 842.0, "height": 595.0},
        ]

    def test_a_page_is_drawn_as_a_png_of_the_set_width(self) -> None:
        picture = pdf_page_picture(fixture("example-dcb0129.pdf"), 1)

        assert picture is not None
        assert picture.startswith(b"\x89PNG\r\n\x1a\n")
        drawn = Image.open(io.BytesIO(picture))
        assert drawn.format == "PNG"
        assert drawn.width == PAGE_WIDTH_PIXELS
        # PDFium rounds the height up to whole pixels.
        assert abs(drawn.height - PAGE_WIDTH_PIXELS * 595 / 842) <= 1

    def test_a_scan_s_page_is_drawn_too(self) -> None:
        # The CSO sees the scan Turva could not read.
        assert pdf_page_picture(fixture("scanned-dcb0129.pdf"), 1) is not None

    @pytest.mark.parametrize("number", [0, 2, -1])
    def test_a_page_the_document_does_not_have_is_none(self, number: int) -> None:
        assert pdf_page_picture(fixture("example-dcb0129.pdf"), number) is None


class TestTheLimits:
    def test_a_small_page_is_enlarged_no_more_than_three_times(self) -> None:
        assert scale_for(100, 100) == 3.0

    def test_a_huge_page_is_drawn_in_no_more_than_the_pixel_limit(self) -> None:
        # A 200 inch square page, as a hostile PDF can claim.
        scale = scale_for(14400, 14400)
        assert (14400 * scale) ** 2 <= MAX_PAGE_PIXELS * 1.0001

    def test_a_page_of_no_size_is_refused(self) -> None:
        with pytest.raises(ValidationError, match="damaged"):
            scale_for(0, 595)

    def test_too_many_pages_is_refused_before_any_is_drawn(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(pdf_pages, "MAX_PAGES", 1)
        with pytest.raises(ValidationError, match="more than Turva reads"):
            page_sizes(fixture("split-table.pdf"))

    def test_a_word_document_is_not_drawn_as_a_pdf(self) -> None:
        with pytest.raises(ValidationError, match="PDF only"):
            pdf_page_picture(fixture("example-dcb0129.docx"), 1)

    def test_a_damaged_pdf_is_refused_not_a_crash(self) -> None:
        data = fixture("example-dcb0129.pdf")
        # A body of nonsense behind a PDF header and trailer.
        damaged = data[:20] + b"\x00garbage" * 200 + data[-40:]
        with pytest.raises((ValidationError, UnacceptableDocumentError)):
            pdf_page_picture(damaged, 1)

    def test_an_oversized_pdf_is_refused_before_it_is_opened(self) -> None:
        with pytest.raises(UnacceptableDocumentError):
            page_sizes(fixture("example-dcb0129.pdf"), max_bytes=100)

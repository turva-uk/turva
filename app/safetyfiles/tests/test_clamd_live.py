"""TH-012: the clamd client against a real ClamAV, with real signatures.

Skipped unless `TURVA_LIVE_CLAMD=1`. CI's `Malware scanner` job sets it,
with ClamAV's Compose service running and `CLAMD_HOST` naming it. The EICAR
test file, which every scanner flags and which does no harm, is put
together at run time, so no file in the repository holds it.
"""

from __future__ import annotations

import io
import os
import zipfile
from datetime import UTC, datetime
from pathlib import Path

import pytest
from django.conf import settings

import safety_file
from app.safetyfiles.clamd import SIGNATURE_MAX_AGE, ClamdScanner
from app.safetyfiles.scanners import EICAR
from safety_file.errors import ScanUnavailableError, UnacceptableDocumentError
from safety_file.sources.scanning import check_upload

pytestmark = pytest.mark.skipif(
    os.environ.get("TURVA_LIVE_CLAMD") != "1",
    reason="Needs a real clamd: CI's Malware scanner job runs these.",
)

FIXTURES = Path(safety_file.__file__).resolve().parent / "tests" / "fixtures" / "supplier"


@pytest.fixture
def scanner() -> ClamdScanner:
    return ClamdScanner(host=settings.CLAMD_HOST, port=settings.CLAMD_PORT, timeout=120)


def test_the_signatures_are_current(scanner: ClamdScanner) -> None:
    version = scanner.version()

    assert datetime.now(UTC) - version.published <= SIGNATURE_MAX_AGE


def test_the_eicar_test_file_is_found(scanner: ClamdScanner) -> None:
    result = scanner.scan(EICAR)

    assert result.verdict == "infected"
    assert result.signature == "Eicar-Test-Signature"


def test_an_upload_carrying_the_eicar_test_file_is_refused(scanner: ClamdScanner) -> None:
    # A Word package with the test file as one of its parts: Turva's own
    # checks pass it, and clamd looks inside the package.
    package = io.BytesIO()
    with (
        zipfile.ZipFile(FIXTURES / "example-dcb0129.docx") as source,
        zipfile.ZipFile(package, "w", zipfile.ZIP_DEFLATED) as copy,
    ):
        for info in source.infolist():
            copy.writestr(info, source.read(info.filename))
        copy.writestr("customXml/eicar.txt", EICAR)

    with pytest.raises(UnacceptableDocumentError) as refused:
        check_upload(package.getvalue(), scanner=scanner)

    assert refused.value.reason == "malware-found"
    assert "Eicar-Test-Signature" in str(refused.value)


@pytest.mark.parametrize(
    "name", ["example-dcb0129.docx", "example-dcb0129.pdf", "scanned-dcb0129.pdf"]
)
def test_the_fictional_supplier_documents_are_clean(scanner: ClamdScanner, name: str) -> None:
    upload = check_upload((FIXTURES / name).read_bytes(), scanner=scanner)

    assert upload.scan.verdict == "clean"


def test_a_stream_over_clamd_s_limit_is_not_clean(scanner: ClamdScanner) -> None:
    with pytest.raises(ScanUnavailableError):
        scanner.scan(b"x" * (settings.SUPPLIER_UPLOAD_MAX_BYTES + 1))

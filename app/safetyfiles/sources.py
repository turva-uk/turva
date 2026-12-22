"""Supplier sources for the API: upload, withdraw, list and download.

The storage layer does the work, and keeps each original in the safety file's
Git history (ADR 0011); this module adds who may do it, through the shared
access services. Like the hazard services, it
writes to Git under the file, organisation and user row locks and the
opened-version check, and never to a database row.
"""

from __future__ import annotations

import json
import os
import re
import subprocess  # nosec B404 - runs Turva's own page worker, never a supplied command
import sys
import tempfile
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import TYPE_CHECKING

import yaml
from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.utils import timezone

from app.accounts.models import User
from app.safetyfiles import scanners
from app.safetyfiles.access import can_edit, check_responsible, edit_evidence, read_evidence
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.narratives import NARRATIVE_AS_PARTS, proven_narrative
from app.safetyfiles.plain_fields import check_shown_as_typed
from app.safetyfiles.scanners import LoggedScanner
from app.safetyfiles.services import author_for
from safety_file.errors import GitError, ValidationError
from safety_file.models import Assessment, Hazard
from safety_file.repository import ReviewDecision
from safety_file.sources import Extraction, Source
from safety_file.sources.models import Decision
from safety_file.sources.pdf import read_pdf
from safety_file.sources.scanning import check_download, check_upload
from safety_file.sources.word import WordDocument, read_word, walk_word, word_picture

if TYPE_CHECKING:
    from safety_file.repository import SafetyFileRepository

FULL_COMMIT = re.compile(r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")
SOURCE_ID = re.compile(r"^SRC-[0-9]{3}$")


def originals_available(repository: SafetyFileRepository, sources: list[Source]) -> dict[str, bool]:
    """Whether each source's original is committed whole, matching its checksum.

    A file whose original is missing or changed fails validation, so this is
    true for any file that opens. It is still asked, not assumed, so a
    damaged original is reported as such, never shown as present.
    """
    return {source.id: repository.original_available(source) for source in sources}


def takes_uploads(repository: SafetyFileRepository) -> bool:
    """Whether the file can be given a supplier document.

    A version-1 file has no team to review supplier input, so
    `enable_supplier_sources` refuses it until it is adopted. The same rule,
    asked before the upload rather than refused after it.
    """
    return repository.manifest.schema_version >= 2


def count_sources(repository: SafetyFileRepository) -> int | None:
    """How many supplier documents the file holds, or None when one is unreadable.

    None, never 0: an unreadable record is still a document, and 0 would
    offer an upload as though the file had none.
    """
    if not repository.supports_sources:
        return 0

    try:
        return len(repository.sources())
    except ValidationError:
        return None


@dataclass(frozen=True)
class SourceDetails:
    """What the CSO enters about a supplier document. Turva computes the rest."""

    title: str
    supplier: str
    supplier_reference: str
    supplier_version: str
    supplier_date: date | None


def add_supplier_source(
    safety_file: SafetyFile,
    actor: User,
    data: bytes,
    details: SourceDetails,
    *,
    supplied_filename: str,
    expected_head: str,
    no_patient_data: bool,
    supersedes: str | None = None,
    confirm_clash: bool = False,
) -> tuple[Source, str]:
    """Upload a supplier document, enabling supplier sources first if needed.

    The CSO must confirm the document holds no patient data before anything
    is read. The document is then checked and scanned for malware before
    any lock is taken, so a slow scan holds up no other save (ADR 0013), but
    only once the uploader is known to be able to edit the file. The first
    upload to a file-team file makes the explicit upgrade to layout version
    3, in its own commit; a version-1 file is refused.
    """
    if no_patient_data is not True:
        raise ValidationError(
            "Confirm the document holds no patient data before uploading it. Nothing was written."
        )
    with read_evidence(safety_file, actor) as repository:
        if not can_edit(safety_file, actor, repository):
            raise PermissionDenied(
                "Only a verified legacy owner or a currently appointed, named file CSO may edit "
                "this evidence."
            )
    scanner = LoggedScanner(
        scanners.configured_scanner(), user_id=actor.pk, safety_file=safety_file.slug
    )
    upload = check_upload(data, scanner=scanner, max_bytes=settings.SUPPLIER_UPLOAD_MAX_BYTES)

    with edit_evidence(safety_file, actor, expected_head) as repository:
        author = author_for(actor)
        # The first upload makes the layout upgrade, but only once nothing
        # can refuse it: a refused upload writes nothing (rejected cases 2, 3).
        source = repository.add_source(
            upload,
            author=author,
            title=details.title,
            supplier=details.supplier,
            supplier_reference=details.supplier_reference,
            supplier_version=details.supplier_version,
            supplier_date=details.supplier_date,
            supplied_filename=supplied_filename,
            supersedes=supersedes,
            confirm_clash=confirm_clash,
            enable_sources=True,
        )
        return source, repository.head_sha


def withdraw_supplier_source(
    safety_file: SafetyFile,
    actor: User,
    source_id: str,
    *,
    reason: str,
    expected_head: str,
) -> tuple[Source, str]:
    with edit_evidence(safety_file, actor, expected_head) as repository:
        source = repository.withdraw_source(source_id, reason=reason, author=author_for(actor))
        return source, repository.head_sha


@dataclass(frozen=True)
class Original:
    data: bytes
    source: Source


def read_original(safety_file: SafetyFile, actor: User, source_id: str, version: str) -> Original:
    """The original as recorded at `version`, for a current file team member only.

    A public file's readers may see that a source exists, but never the
    supplier's document: it is the supplier's confidential material.
    """
    if not isinstance(version, str) or not FULL_COMMIT.fullmatch(version):
        raise ValidationError("Name the full version the source was opened at.")
    # The identifier becomes part of a path read from Git, so only an exact
    # source identifier is accepted: never `..`, a slash or anything else.
    if not SOURCE_ID.fullmatch(source_id):
        raise ValidationError("That is not a supplier source identifier.")

    with read_evidence(safety_file, actor) as repository:
        if not can_edit(safety_file, actor, repository):
            raise PermissionDenied(
                "Only a current member of this file's clinical safety team may download a supplier's original."
            )
        path = f"sources/{source_id}/source.yaml"
        try:
            recorded = repository.version_at(version, path)
        except GitError as exc:
            raise ValidationError(f"{source_id} is not recorded at that version.") from exc
        try:
            source = Source.from_dict(yaml.safe_load(recorded))
        except yaml.YAMLError as exc:
            raise ValidationError(f"{source_id} could not be read at that version.") from exc
        if source.id != source_id:
            raise ValidationError(f"{source_id} is not recorded at that version.")
        return Original(data=repository.original(source_id, version=version), source=source)


def download_original(
    safety_file: SafetyFile, actor: User, source_id: str, version: str
) -> Original:
    """The original for download, rescanned for malware first (ADR 0013).

    Rescanned with current signatures, after the repository is let go, so
    malware unknown when it was uploaded is caught, and nothing is given out
    while the scanner is down or its signatures are out of date. Only the
    download is rescanned: the reading pages never send the original itself.
    """
    original = read_original(safety_file, actor, source_id, version)
    scanner = LoggedScanner(
        scanners.configured_scanner(),
        user_id=actor.pk,
        safety_file=safety_file.slug,
        purpose="download",
    )
    check_download(original.data, scanner=scanner)

    return original


def _word_original(safety_file: SafetyFile, actor: User, source_id: str, version: str) -> bytes:
    original = read_original(safety_file, actor, source_id, version)
    if original.source.original.media_type == "application/pdf":
        raise ValidationError(
            "Turva does not show a supplier's PDF this way yet. Open your own copy."
        )
    return original.data


def read_supplier_document(
    safety_file: SafetyFile, actor: User, source_id: str, version: str
) -> WordDocument:
    """The supplier's whole Word document, as Turva read it, for the reading pages.

    Only those who may download the original may see it, since it is the
    same document: a current member of the file's team. It is made fresh
    from the original committed at `version`, and nothing is saved.
    """
    return walk_word(_word_original(safety_file, actor, source_id, version))


class PagePictureError(Exception):
    """Turva could not draw a page of a supplier's PDF: the worker failed or ran out of time."""


#: The page worker's whole run, in seconds, on top of its own CPU limit.
PAGE_WORKER_SECONDS = 30
#: A page drawn larger than this is not sent: the worker bounds its size well below it.
MAX_PAGE_PICTURE_BYTES = 25 * 1024**2


def _pdf_original(safety_file: SafetyFile, actor: User, source_id: str, version: str) -> bytes:
    original = read_original(safety_file, actor, source_id, version)
    if original.source.original.media_type != "application/pdf":
        raise ValidationError("Turva draws the pages of a PDF only.")
    return original.data


def _run_page_worker(data: bytes, *arguments: str) -> bytes | None:
    """Run `app.safetyfiles.page_worker` over `data`, sealed, and hand back what it wrote.

    None means the document has no such page. A refusal, such as a damaged
    PDF, is a ValidationError with the worker's reason. Anything else is a
    PagePictureError, with nothing of the worker's output passed on.
    """
    with tempfile.TemporaryDirectory(prefix="turva-pages-") as folder:
        directory = Path(folder)
        input_path = directory / "original.pdf"
        output_path = directory / "output"
        input_path.write_bytes(data)
        try:
            subprocess.run(  # noqa: S603 - fixed Python module, server-made paths  # nosec B603
                [
                    sys.executable,
                    "-m",
                    "app.safetyfiles.page_worker",
                    str(input_path),
                    str(output_path),
                    *arguments,
                ],
                cwd=settings.BASE_DIR,
                # Nothing of the app's passes to the worker: no database
                # credentials, Django secret or API key. It needs only Python.
                env={
                    "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
                    "HOME": str(directory),
                    "LANG": "C.UTF-8",
                },
                capture_output=True,
                text=True,
                check=True,
                timeout=PAGE_WORKER_SECONDS,
            )
        except subprocess.CalledProcessError as exc:
            if exc.returncode == 3:
                return None
            if exc.returncode == 2:
                try:
                    detail = json.loads(exc.stdout)["detail"]
                except ValueError, KeyError, TypeError:
                    detail = "Turva could not draw this PDF."
                raise ValidationError(str(detail)) from None
            raise PagePictureError("Turva could not draw this page of the PDF.") from None
        except subprocess.TimeoutExpired:
            raise PagePictureError("Drawing this page of the PDF took too long.") from None

        if not output_path.is_file() or output_path.stat().st_size > MAX_PAGE_PICTURE_BYTES:
            raise PagePictureError("Turva could not draw this page of the PDF.")
        return output_path.read_bytes()


def read_supplier_pages(
    safety_file: SafetyFile, actor: User, source_id: str, version: str
) -> list[dict[str, float | int]]:
    """Every page's size in the supplier's PDF, as shown, for the reading pages.

    Only those who may download the original may see it: a current member
    of the file's team. Nothing is saved.
    """
    data = _pdf_original(safety_file, actor, source_id, version)
    written = _run_page_worker(data, "pages")
    if written is None:
        raise PagePictureError("Turva could not draw this PDF.")

    sizes = json.loads(written)
    if not isinstance(sizes, list) or not all(_page_size(size) for size in sizes):
        raise PagePictureError("Turva could not draw this PDF.")
    return sizes


def _page_size(size: object) -> bool:
    """Whether the worker gave one page's number, width and height, and nothing else."""
    return (
        isinstance(size, dict)
        and set(size) == {"number", "width", "height"}
        and type(size["number"]) is int
        and all(type(size[key]) in (int, float) and size[key] > 0 for key in ("width", "height"))
    )


def read_supplier_page(
    safety_file: SafetyFile, actor: User, source_id: str, version: str, number: int
) -> bytes | None:
    """Page `number` of the supplier's PDF, drawn as a fresh PNG, or None if it has no such page."""
    data = _pdf_original(safety_file, actor, source_id, version)
    return _run_page_worker(data, "page", str(number))


def read_supplier_picture(
    safety_file: SafetyFile, actor: User, source_id: str, version: str, number: int
) -> bytes | None:
    """Picture `number` of the supplier's Word document, redrawn as a fresh PNG,
    or None when Turva does not show it."""
    return word_picture(_word_original(safety_file, actor, source_id, version), number)


# ------------------------------------------------------------------ reading


def _read(
    source: Source, data: bytes, column_map: dict[str, int | None] | None, extraction_id: str
) -> Extraction:
    """Run the reader for the source's type over its original's bytes."""
    reader = read_pdf if source.original.media_type == "application/pdf" else read_word
    return reader(
        data,
        source_id=source.id,
        source_sha256=source.original.sha256,
        extraction_id=extraction_id,
        column_map=column_map,
        max_bytes=max(settings.SUPPLIER_UPLOAD_MAX_BYTES, source.original.size_bytes),
    )


def preview_extraction(
    safety_file: SafetyFile,
    actor: User,
    source_id: str,
    column_map: dict[str, int | None] | None = None,
) -> tuple[Extraction, str]:
    """What Turva would read, with its guessed map or the CSO's, saving nothing.

    The CSO checks the column map here before any candidate is recorded.
    Only a current team member may, since it reads the supplier's original.
    """
    if not SOURCE_ID.fullmatch(source_id):
        raise ValidationError("That is not a supplier source identifier.")

    with read_evidence(safety_file, actor) as repository:
        if not can_edit(safety_file, actor, repository):
            raise PermissionDenied(
                "Only a current member of this file's clinical safety team may read a supplier's original."
            )
        source = repository.source(source_id)
        data = repository.original(source_id)
        run = _read(source, data, column_map, repository.next_extraction_id(source_id))
        return run, repository.head_sha


def record_extraction(
    safety_file: SafetyFile,
    actor: User,
    source_id: str,
    *,
    column_map: dict[str, int | None],
    expected_head: str,
) -> tuple[Extraction, str]:
    """Read the source again with the CSO's confirmed map, and record the run.

    The reading is repeated here, under the lock, from the original's bytes:
    what is recorded is never a copy the browser sent back.
    """
    if not SOURCE_ID.fullmatch(source_id):
        raise ValidationError("That is not a supplier source identifier.")

    with edit_evidence(safety_file, actor, expected_head) as repository:
        source = repository.source(source_id)
        data = repository.original(source_id)
        run = repository.add_extraction(
            _read(source, data, column_map, repository.next_extraction_id(source_id)),
            author=author_for(actor),
        )
        return run, repository.head_sha


#: What the CSO writes when promoting a supplier item: their own words and scores.
PROMOTION_FIELDS = {
    "title",
    "status",
    "owner",
    "cause",
    "effect",
    "harm",
    "justification",
    "initial",
    "residual",
}


def _promoted_hazard(values: dict, hazard_id: str) -> Hazard:
    """The hazard the CSO wrote, scored by them for this deployment.

    Rejected case 9: the scores come only from what the CSO entered. With
    no initial scores the promotion is refused, never filled from the
    supplier's. The residual scores may wait, as null, until this
    deployment's mitigations are in place (layout rule 14).
    """
    if set(values) - PROMOTION_FIELDS:
        raise ValidationError("A promoted hazard takes only the CSO's words and scores.")
    if missing := {"title", "owner"} - set(values):
        raise ValidationError(f"A promoted hazard needs its {' and '.join(sorted(missing))}.")
    for field in ("initial", "residual"):
        scores = values.get(field)
        if field == "residual" and scores is None:
            continue
        if not isinstance(scores, dict) or set(scores) != {"severity", "likelihood"}:
            raise ValidationError(
                f"A promoted hazard needs the CSO's own {field} severity and likelihood."
            )

    data = {"status": "open", **values}
    data["initial"] = Assessment.from_dict(values["initial"], "initial")
    data["residual"] = (
        Assessment.from_dict(values["residual"], "residual")
        if values.get("residual") is not None
        else None
    )
    today = timezone.localdate()

    return Hazard(id=hazard_id, created=today, updated=today, **data)


def record_supplier_decision(
    safety_file: SafetyFile,
    actor: User,
    source_id: str,
    extraction_id: str,
    *,
    item: str,
    decision: Decision,
    expected_head: str,
    reason: str = "",
    hazard_id: str | None = None,
    hazards: list[str] | None = None,
    new_hazard: dict | None = None,
) -> tuple[ReviewDecision, str]:
    """Record one CSO decision about one supplier item, at the version they opened.

    Only a current member of the file's team may decide. A decision made on
    an older version is refused, never retried against a fresh one (rejected
    case 6): the CSO's draft stays in their browser.

    A promoted hazard's `narrative`, its parts, is proven with
    `proven_narrative()` before anything is written. The hazard is new, so
    every part is written and nothing is kept.

    Raises:
        SaveRefused: The narrative could not be proven, or the hazard log
            could not show a field of the promoted hazard as typed. Nothing
            was saved.
    """
    if not SOURCE_ID.fullmatch(source_id):
        raise ValidationError("That is not a supplier source identifier.")
    if decision == "promoted" and new_hazard is None:
        raise ValidationError("A promotion needs the hazard in the CSO's own words and scores.")

    narrative = None
    if new_hazard is not None:
        new_hazard = dict(new_hazard)
        narrative = new_hazard.pop("narrative", None)
        if "body" in new_hazard:
            raise ValidationError(NARRATIVE_AS_PARTS)

    with edit_evidence(safety_file, actor, expected_head) as repository:
        if new_hazard is not None and "owner" in new_hazard:
            new_hazard = {
                **new_hazard,
                "owner": check_responsible(safety_file, repository, new_hazard["owner"], None),
            }

        promoted = (
            _promoted_hazard(new_hazard, repository.next_hazard_id())
            if new_hazard is not None
            else None
        )
        if promoted is not None and narrative is not None:
            promoted.body = proven_narrative(
                repository, promoted, narrative, stored="", version=expected_head
            )
        if promoted is not None:
            check_shown_as_typed(promoted)
        recorded = repository.record_decision(
            source_id,
            extraction_id,
            item,
            decision,
            author=author_for(actor),
            opened_version=expected_head,
            reason=reason,
            hazard_id=hazard_id,
            hazards=hazards,
            new_hazard=promoted,
        )
        return recorded, repository.head_sha

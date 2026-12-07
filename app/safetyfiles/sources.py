"""Supplier sources for the API: upload, withdraw, list and download.

The storage layer does the work; this module adds who may do it, through the
shared access services, and supplies the original store from Django's
`STORAGES["supplier_originals"]` (ADR 0009). Like the hazard services, it
writes to Git under the file, organisation and user row locks and the
opened-version check, and never to a database row.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from typing import TYPE_CHECKING

import yaml
from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.core.files.base import ContentFile
from django.core.files.storage import Storage, storages
from django.utils import timezone

from app.accounts.models import User
from app.safetyfiles.access import can_edit, edit_evidence, read_evidence
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.services import author_for
from safety_file.errors import GitError, OriginalMismatchError, ValidationError
from safety_file.models import Assessment, Hazard
from safety_file.repository import ReviewDecision
from safety_file.sources import Extraction, Source
from safety_file.sources.models import Decision
from safety_file.sources.pdf import read_pdf
from safety_file.sources.store import sha256_of
from safety_file.sources.word import read_word

if TYPE_CHECKING:
    from safety_file.repository import SafetyFileRepository

FULL_COMMIT = re.compile(r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")
SOURCE_ID = re.compile(r"^SRC-[0-9]{3}$")


class StorageOriginalStore:
    """The original store on a Django storage: a private folder by default.

    Each original is named `<first two characters>/<sha256>`. The bytes are
    checked against the checksum before they are filed and every time they
    are read, so a changed original is never served.
    """

    def __init__(self, storage: Storage) -> None:
        self.storage = storage

    @staticmethod
    def _name(sha256: str) -> str:
        if not re.fullmatch(r"[0-9a-f]{64}", sha256):
            raise ValueError("An original is filed under 64 lowercase hexadecimal characters")
        return f"{sha256[:2]}/{sha256}"

    def put(self, sha256: str, data: bytes) -> None:
        name = self._name(sha256)
        if sha256_of(data) != sha256:
            raise OriginalMismatchError("These bytes do not match the checksum they were given")
        if self.storage.exists(name):
            if self.check(sha256):
                return
            raise OriginalMismatchError(
                f"An original filed under {sha256} no longer matches it. "
                "Ask an administrator to inspect the original store."
            )

        saved = self.storage.save(name, ContentFile(data))
        # A storage may rename rather than overwrite; this one must not.
        if saved != name or not self.check(sha256):
            self.storage.delete(saved)
            raise OriginalMismatchError("The original could not be filed whole. Nothing was kept.")

    def get(self, sha256: str) -> bytes:
        name = self._name(sha256)
        if not self.storage.exists(name):
            raise FileNotFoundError(f"No original is filed under {sha256}")
        with self.storage.open(name, "rb") as stream:
            data = stream.read()
        if sha256_of(data) != sha256:
            raise OriginalMismatchError(
                f"The original filed under {sha256} no longer matches its checksum. "
                "It is not shown, so no one compares against different bytes."
            )
        return data

    def check(self, sha256: str) -> bool:
        # Any failure to read the original whole, including a permission
        # error, means it cannot be shown: unavailable, never assumed present.
        try:
            self.get(sha256)
        except OSError, OriginalMismatchError:
            return False
        return True


def original_store() -> StorageOriginalStore:
    return StorageOriginalStore(storages["supplier_originals"])


def originals_available(sources: list[Source]) -> dict[str, bool]:
    """Whether each source's original is in the store, whole.

    After a restore, a safety file can come back without its originals. A
    source whose original is missing or changed is reported as such, never
    shown as present.
    """
    store = original_store()
    return {source.id: store.check(source.original.sha256) for source in sources}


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
    reason: str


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
    is read. The first upload to a file-team file makes the explicit upgrade
    to layout version 3, in its own commit; a version-1 file is refused.
    """
    if no_patient_data is not True:
        raise ValidationError(
            "Confirm the document holds no patient data before uploading it. Nothing was written."
        )
    with edit_evidence(safety_file, actor, expected_head) as repository:
        author = author_for(actor)
        # The first upload makes the layout upgrade, but only once nothing
        # can refuse it: a refused upload writes nothing (rejected cases 2, 3).
        source = repository.add_source(
            data,
            store=original_store(),
            author=author,
            title=details.title,
            supplier=details.supplier,
            supplier_reference=details.supplier_reference,
            supplier_version=details.supplier_version,
            supplier_date=details.supplier_date,
            supplied_filename=supplied_filename,
            reason=details.reason,
            supersedes=supersedes,
            confirm_clash=confirm_clash,
            max_bytes=settings.SUPPLIER_UPLOAD_MAX_BYTES,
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
                "Only a current member of this file's team may download a supplier's original."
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
        return Original(data=original_store().get(source.original.sha256), source=source)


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
                "Only a current member of this file's team may read a supplier's original."
            )
        source = repository.source(source_id)
        data = original_store().get(source.original.sha256)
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
        data = original_store().get(source.original.sha256)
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
    "body",
    "initial",
    "residual",
}


def _promoted_hazard(values: dict, hazard_id: str) -> Hazard:
    """The hazard the CSO wrote, scored by them for this deployment.

    Rejected case 9: the scores come only from what the CSO entered. With
    none, the promotion is refused, never filled from the supplier's.
    """
    if set(values) - PROMOTION_FIELDS:
        raise ValidationError("A promoted hazard takes only the CSO's words and scores.")
    if missing := {"title", "owner"} - set(values):
        raise ValidationError(f"A promoted hazard needs its {' and '.join(sorted(missing))}.")
    for field in ("initial", "residual"):
        scores = values.get(field)
        if not isinstance(scores, dict) or set(scores) != {"severity", "likelihood"}:
            raise ValidationError(
                f"A promoted hazard needs the CSO's own {field} severity and likelihood."
            )

    data = {"status": "open", **values}
    data["initial"] = Assessment.from_dict(values["initial"], "initial")
    data["residual"] = Assessment.from_dict(values["residual"], "residual")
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
    """
    if not SOURCE_ID.fullmatch(source_id):
        raise ValidationError("That is not a supplier source identifier.")
    if decision == "promoted" and new_hazard is None:
        raise ValidationError("A promotion needs the hazard in the CSO's own words and scores.")

    with edit_evidence(safety_file, actor, expected_head) as repository:
        promoted = (
            _promoted_hazard(new_hazard, repository.next_hazard_id())
            if new_hazard is not None
            else None
        )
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

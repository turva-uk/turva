"""Capture committed evidence, render out of process, atomically cache by source.

No rendering runs in a live safety-file working tree. Repository configuration,
plugins, hooks, remote resources and arbitrary pages are not build inputs.
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from importlib.metadata import version
from pathlib import Path

from django.conf import settings

import safety_file
from app.safetyfiles.blocks import shown_source
from app.safetyfiles.documents import SiteReading, page_reader, shown_reading, site_reading_at
from app.safetyfiles.narratives import (
    NARRATIVE_UNAVAILABLE_MESSAGES,
    narrative_path,
    stored_narrative,
)
from app.safetyfiles.pdf_contract import PDF_PAGES, PDFExportError
from app.safetyfiles.plain_fields import first_unfaithful, pdf_readings
from app.safetyfiles.workshops import MINUTES_SOURCE_PATH
from safety_file import SafetyFileRepository
from safety_file.errors import StaleVersionError
from safety_file.git import Commit
from safety_file.models import Hazard, Mitigation
from safety_file.render import draws_callouts, is_current_hazard_log


@dataclass(frozen=True)
class PDFDownload:
    path: Path
    source_commit: str
    cached: bool


def contributors(history: list[Commit]) -> list[dict[str, str]]:
    """Each person who made a commit, once, by the name they last used, sorted by name.

    Args:
        history: The file's commits, newest first, up to the exported version.

    Returns:
        One name and email per address.
    """
    people: dict[str, dict[str, str]] = {}

    for commit in history:
        address = commit.author_email.casefold()
        if address not in people:
            people[address] = {"name": commit.author_name, "email": commit.author_email}

    return sorted(people.values(), key=lambda person: (person["name"].casefold(), person["email"]))


def _narrative(
    repository: SafetyFileRepository, record: Hazard | Mitigation, site: SiteReading | None
) -> dict:
    """A narrative as the download draws it: its Markdown, and whether to format it.

    The Markdown is the narrative with every part an editor would lock
    written as raw text, as the page reads it. It is formatted only where
    the page draws all of it, with nothing unsupported; otherwise the
    download prints its source under a warning.
    """
    source = stored_narrative(record.body)
    reading = shown_reading(
        source,
        narrative_path(repository, record),
        messages=NARRATIVE_UNAVAILABLE_MESSAGES,
        site=site,
    )

    return {
        "source": shown_source(source, site),
        "formatted": reading["available"] is True and reading["unsupported"] == 0,
    }


def _workshops(repository: SafetyFileRepository, site: SiteReading | None) -> list[dict]:
    """Every workshop recorded, newest held first, with its minutes, as the download draws them.

    The order is the Workshops page's: newest held first, and of two held
    the same day, the one recorded later first. Each workshop's minutes are
    sent as a narrative is, formatted only where its page draws all of them
    with nothing unsupported, and otherwise printed as written under a
    warning (ADR 0017). They are read inside the export's snapshot, so they
    are the minutes at the exported version (ADR 0005).
    """
    sent: list[dict] = []

    for number, workshop in enumerate(repository.workshops().workshops, start=1):
        minutes = repository.workshop_minutes(number) or ""
        reading = shown_reading(minutes, MINUTES_SOURCE_PATH, site=site) if minutes else None
        sent.append(
            {
                "id": f"workshop-{number}",
                "number": number,
                "held_on": workshop.held_on.isoformat(),
                "next_due_by": workshop.next_due_by.isoformat() if workshop.next_due_by else None,
                "title": workshop.title,
                "attendees": list(workshop.attendees),
                "recorded_by": workshop.recorded_by.name,
                "recorded_at": workshop.recorded_at,
                "body": minutes,
                "narrative": {
                    "source": shown_source(minutes, site),
                    "formatted": reading is not None
                    and reading["available"] is True
                    and reading["unsupported"] == 0,
                },
            }
        )

    sent.sort(key=lambda workshop: workshop["number"], reverse=True)
    sent.sort(key=lambda workshop: workshop["held_on"], reverse=True)

    return sent


def exporter_fingerprint() -> str:
    """Changes to code, CSS, scope or renderer versions invalidate old output."""
    source = Path(__file__).parent
    digest = hashlib.sha256()
    # `blocks.py` and `documents.py` say which parts are locked, and so
    # shown as raw text in the download. `plain_fields.py` says whether the
    # hazard log's fields read as typed, so whether a PDF is made at all.
    for name in (
        "blocks.py",
        "documents.py",
        "pdf_contract.py",
        "pdf_export.py",
        "pdf_worker.py",
        "pdf-print.css",
        "plain_fields.py",
        "narratives.py",
        # Where the minutes are read as if they sat, so how their links read.
        "workshops.py",
    ):
        digest.update((source / name).read_bytes())
    digest.update((source.parent / "requirements.txt").read_bytes())
    digest.update(sys.version.encode())
    package = Path(safety_file.__file__).parent
    for path in sorted(package.rglob("*.py")):
        # The storage layer and its subpackages, such as `sources`, shape the
        # export; their tests do not.
        if "tests" not in path.relative_to(package).parts:
            digest.update(path.read_bytes())
    for package in ("zensical", "weasyprint", "beautifulsoup4"):
        digest.update(f"{package}={version(package)}".encode())
    return digest.hexdigest()[:20]


def complete_pdf(path: Path) -> bool:
    if not path.is_file() or not 100 <= path.stat().st_size <= 25 * 1024**2:
        return False
    with path.open("rb") as stream:
        if stream.read(5) != b"%PDF-":
            return False
        stream.seek(-16, os.SEEK_END)
        return stream.read().rstrip().endswith(b"%%EOF")


def run_pdf_worker(job: dict, directory: Path) -> Path:
    input_path = directory / "input.json"
    output_path = directory / "document.pdf"
    input_path.write_text(json.dumps(job), encoding="utf-8")
    try:
        subprocess.run(  # noqa: S603 - fixed Python module, server-generated paths  # nosec B603
            [sys.executable, "-m", "app.safetyfiles.pdf_worker", str(input_path), str(output_path)],
            cwd=settings.BASE_DIR,
            # Do not forward database credentials, Django secrets or API keys to
            # the build process. It needs only Python imports and system fonts.
            env={
                "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
                "HOME": str(directory),
                "LANG": "C.UTF-8",
                "RAYON_NUM_THREADS": "2",
            },
            capture_output=True,
            text=True,
            check=True,
            timeout=90,
        )
    except subprocess.CalledProcessError as exc:
        # Only our controlled exception messages reach the API, never build
        # logs containing private source text or a Python traceback.
        if exc.returncode == 2:
            try:
                detail = json.loads(exc.stdout)["detail"]
            except ValueError, KeyError, TypeError:
                detail = "The PDF build failed. No download was produced."
            raise PDFExportError(detail) from None
        raise PDFExportError("The PDF build failed. No download was produced.") from None
    except subprocess.TimeoutExpired:
        raise PDFExportError(
            "The PDF build exceeded its time limit. No download was produced."
        ) from None
    if not complete_pdf(output_path):
        raise PDFExportError(
            "The renderer did not produce a complete PDF. No download is available."
        )
    return output_path


def _site_shows_marks(repository: SafetyFileRepository, head: str) -> bool:
    """Whether the file's site at *head* shows underline and strikethrough.

    Settings Turva cannot read count as no: the download is then built with
    `STRICT_EXTENSIONS` alone, as before underline and strikethrough.
    """
    site = site_reading_at(repository, head)

    return site is not None and site.marks


def safety_file_pdf(repository: SafetyFileRepository, *, expected_head: str) -> PDFDownload:
    """Return a PDF of the opened committed version, never a newer guessed state.

    The API authorises the visible index row before calling. All source data is
    captured under a clean-tree snapshot; the slow build then releases readers
    and writers and uses only that immutable capture. Competing cache misses
    can build independently; atomic replacement prevents partial downloads.
    """
    fingerprint = exporter_fingerprint()
    with repository.snapshot():
        head = repository.head_sha
        if head != expected_head:
            raise StaleVersionError(
                "This safety file changed after the page opened. Reload it before downloading the latest PDF."
            )
        manifest = repository.manifest
        if manifest.standard != "DCB0160" or manifest.template != "dcb0160-deployment":
            raise PDFExportError(
                "PDF export currently supports the DCB0160 deployment template only."
            )
        problems = repository.validate()
        if problems:
            raise PDFExportError(
                "This safety file does not validate. Resolve the recorded problems before exporting."
            )
        # The manifest UUID is validated by the index, but hash it as a path
        # component as well: repository metadata is not a trusted filename.
        identity = hashlib.sha256(manifest.project_id.encode()).hexdigest()
        cache = Path(settings.SAFETY_FILE_EXPORT_ROOT) / identity
        cache.mkdir(parents=True, exist_ok=True, mode=0o700)
        target = cache / f"{head}-{fingerprint}.pdf"
        if complete_pdf(target):
            return PDFDownload(target, head, True)
        commit = repository.history(limit=1)[0]
        hazards = repository.hazards()
        mitigations = repository.mitigations()
        pages = {path: repository.version_at(head, f"docs/{path}") for path, _ in PDF_PAGES}
        if not is_current_hazard_log(
            pages["hazards/index.md"],
            hazards=hazards,
            mitigations=mitigations,
            name=manifest.name,
            callouts=draws_callouts(repository.site_settings_at(head)),
        ):
            raise PDFExportError(
                "The committed hazard log does not match the current canonical assessments. Ask an administrator to inspect it and record a corrected version before exporting."
            )
        site = site_reading_at(repository, head)
        unfaithful = first_unfaithful(hazards, mitigations, pdf_readings(site))
        if unfaithful is not None:
            raise PDFExportError(
                f"Turva cannot show {unfaithful} exactly as recorded in the PDF, so no PDF was "
                "made. Change that field and save it, then export again."
            )
        # Turva draws only what a person can edit, so each part an editor
        # would lock is built as its raw text, as the pages show it.
        pages = {path: shown_source(text, site) for path, text in pages.items()}
        job = {
            "name": manifest.name,
            "head": head,
            "committed_at": commit.committed_at.isoformat(),
            "author_name": commit.author_name,
            "author_email": commit.author_email,
            "pages": pages,
            # Whether the file's own site shows underline and strikethrough at
            # this version, so the download reads its pages as the site does.
            "marks": _site_shows_marks(repository, head),
            # Whether it draws a callout as a box. Where it does not, the
            # download reads `!!! note` as the words typed, as the site does.
            "callouts": site is None or site.callouts,
            "hazards": [
                {**h.to_frontmatter(), "body": h.body, "narrative": _narrative(repository, h, site)}
                for h in hazards
            ],
            "mitigations": [
                {**m.to_frontmatter(), "body": m.body, "narrative": _narrative(repository, m, site)}
                for m in mitigations
            ],
            # The reader the hazard and mitigation pages draw a narrative
            # with, so the download formats each one as its page does.
            "narrative_reader": dict(
                zip(("extensions", "configs"), page_reader(site), strict=True)
            ),
            "team": repository.team().to_dict() if repository.team() else None,
            # Every delegation at this version, removed ones included, so the
            # export shows who has or had access to each mitigation (ADR 0016).
            "delegations": [value.to_dict() for value in repository.delegations().delegations],
            # Every evidence submission at this version and what became of it,
            # replaced ones included, so a reviewer sees what each member sent
            # and who verified or returned it (ADR 0018).
            "evidence": [value.to_dict() for value in repository.evidence().submissions],
            # Every workshop recorded at this version, with its minutes
            # (ADR 0019), so a reviewer sees when the hazards were reviewed,
            # by whom, and what was found.
            "workshops": _workshops(repository, site),
            # Everyone who has made a commit to the file up to this version,
            # so the export names everyone who touched the safety case
            # (ADR 0015), not only those on the team now.
            "contributors": contributors(repository.history(limit=None)),
            # The NDA setting at this version (ADR 0011), so the cover says the
            # copy is not to be shared.
            "under_nda": repository.under_nda,
            # Provenance only: what identifies each supplier document, never
            # the supplier's own text, which stays out of every export.
            "sources": [
                {
                    "id": source.id,
                    "status": source.status,
                    "supplier": source.supplier,
                    "supplier_reference": source.supplier_reference,
                    "supplier_version": source.supplier_version,
                    "supplier_date": (
                        source.supplier_date.isoformat() if source.supplier_date else ""
                    ),
                    "sha256": source.original.sha256,
                }
                for source in (repository.sources() if repository.supports_sources else [])
            ],
        }
    with tempfile.TemporaryDirectory(prefix=".build-", dir=cache) as temporary:
        output = run_pdf_worker(job, Path(temporary))
        output.chmod(0o600)
        output.replace(target)
    return PDFDownload(target, head, False)

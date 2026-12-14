"""Rescan every stored supplier original with the scanner's current signatures.

ADR 0013. Run as `./s/manage scan_supplier_originals`. It covers originals
stored before uploads were scanned, and malware that was unknown when a
document was uploaded, so an administrator reruns it after a signature
update. It changes nothing: removing a document stays the incident
procedure in `docs/docs/supplier-originals.md`. It fails when anything is
found, could not be read or could not be scanned.
"""

from __future__ import annotations

from django.core.management.base import BaseCommand, CommandError

from app.safetyfiles import scanners
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.scanners import LoggedScanner
from safety_file.errors import OriginalMismatchError, SafetyFileError, ScanUnavailableError
from safety_file.sources.scanning import MalwareScanner


class Command(BaseCommand):
    help = "Rescan every stored supplier original for malware. Changes nothing."

    def handle(self, *args: object, **options: object) -> None:
        problems = 0
        scanned = 0

        for safety_file in SafetyFile.objects.order_by("slug"):
            scanner = LoggedScanner(
                scanners.configured_scanner(),
                user_id="scan_supplier_originals",
                safety_file=safety_file.slug,
                purpose="stored original",
            )
            found, count = self._scan_file(safety_file, scanner)
            problems += found
            scanned += count

        self.stdout.write(f"Scanned {scanned} supplier originals. {problems} need attention.")
        if problems:
            raise CommandError(f"{problems} supplier originals need attention: see above.")

    def _scan_file(self, safety_file: SafetyFile, scanner: MalwareScanner) -> tuple[int, int]:
        """Scan one file's originals, reporting each problem. Returns (problems, scanned)."""
        slug = safety_file.slug
        problems = 0
        scanned = 0

        try:
            repository = safety_file.repository()
            with repository.snapshot():
                sources = repository.sources() if repository.supports_sources else []
        except SafetyFileError as exc:
            self.stdout.write(f"UNREADABLE {slug}: {exc}")
            return 1, 0

        for source in sources:
            where = f"{slug} {source.id} sha256={source.original.sha256}"
            try:
                with repository.snapshot():
                    data = repository.original(source.id)
            except (OSError, OriginalMismatchError) as exc:
                self.stdout.write(f"UNREADABLE {where}: {exc}")
                problems += 1
                continue

            try:
                result = scanner.scan(data)
            except ScanUnavailableError as exc:
                self.stdout.write(f"NOT SCANNED {where}: {exc}")
                problems += 1
                continue

            scanned += 1
            if result.verdict == "infected":
                self.stdout.write(f"FOUND {result.signature} in {where}")
                problems += 1

        return problems, scanned

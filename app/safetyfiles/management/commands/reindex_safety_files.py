"""Rebuild the safety file index from the repositories on disk.

`architecture-principles.md` claims the database is "an index over those
repositories ... and it must be rebuildable from them". This command is what
makes that a fact rather than an aspiration, and it has two real uses:

- recovering a row lost because indexing failed after the repository was written
- restoring the index after a database loss, from a backup of the repositories
  alone

It is also the honest test of the architecture. If this command cannot
reconstruct a usable index, then something has been allowed to live only in the
database, and that is the invariant breaking.
"""

from __future__ import annotations

from pathlib import Path

import yaml
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from app.accounts.models import User
from app.organisations.models import Organisation
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.sources import originals_available
from safety_file import SafetyFileRepository
from safety_file.errors import SafetyFileError


class Command(BaseCommand):
    help = "Rebuild the safety file index from the repositories on disk."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--owner",
            help=(
                "Email address to assign as owner for repositories with no "
                "existing index row. Ownership is deployment state, not safety "
                "evidence, so it cannot be recovered from the repository."
            ),
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report what would change without writing anything.",
        )

    def handle(self, *args, **options) -> None:
        root = Path(settings.SAFETY_FILE_ROOT)
        if not root.is_dir():
            raise CommandError(f"Safety file root does not exist: {root}")

        fallback_owner = None
        if options["owner"]:
            try:
                fallback_owner = User.objects.get(email__iexact=options["owner"])
            except User.DoesNotExist as exc:
                raise CommandError(f"No user with email {options['owner']}") from exc

        adopted, updated, skipped, missing = [], [], [], []
        # A restore can bring back a safety file without the supplier
        # originals it records (ADR 0009). Reported, never assumed present.
        originals_missing: list[tuple[str, str, str]] = []

        for path in sorted(p for p in root.iterdir() if p.is_dir()):
            try:
                repository = SafetyFileRepository(path)
                with repository.snapshot():
                    manifest = repository.manifest
                    team = repository.team()
            except SafetyFileError as exc:
                skipped.append((path.name, str(exc)))
                continue

            # Separate from the index rebuild: a damaged source record is
            # reported, and never stops the file itself being indexed.
            try:
                with repository.snapshot():
                    sources = repository.sources() if repository.supports_sources else []
            except SafetyFileError as exc:
                originals_missing.append(
                    (path.name, "", f"could not check its supplier originals: {exc}")
                )
                sources = []
            available = originals_available(sources)
            originals_missing.extend(
                (path.name, source.id, source.original.sha256)
                for source in sources
                if not available[source.id]
            )

            existing = (
                SafetyFile.objects.select_related("organisation_unit")
                .filter(id=manifest.project_id)
                .first()
            )
            organisation_unit = (
                Organisation.objects.filter(pk=team.organisation_id).first() if team else None
            )
            if existing and existing.team_managed and not team:
                skipped.append(
                    (
                        path.name,
                        "refusing to turn a team-managed file back into legacy owner access; inspect the restored version",
                    )
                )
                continue

            if existing is None:
                if fallback_owner is None:
                    skipped.append((path.name, "no index row and no --owner given to assign one"))
                    continue
                # The slug is the directory name and is unique, so a row for a
                # *different* project already holding it blocks adoption. This
                # happens when a repository is rebuilt in place: the new
                # manifest carries a new project id while the old row still
                # claims the directory.
                #
                # Reported rather than resolved. This command recovers an index
                # from the repositories; deciding that an existing row is
                # obsolete and deleting it is a different and more destructive
                # act than recovery, and not one to perform silently.
                clash = SafetyFile.objects.filter(slug=path.name).first()
                if clash is not None:
                    skipped.append(
                        (
                            path.name,
                            f"the directory is already indexed as project {clash.id}, but the "
                            f"manifest says {manifest.project_id}. The repository was probably "
                            f"rebuilt in place. Remove the old row if it is obsolete.",
                        )
                    )
                    continue
                adopted.append((path.name, manifest.name))
                if not options["dry_run"]:
                    with transaction.atomic():
                        SafetyFile.objects.create(
                            id=manifest.project_id,
                            slug=path.name,
                            name=manifest.name,
                            standard=manifest.standard,
                            organisation=team.organisation_name
                            if team
                            else _organisation_from(path),
                            owner=fallback_owner,
                            team_managed=team is not None,
                            organisation_unit=organisation_unit,
                        )
            else:
                metadata = {
                    "name": manifest.name,
                    "standard": manifest.standard,
                    "slug": path.name,
                    "team_managed": team is not None,
                    "organisation_unit": organisation_unit,
                    "organisation": team.organisation_name if team else existing.organisation,
                }
                if any(getattr(existing, field) != value for field, value in metadata.items()):
                    updated.append((path.name, existing.name, manifest.name))
                    if not options["dry_run"]:
                        for field, value in metadata.items():
                            setattr(existing, field, value)
                        # Rebuild indexes only, never memberships/appointments.
                        existing.save(update_fields=list(metadata))

        for row in SafetyFile.objects.all():
            if not row.exists_on_disk:
                missing.append((row.slug, str(row.repository_path)))

        self._report(
            adopted, updated, skipped, missing, originals_missing, dry_run=options["dry_run"]
        )

    def _report(
        self, adopted, updated, skipped, missing, originals_missing, *, dry_run: bool
    ) -> None:
        verb = "Would adopt" if dry_run else "Adopted"
        for name, title in adopted:
            self.stdout.write(self.style.SUCCESS(f"{verb} {name}: {title}"))
        verb = "Would update" if dry_run else "Updated"
        for name, was, now in updated:
            self.stdout.write(
                f"{verb} {name}: {was!r} -> {now!r}"
                if was != now
                else f"{verb} {name}: metadata/index binding for {now!r}"
            )
        for name, reason in skipped:
            self.stdout.write(self.style.WARNING(f"Skipped {name}: {reason}"))
        for slug, path in missing:
            self.stdout.write(
                self.style.ERROR(
                    f"Indexed but not on disk: {slug} (expected at {path}). The "
                    "repository is the record - restore it rather than deleting "
                    "the row."
                )
            )

        for slug, source_id, detail in originals_missing:
            if not source_id:
                self.stdout.write(self.style.ERROR(f"{slug} {detail}"))
                continue
            self.stdout.write(
                self.style.ERROR(
                    f"Supplier original missing: {slug} {source_id} (SHA-256 {detail}). "
                    "Restore it to the original store from the same backup; Turva "
                    "reports this source's original as unavailable until then."
                )
            )

        self.stdout.write(
            f"\n{len(adopted)} adopted, {len(updated)} updated, "
            f"{len(skipped)} skipped, {len(missing)} missing from disk, "
            f"{len(originals_missing)} supplier originals missing."
            + (" Dry run: nothing was written." if dry_run else "")
        )


def _organisation_from(path: Path) -> str:
    """Recover the organisation from the repository's mkdocs copyright line.

    Organisation is not in the manifest, which is a gap in the on-disk schema
    rather than a gap here: a safety file should say which organisation it
    belongs to without reference to any database. Recorded in the roadmap.
    """
    config = path / "mkdocs.yml"
    if not config.is_file():
        return ""
    try:
        return str(yaml.safe_load(config.read_text(encoding="utf-8")).get("copyright", ""))
    except yaml.YAMLError:
        return ""

"""Move an older safety file onto the site settings a new one is made with.

Each run that commits is a commit to the file's history, attributed to the
named person, so the command lists what would change first and commits only
when asked with `--commit`. See `app/safetyfiles/site_settings.py`.
"""

from __future__ import annotations

import difflib

from django.core.exceptions import PermissionDenied
from django.core.management.base import BaseCommand, CommandError, CommandParser

from app.accounts.models import User
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.site_settings import (
    SettingsNotChanged,
    SettingsUpdate,
    planned_update,
    update_site_settings,
)
from safety_file.errors import SafetyFileError


class Command(BaseCommand):
    help = (
        "List what moving an older safety file onto a new file's site settings would "
        "change, and commit it with --commit."
    )

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("slug", help="The safety file's slug.")
        parser.add_argument(
            "--author",
            required=True,
            help="The email address of the person the commit is attributed to, who must "
            "be able to edit the file.",
        )
        parser.add_argument(
            "--commit",
            action="store_true",
            help="Commit the new settings. Without it, nothing is written.",
        )

    def handle(self, *args: object, **options: object) -> None:
        slug, email = str(options["slug"]), str(options["author"])

        try:
            safety_file = SafetyFile.objects.get(slug=slug)
        except SafetyFile.DoesNotExist as error:
            raise CommandError(f"There is no safety file {slug}.") from error
        try:
            actor = User.objects.get(email__iexact=email)
        except User.DoesNotExist as error:
            raise CommandError(f"There is no user with the email address {email}.") from error

        repository = safety_file.repository()
        head = repository.head_sha

        try:
            update = planned_update(repository, head)
        except SettingsNotChanged as error:
            raise CommandError(f"Nothing was written. {error}") from error

        if update is None:
            self.stdout.write(f"{slug} is already on the new settings. Nothing was written.")
            return

        self._report(slug, update)
        if not options["commit"]:
            self.stdout.write("Nothing was written. Run again with --commit to commit it.")
            return

        try:
            commit = update_site_settings(safety_file, actor, expected_head=head)
        except PermissionDenied as error:
            raise CommandError(f"Nothing was written. {error}") from error
        except SafetyFileError as error:
            raise CommandError(f"Nothing was written. {error}") from error

        self.stdout.write(
            self.style.SUCCESS(f"Committed {commit} to {slug}, as {actor.email}.")
            if commit
            else "Nothing changed, so nothing was committed."
        )

    def _report(self, slug: str, update: SettingsUpdate) -> None:
        self.stdout.write("mkdocs.yml would become:")
        for line in difflib.unified_diff(
            (update.previous or "").splitlines(),
            update.settings.splitlines(),
            "mkdocs.yml now",
            "mkdocs.yml after",
            lineterm="",
        ):
            self.stdout.write(line)
        self.stdout.write(f"Moving {slug} onto a new safety file's site settings changes:")
        if update.log_changes:
            self.stdout.write(
                "- The hazard log: its warnings become words, the first sentence bold."
            )
        for change in update.changes:
            self.stdout.write(
                f"- {change.path}, part {change.part}: {change.before} becomes "
                f"{change.after}. It starts: {change.first_line}"
            )
        for path in update.whole_pages:
            self.stdout.write(f"- {path}: Turva cannot open it in parts. Read it through.")
        if not update.changes and not update.whole_pages and not update.log_changes:
            self.stdout.write("- Nothing any reader shows.")

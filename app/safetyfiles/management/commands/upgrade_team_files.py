"""Give older safety files' team records the `members` list they now need.

ADR 0015 made `members` a required list in `.turva/team.yaml` and chose no
upgrade, because no live safety file existed: local and test files were to be
recreated. A file written before then cannot have its team read, so it grants
nothing and its organisation's CSOs see it listed as unavailable. This command
adds the empty list to each such file in one commit attributed to a named
person, then rebuilds the index, so the files can be read again without being
recreated.

It runs only on a development stack or on the test deployment at
test.turva.org, and refuses anywhere else, production included: an upgrade
there is a decision about live evidence, and would need its own review.

Without `--apply` it changes nothing and lists what it would upgrade.
"""

from __future__ import annotations

from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError, CommandParser

from app.accounts.models import User
from app.safetyfiles.services import author_for
from safety_file import SafetyFileRepository
from safety_file.errors import SafetyFileError
from safety_file.repository import lacks_members_list

TEST_DEPLOYMENT_HOST = "test.turva.org"

Environment = Literal["development", "test"]


def maintenance_environment() -> Environment | None:
    """Where this command is running, when that is somewhere it may run.

    A development stack runs with `DEBUG` on and a `localhost` address. The
    test deployment runs at test.turva.org. Anything else, including an
    address that cannot be read, is treated as production, so the command
    refuses rather than guess.

    Returns:
        "development" or "test", or None where the command must not run.
    """
    host = urlsplit(settings.SITE_BASE_URL).hostname or ""

    if host == TEST_DEPLOYMENT_HOST:
        return "test"
    if settings.DEBUG and (host == "localhost" or host.endswith(".localhost")):
        return "development"

    return None


class Command(BaseCommand):
    help = (
        "Add the members list to older safety files' team records, on a development "
        "stack or test.turva.org only. Lists what it would change unless given --apply."
    )

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--author",
            required=True,
            help="Email address of the active account each commit is attributed to.",
        )
        parser.add_argument(
            "--apply",
            action="store_true",
            help="Commit the upgrades and rebuild the index. Without it nothing is changed.",
        )

    def handle(self, *args: object, **options: object) -> None:
        environment = maintenance_environment()
        if environment is None:
            raise CommandError(
                "This command runs only on a development stack or on test.turva.org. "
                "Nothing was changed."
            )

        email = str(options["author"])
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if user is None:
            raise CommandError(
                f"No active account has the email address {email}. Nothing was changed."
            )

        apply = bool(options["apply"])
        root = Path(settings.SAFETY_FILE_ROOT)
        older = [
            folder
            for folder in sorted(root.iterdir() if root.is_dir() else [])
            if folder.is_dir() and lacks_members_list(folder)
        ]

        upgraded = self._upgrade(older, user, apply)

        if apply and upgraded:
            call_command("reindex_safety_files", stdout=self.stdout, stderr=self.stderr)

        self._summarise(environment, len(older), upgraded, apply)

    def _upgrade(self, older: list[Path], user: User, apply: bool) -> int:
        """Upgrade each folder, or say it would, and count the upgrades made."""
        author = author_for(user)
        upgraded = 0

        for folder in older:
            if not apply:
                self.stdout.write(f"Would upgrade {folder.name}")
                continue

            try:
                sha = SafetyFileRepository(folder).add_members_list(author)
            except SafetyFileError as exc:
                self.stdout.write(f"Skipped {folder.name}: {exc}")
                continue

            upgraded += 1
            self.stdout.write(f"Upgraded {folder.name}: {sha[:8]}")

        return upgraded

    def _summarise(self, environment: Environment, found: int, upgraded: int, apply: bool) -> None:
        if not found:
            self.stdout.write(f"No older team records found ({environment}).")
        elif apply:
            self.stdout.write(
                f"{upgraded} of {found} older team record(s) upgraded ({environment})."
            )
        else:
            self.stdout.write(
                f"{found} older team record(s) found ({environment}). "
                "Nothing was changed: add --apply to upgrade them."
            )

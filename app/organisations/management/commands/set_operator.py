"""Make an account the operator, who adds organisations, or stop it being one.

Granted only here, on the server, never in the interface, so being the
operator always traces back to someone with access to the server.
"""

from __future__ import annotations

from argparse import ArgumentParser

from django.contrib.auth.models import Permission
from django.core.management.base import BaseCommand, CommandError

from app.accounts.models import User
from app.organisations.services import OPERATOR_PERMISSION


class Command(BaseCommand):
    help = (
        "Make an existing, verified account the operator, who can add organisations. "
        "--remove stops it being one."
    )

    def add_arguments(self, parser: ArgumentParser) -> None:
        parser.add_argument("--email", required=True, help="The account's email address.")
        parser.add_argument(
            "--remove", action="store_true", help="Stop the account being the operator."
        )

    def handle(self, *args: object, **options: object) -> None:
        email = str(options["email"])
        user = User.objects.filter(email__iexact=email).first()
        if user is None:
            raise CommandError(f"No account uses {email}.")

        app_label, codename = OPERATOR_PERMISSION.split(".")
        permission = Permission.objects.get(content_type__app_label=app_label, codename=codename)

        if options["remove"]:
            user.user_permissions.remove(permission)
            self.stdout.write(f"{user.email} is no longer an operator.")
            if user.is_superuser:
                self.stdout.write(
                    "They are a superuser, so they can still add organisations "
                    "until that is removed."
                )
            return

        if not user.is_active or not user.is_verified:
            raise CommandError(
                f"{user.email} is not an active account with a confirmed email address."
            )

        user.user_permissions.add(permission)
        self.stdout.write(
            f"{user.email} is now an operator. Operators can add organisations; this grants "
            "no membership, CSO appointment or access to a safety file."
        )

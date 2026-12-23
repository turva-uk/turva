"""The system check that stops a production installation sending email only to its log.

With the console backend, every invitation, email confirmation, password
reset link and malware scanner alert is written to the log and sent to no
one. In development that is the point. In production nobody reads the log,
the account links in it are secrets, and the scanner alert that TH-012
counts as a control reaches nobody.
"""

from __future__ import annotations

from django.conf import settings
from django.core.checks import CheckMessage, Error, register

from app.config.settings import CONSOLE_MAIL_BACKEND


@register()
def email_is_sent(app_configs: object = None, **kwargs: object) -> list[CheckMessage]:
    """Stop a production installation from starting with console email.

    The in-memory backend is left alone: CI runs its stack with `DEBUG` off
    and that backend, and nobody chooses it on a server by accident, since
    the console is the default.
    """
    if settings.DEBUG:
        return []

    if settings.MAILERS["default"]["BACKEND"] != CONSOLE_MAIL_BACKEND:
        return []

    return [
        Error(
            "Email would only be written to the log, so invitations, password reset "
            "links and malware scanner alerts would reach no one.",
            hint=(
                "Set EMAIL_BACKEND to django.core.mail.backends.smtp.EmailBackend, "
                "with SMTP_HOST, SMTP_FROM_ADDRESS and, where the server needs them, "
                "SMTP_USER and SMTP_PASSWORD."
            ),
            id="accounts.E001",
        )
    ]

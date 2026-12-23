"""Send a styled email through Django's mail backend.

The one place a rendered email leaves Turva. It renders the template with
:func:`app.emails.render.render_email`, then sends the plain text as the
body with the HTML beside it, so a client that shows no HTML still gets
the whole message. Images load from ``FRONTEND_BASE_URL``, where the
frontend serves ``frontend/public/email/``.

This is the only module in the package that imports Django. The renderer
and the theme stay free of it, so their tests need no database.
"""

from email.utils import formataddr, parseaddr
from typing import Any

from django.conf import settings
from django.core.mail import EmailMultiAlternatives

from app.emails.render import render_email


def sender(from_name: str) -> str:
    """The From header: the theme's name beside the sending address.

    Args:
        from_name: The name an inbox shows, such as ``"Turva"``.

    Returns:
        ``DEFAULT_FROM_EMAIL``'s address with *from_name* as its display
        name, such as ``"Turva <noreply@turva.org>"``. Any name already in
        the setting is replaced, so every email shows the same sender.
    """
    _, address = parseaddr(settings.DEFAULT_FROM_EMAIL)

    return formataddr((from_name, address))


def send_rendered(template: str, context: dict[str, Any], to: str) -> None:
    """Render one email and send it to one address.

    Args:
        template: The template's file name under ``app/emails/templates/``,
            such as ``"organisation_invitation.html.j2"``.
        context: The values the template names. Anything missing fails at
            render, before anything is sent.
        to: The recipient's address.

    Raises:
        jinja2.UndefinedError: If the template names a value the context
            does not hold.
        OSError: If the mail backend cannot send it, as an SMTP server
            that cannot be reached raises.
    """
    rendered = render_email(template, context, asset_base_url=settings.FRONTEND_BASE_URL)

    message = EmailMultiAlternatives(
        subject=rendered["subject"],
        body=rendered["text_body"],
        from_email=sender(rendered["from_name"]),
        to=[to],
    )
    message.attach_alternative(rendered["html_body"], "text/html")
    message.send()

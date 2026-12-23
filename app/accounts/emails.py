"""Outgoing account email.

Sent styled, through `app.emails.send.send_rendered`, which uses Django's mail
backend, so the test suite captures messages in `django.core.mail.outbox`
rather than needing an SMTP server. The console is the default backend, so
development prints each email to the log unless `EMAIL_BACKEND` chooses SMTP.
"""

from __future__ import annotations

from django.conf import settings
from django.urls import reverse

from app.accounts.models import User
from app.emails.send import send_rendered


def verification_url(user: User, token: str) -> str:
    """The absolute link a user follows to confirm their email address.

    Built from `SITE_BASE_URL` rather than from a request, because mail is also
    sent from management commands and background work where no request exists.
    """
    path = reverse("accounts:verify", kwargs={"user_id": user.pk, "token": token})
    return f"{settings.SITE_BASE_URL.rstrip('/')}{path}"


def send_verification_email(user: User, token: str) -> None:
    """Send the email confirmation message.

    The caller issues the token, so that a cooldown or already-verified error
    surfaces as a user-visible message rather than a failed send.
    """
    context = {
        "first_name": user.first_name,
        "email": user.email,
        "verification_url": verification_url(user, token),
    }

    send_rendered("verify.html.j2", context, user.email)

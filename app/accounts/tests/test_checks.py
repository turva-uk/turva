"""The start-up check that stops a production installation sending email only to its log."""

from __future__ import annotations

from pytest_django.fixtures import Settings

from app.accounts.checks import email_is_sent
from app.config.settings import CONSOLE_MAIL_BACKEND, MEMORY_MAIL_BACKEND, SMTP_MAIL_BACKEND


def use_backend(settings: Settings, backend: str) -> None:
    """Send through `backend`, as `MAILERS` names it."""
    settings.MAILERS = {"default": {"BACKEND": backend, "OPTIONS": {}}}


def test_production_with_console_email_will_not_start(settings: Settings) -> None:
    settings.DEBUG = False
    use_backend(settings, CONSOLE_MAIL_BACKEND)

    [error] = email_is_sent()

    assert error.id == "accounts.E001"
    assert error.is_serious()
    assert "EMAIL_BACKEND" in error.hint
    assert "SMTP_HOST" in error.hint


def test_production_sending_by_smtp_starts(settings: Settings) -> None:
    settings.DEBUG = False
    use_backend(settings, SMTP_MAIL_BACKEND)

    assert email_is_sent() == []


def test_production_may_keep_email_in_memory_for_ci(settings: Settings) -> None:
    """CI runs its stack with `DEBUG` off and the in-memory backend."""
    settings.DEBUG = False
    use_backend(settings, MEMORY_MAIL_BACKEND)

    assert email_is_sent() == []


def test_development_may_print_email_to_the_log(settings: Settings) -> None:
    settings.DEBUG = True
    use_backend(settings, CONSOLE_MAIL_BACKEND)

    assert email_is_sent() == []


def test_the_check_is_registered() -> None:
    from django.core.checks import registry

    assert email_is_sent in registry.registry.get_checks()

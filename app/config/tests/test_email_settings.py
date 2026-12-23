"""The mail settings: the console unless the environment chooses SMTP.

A wrong value must stop Django at start-up. Django loads a mail backend only
when it first sends, so a typo, or SMTP with no host, would otherwise surface
as an invitation or a scanner alert that never went.
"""

from __future__ import annotations

import pytest

from app.config.settings import (
    CONSOLE_MAIL_BACKEND,
    MAIL_BACKENDS,
    MEMORY_MAIL_BACKEND,
    SMTP_MAIL_BACKEND,
    ConfigurationError,
    mailers_from_environment,
)

MAIL_VARIABLES = (
    "EMAIL_BACKEND",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASSWORD",
    "SMTP_USE_TLS",
    "SMTP_FROM_ADDRESS",
)


@pytest.fixture(autouse=True)
def _no_mail_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    """Start each test from an environment with no mail settings at all."""
    for name in MAIL_VARIABLES:
        monkeypatch.delenv(name, raising=False)


def use_smtp(monkeypatch: pytest.MonkeyPatch) -> None:
    """Choose SMTP with the two settings it needs, and nothing else."""
    monkeypatch.setenv("EMAIL_BACKEND", SMTP_MAIL_BACKEND)
    monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
    monkeypatch.setenv("SMTP_FROM_ADDRESS", "turva@example.test")


def test_the_three_backends_are_console_smtp_and_in_memory() -> None:
    assert MAIL_BACKENDS == (
        "django.core.mail.backends.console.EmailBackend",
        "django.core.mail.backends.smtp.EmailBackend",
        "django.core.mail.backends.locmem.EmailBackend",
    )


def test_nothing_set_gives_the_console_with_no_options() -> None:
    assert mailers_from_environment() == {
        "default": {"BACKEND": CONSOLE_MAIL_BACKEND, "OPTIONS": {}}
    }


def test_a_blank_backend_gives_the_console(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("EMAIL_BACKEND", "  ")

    assert mailers_from_environment()["default"]["BACKEND"] == CONSOLE_MAIL_BACKEND


def test_smtp_defaults_to_port_587_with_tls(monkeypatch: pytest.MonkeyPatch) -> None:
    use_smtp(monkeypatch)

    assert mailers_from_environment() == {
        "default": {
            "BACKEND": SMTP_MAIL_BACKEND,
            "OPTIONS": {
                "host": "smtp.example.test",
                "port": 587,
                "username": "",
                "password": "",  # nosec B105 - no SMTP password is set.
                "use_tls": True,
                "timeout": 30,
            },
        }
    }


def test_smtp_takes_the_port_tls_and_login_that_are_set(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    use_smtp(monkeypatch)
    monkeypatch.setenv("SMTP_PORT", "2525")
    monkeypatch.setenv("SMTP_USE_TLS", "false")
    monkeypatch.setenv("SMTP_USER", "postmaster@example.test")
    monkeypatch.setenv("SMTP_PASSWORD", "test-only-password")

    options = mailers_from_environment()["default"]["OPTIONS"]

    assert options == {
        "host": "smtp.example.test",
        "port": 2525,
        "username": "postmaster@example.test",
        "password": "test-only-password",  # nosec B105 - fictional SMTP login.
        "use_tls": False,
        "timeout": 30,
    }


def test_the_backend_name_is_trimmed(monkeypatch: pytest.MonkeyPatch) -> None:
    use_smtp(monkeypatch)
    monkeypatch.setenv("EMAIL_BACKEND", f"  {SMTP_MAIL_BACKEND} ")

    assert mailers_from_environment()["default"]["BACKEND"] == SMTP_MAIL_BACKEND


@pytest.mark.parametrize("missing", ["SMTP_HOST", "SMTP_FROM_ADDRESS"])
@pytest.mark.parametrize("value", [None, "", "   "])
def test_smtp_without_a_setting_it_needs_stops_start_up(
    monkeypatch: pytest.MonkeyPatch, missing: str, value: str | None
) -> None:
    use_smtp(monkeypatch)
    if value is None:
        monkeypatch.delenv(missing)
    else:
        monkeypatch.setenv(missing, value)

    with pytest.raises(ConfigurationError) as raised:
        mailers_from_environment()

    assert missing in str(raised.value)


@pytest.mark.parametrize(
    "raw",
    [
        "django.core.mail.backends.console.EmailBackends",
        "django.core.mail.backends.dummy.EmailBackend",
        "console",
        "smtp",
    ],
)
def test_an_unknown_backend_stops_start_up(monkeypatch: pytest.MonkeyPatch, raw: str) -> None:
    monkeypatch.setenv("EMAIL_BACKEND", raw)

    with pytest.raises(ConfigurationError) as raised:
        mailers_from_environment()

    message = str(raised.value)
    assert repr(raw) in message
    for backend in MAIL_BACKENDS:
        assert backend in message


@pytest.mark.parametrize("backend", [CONSOLE_MAIL_BACKEND, MEMORY_MAIL_BACKEND])
def test_other_backends_get_no_smtp_options(monkeypatch: pytest.MonkeyPatch, backend: str) -> None:
    """The in-memory backend rejects options it does not recognise."""
    use_smtp(monkeypatch)
    monkeypatch.setenv("EMAIL_BACKEND", backend)

    assert mailers_from_environment() == {"default": {"BACKEND": backend, "OPTIONS": {}}}


@pytest.mark.parametrize("backend", [CONSOLE_MAIL_BACKEND, MEMORY_MAIL_BACKEND])
def test_other_backends_need_no_smtp_settings(
    monkeypatch: pytest.MonkeyPatch, backend: str
) -> None:
    monkeypatch.setenv("EMAIL_BACKEND", backend)

    assert mailers_from_environment()["default"]["BACKEND"] == backend

"""Django settings for Turva.

Configuration comes from the environment, with no defaults for anything whose
wrong value would be unsafe: `SECRET_KEY` and the database credentials have no
fallback, so a misconfigured deployment fails at startup rather than running with
a predictable signing key.

The parse helpers reject malformed values rather than silently defaulting, which
is the same discipline the previous FastAPI `config.py` applied and is worth
keeping: a `DEBUG=yes` that quietly evaluates to False is a production incident.
"""

from __future__ import annotations

import os
from pathlib import Path

# BASE_DIR is the repository root: settings.py is app/config/settings.py, so
# three parents up. `safety_file` and `safety-file-templates` are siblings of
# `app` beneath it.
BASE_DIR = Path(__file__).resolve().parents[2]


class ConfigurationError(Exception):
    """Raised when an environment variable is missing or malformed."""


def env_str(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, default)
    if value is None:
        raise ConfigurationError(f"Missing required environment variable {name}")
    return value


def env_int(name: str, default: int | None = None) -> int:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        if default is None:
            raise ConfigurationError(f"Missing required integer environment variable {name}")
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise ConfigurationError(f"{name} must be an integer, got {raw!r}") from exc


def env_bool(name: str, default: bool | None = None) -> bool:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        if default is None:
            raise ConfigurationError(f"Missing required boolean environment variable {name}")
        return default
    lowered = raw.strip().lower()
    if lowered in {"true", "1", "yes", "on"}:
        return True
    if lowered in {"false", "0", "no", "off"}:
        return False
    raise ConfigurationError(
        f"{name} must be a boolean, got {raw!r}. Accepted: true/false, 1/0, yes/no, on/off"
    )


def env_list(name: str, default: str = "") -> list[str]:
    raw = os.environ.get(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


def env_choice(name: str, choices: tuple[str, ...], default: str) -> str:
    """One of a fixed set of values, trimmed and lower-cased.

    Anything else stops Django at start-up, naming the accepted values, so a
    typo is found at once rather than quietly giving a value nobody chose.
    """
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default

    value = raw.strip().lower()
    if value not in choices:
        accepted = ", ".join(choices)
        raise ConfigurationError(f"{name} must be one of {accepted}, got {raw!r}")

    return value


# --------------------------------------------------------------------- core

SECRET_KEY = env_str("SECRET_KEY")
DEBUG = env_bool("DEBUG", False)

ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", "localhost,127.0.0.1")

# Caddy terminates TLS and proxies to this application, so Django must be told
# that the original request was HTTPS or it will build http:// URLs and reject
# cross-origin POSTs that it should accept.
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS", "https://localhost,http://localhost")
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "django_htmx",
    "app.accounts",
    "app.api",
    "app.organisations",
    "app.safetyfiles",
    "app.reminders",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    # Before CommonMiddleware, as django-cors-headers requires: a redirect
    # issued by CommonMiddleware without CORS headers on it fails the browser's
    # preflight, and the error names the wrong cause.
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "django_htmx.middleware.HtmxMiddleware",
]

ROOT_URLCONF = "app.config.urls"
WSGI_APPLICATION = "app.config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "app" / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# ----------------------------------------------------------------- database

# PostgreSQL only. SQLite is not offered even for tests: the previous
# FastAPI test suite ran on SQLite, which meant a PostgreSQL connection
# regression reached main with every test passing. Tests run against the real
# engine now.
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "HOST": env_str("DB_HOST"),
        "PORT": env_int("DB_PORT", 5432),
        "USER": env_str("DB_USER"),
        "PASSWORD": os.environ.get("DB_PASSWORD", ""),
        "NAME": env_str("DB_DATABASE"),
        "OPTIONS": {
            # Schema isolation, carried over from the previous implementation.
            "options": f"-c search_path={env_str('DB_SCHEMA', 'public')}",
        },
        "TEST": {"NAME": env_str("DB_TEST_DATABASE", "turva_test")},
    }
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ------------------------------------------------------------------- auth

AUTH_USER_MODEL = "accounts.User"

# Sessions live in PostgreSQL, validated by Django's own middleware. This
# replaces the hand-written session table and authentication backend, which did
# the same job with more code.
SESSION_ENGINE = "django.contrib.sessions.backends.db"
SESSION_COOKIE_NAME = env_str("SESSION_COOKIE_NAME", "turva_session")
SESSION_COOKIE_AGE = env_int("SESSION_COOKIE_LIFETIME", 86400)
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
# Sliding expiry, matching the previous behaviour of extending the session on
# every authenticated request.
SESSION_SAVE_EVERY_REQUEST = True

SESSION_COOKIE_SECURE = env_bool("SESSION_COOKIE_SECURE", not DEBUG)
CSRF_COOKIE_SECURE = env_bool("CSRF_COOKIE_SECURE", not DEBUG)

# The React client reads the CSRF token from this cookie and echoes it in the
# `X-CSRFToken` header, so JavaScript has to be able to see it. That is how
# Django's own documented AJAX pattern works and it does not weaken the
# protection: the defence is that an attacker's origin cannot *read* the cookie
# to construct the header, not that the token is secret from the page it was
# issued to.
CSRF_COOKIE_HTTPONLY = False

# A CSRF failure under /api/ answers in JSON, so a client calling `.json()` on
# the response sees the actual problem rather than a parse error.
CSRF_FAILURE_VIEW = "app.config.views.csrf_failure"

LOGIN_URL = "accounts:login"
LOGIN_REDIRECT_URL = "safetyfiles:list"
LOGOUT_REDIRECT_URL = "accounts:login"

# Argon2 first, so new and rehashed passwords use it.
#
# The previous implementation called argon2-cffi directly, producing bare
# `$argon2id$...` hashes. Django prefixes its own with `argon2$`, so those older
# hashes are *not* verifiable by Django without migration. No migration is
# written because Turva is pre-release and has no users: the development
# database held zero rows. If that ever stops being true, this needs a data
# migration before deploying, not a comment.
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2SHA1PasswordHasher",
    "django.contrib.auth.hashers.ScryptPasswordHasher",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 12},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# ---------------------------------------------------------------------- API

# The JSON API the React interface talks to - see ADR 0003.
#
# Session authentication rather than tokens: a session can be revoked
# server-side, which matters for a tool holding an organisation's clinical risk
# assessment, and it means the existing registration, email verification and
# password reset flows keep working unchanged.
#
# SessionAuthentication enforces CSRF on unsafe methods, so the client must send
# `X-CSRFToken`. That is deliberate and must not be worked around by switching
# to an authentication class that skips it.
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    # Authenticated by default. An endpoint that should be public says so
    # explicitly, so forgetting to think about permissions fails closed - the
    # "Fail Secure" principle applied to the one layer where it is cheapest to
    # get wrong.
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_VERSIONING_CLASS": "rest_framework.versioning.NamespaceVersioning",
    "DEFAULT_VERSION": "v1",
    "ALLOWED_VERSIONS": ["v1"],
    "UNAUTHENTICATED_USER": "django.contrib.auth.models.AnonymousUser",
}

if DEBUG:
    # The browsable API is a development convenience only. It renders HTML
    # forms, which is a different surface from the JSON the client uses, and it
    # should not exist in a deployment.
    REST_FRAMEWORK["DEFAULT_RENDERER_CLASSES"] = [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ]

# Vite serves the interface on its own port in development, so the browser
# treats it as a different origin from Django. `CORS_ALLOW_CREDENTIALS` is
# required for the session cookie to be sent at all.
#
# A list of exact origins, never `CORS_ALLOW_ALL_ORIGINS`: with credentials
# allowed, a wildcard would let any site make authenticated requests on a
# signed-in user's behalf. The browser actually refuses that combination, but
# relying on the browser to catch a server misconfiguration is the wrong way
# round.
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "http://localhost:5173")
CORS_ALLOW_CREDENTIALS = True

# ------------------------------------------------------- internationalisation

LANGUAGE_CODE = "en-gb"
TIME_ZONE = "Europe/London"
USE_I18N = True
USE_TZ = True

# -------------------------------------------------------------------- static

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "app" / "static"]

# The manifest storage gives cache-busting hashed filenames, but it *requires*
# `collectstatic` to have run: without the manifest, every `{% static %}` call
# raises. That is right for deployment, where the Dockerfile runs collectstatic
# at build time, and wrong for development, where it would mean rebuilding the
# image after every CSS edit.
#
# CI runs with DEBUG=false and runs collectstatic first, so the manifest path is
# exercised rather than only existing in production.
if DEBUG:
    _staticfiles_backend = "django.contrib.staticfiles.storage.StaticFilesStorage"
else:
    _staticfiles_backend = "whitenoise.storage.CompressedManifestStaticFilesStorage"

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": _staticfiles_backend},
}

# --------------------------------------------------------------------- email

CONSOLE_MAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
SMTP_MAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
MEMORY_MAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"

#: The mail backends Turva starts with. Django loads a backend only when it
#: first sends, so without this check a typo would surface as a failed
#: invitation rather than at start-up.
MAIL_BACKENDS = (CONSOLE_MAIL_BACKEND, SMTP_MAIL_BACKEND, MEMORY_MAIL_BACKEND)

#: The sender written on email when SMTP is not in use. SMTP needs its own,
#: from `SMTP_FROM_ADDRESS`, since a provider sends only from its own domains.
FALLBACK_FROM_ADDRESS = "noreply@turva.org"


def _required_for_smtp(name: str) -> str:
    """A setting SMTP cannot send without, trimmed.

    Raises:
        ConfigurationError: If it is missing or blank.
    """
    value = os.environ.get(name, "").strip()
    if not value:
        raise ConfigurationError(f"{name} is required when EMAIL_BACKEND is {SMTP_MAIL_BACKEND}")

    return value


def mailers_from_environment() -> dict[str, dict[str, object]]:
    """The `MAILERS` setting, from `EMAIL_BACKEND` and the `SMTP_*` variables.

    `MAILERS` rather than the `EMAIL_*` settings: Django 6.1 deprecated the
    latter and removes them in 7.0, and the two cannot coexist, since defining
    `MAILERS` makes `settings.EMAIL_BACKEND` raise.

    The console is the default, so Turva sends real email only when the
    environment chooses SMTP. SMTP then needs a host and a from address, with
    no fallback to a mail server on `localhost`, which no installation has.
    Port 587 with TLS is the default, the way providers such as Mailgun take
    mail.

    The options are passed to the backend as keyword arguments, and the other
    backends reject ones they do not recognise: the in-memory backend raises
    "Unknown options 'host', 'port'". So only SMTP is given any.

    Raises:
        ConfigurationError: If `EMAIL_BACKEND` is not one of `MAIL_BACKENDS`,
            or SMTP is chosen without `SMTP_HOST` or `SMTP_FROM_ADDRESS`.
    """
    raw = os.environ.get("EMAIL_BACKEND", "")
    backend = raw.strip() or CONSOLE_MAIL_BACKEND
    if backend not in MAIL_BACKENDS:
        accepted = ", ".join(MAIL_BACKENDS)
        raise ConfigurationError(f"EMAIL_BACKEND must be one of {accepted}, got {raw!r}")

    options: dict[str, object] = {}
    if backend == SMTP_MAIL_BACKEND:
        options = {
            "host": _required_for_smtp("SMTP_HOST"),
            "port": env_int("SMTP_PORT", 587),
            "username": os.environ.get("SMTP_USER", ""),
            "password": os.environ.get("SMTP_PASSWORD", ""),
            "use_tls": env_bool("SMTP_USE_TLS", True),
            # Seconds before a stalled mail server fails the send. With none,
            # a send can wait for ever, and a scheduled job waiting on it is
            # never stopped by anything but a kill.
            "timeout": 30,
        }
        _required_for_smtp("SMTP_FROM_ADDRESS")

    return {"default": {"BACKEND": backend, "OPTIONS": options}}


MAILERS = mailers_from_environment()

# Not deprecated, and still read by the password reset views.
DEFAULT_FROM_EMAIL = os.environ.get("SMTP_FROM_ADDRESS", "").strip() or FALLBACK_FROM_ADDRESS

#: Used to build absolute links in emails, where there is no request to derive
#: them from.
SITE_BASE_URL = env_str("SITE_BASE_URL", "http://localhost")
FRONTEND_BASE_URL = env_str(
    "FRONTEND_BASE_URL", "http://localhost:5173" if DEBUG else SITE_BASE_URL
)

# ---------------------------------------------------------------- display

#: The two sets of risk level colours the screen can draw. `colour-blind` is
#: a traffic light from sage green to red, whose five levels stay apart
#: under every common kind of colour blindness. `nhs` is the exact set NHS
#: Digital publishes, whose levels 1 and 3 look alike under red-green colour
#: blindness. The values themselves live in `frontend/src/theme.ts`.
RISK_COLOUR_SETS: tuple[str, ...] = ("colour-blind", "nhs")

#: Which set the whole deployment draws risk badges in, sent to the frontend
#: with the session. Only the screen changes: risk levels reach a PDF and a
#: safety file's own site as text.
RISK_COLOURS = env_choice("RISK_COLOURS", RISK_COLOUR_SETS, "colour-blind")

# ---------------------------------------------------------------- safety files

#: Where Clinical Safety Management File repositories live. In deployment this is
#: a mounted volume on the VPS; locally it is a gitignored directory. These
#: repositories are the system of record - see
#: specifications/architecture-principles.md.
SAFETY_FILE_ROOT = Path(env_str("SAFETY_FILE_ROOT", str(BASE_DIR / ".turva-data" / "safety-files")))

# Derived, private build artefacts, never safety evidence. Keep outside the
# repositories so an export cannot dirty or commit to the system of record.
SAFETY_FILE_EXPORT_ROOT = Path(
    env_str("SAFETY_FILE_EXPORT_ROOT", str(BASE_DIR / ".turva-data" / "pdf-cache"))
)

#: Templates a new safety file is scaffolded from.
SAFETY_FILE_TEMPLATE_ROOT = BASE_DIR / "safety-file-templates"

#: The largest supplier document an upload may be, in bytes. 25 MB by default.
SUPPLIER_UPLOAD_MAX_BYTES = env_int("SUPPLIER_UPLOAD_MAX_BYTES", 25 * 1024 * 1024)

#: The ClamAV daemon that scans every supplier upload before it is stored
#: (ADR 0013). With no host, a developer's stack uses a stand-in that flags
#: only the EICAR test string, and only while DEBUG is on; a production
#: installation refuses to start. A scan that takes longer than the timeout,
#: in seconds, refuses the upload.
CLAMD_HOST = env_str("CLAMD_HOST", "")
CLAMD_PORT = env_int("CLAMD_PORT", 3310)
CLAMD_TIMEOUT = env_int("CLAMD_TIMEOUT", 60)

#: Who is emailed when the scanner's signatures reach 4 days old, 3 days
#: before uploads are refused, or when it cannot be reached for 15 minutes.
#: A comma-separated list. With DEBUG off, Turva refuses to start without one.
SCANNER_ALERT_EMAILS = env_list("SCANNER_ALERT_EMAILS")

# ----------------------------------------------------------------- reminders

#: Whether `send_reminders` emails workshop reminders (ADR 0019). Off unless
#: set, so an installation sends none until someone chooses to.
REMINDERS_ENABLED = env_bool("REMINDERS_ENABLED", False)

# -------------------------------------------------------------------- logging

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "verbose": {"format": "{levelname} {asctime} {name} {message}", "style": "{"},
    },
    "handlers": {
        "console": {"class": "logging.StreamHandler", "formatter": "verbose"},
    },
    "root": {"handlers": ["console"], "level": env_str("LOG_LEVEL", "INFO")},
}

# --------------------------------------------------------- production hardening

if not DEBUG:
    SECURE_HSTS_SECONDS = env_int("SECURE_HSTS_SECONDS", 31536000)
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    # Caddy already redirects HTTP to HTTPS, so this is belt and braces. It is
    # on by default rather than off because the safe failure mode is a
    # redundant redirect, not a page served in clear.
    SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", True)

    # The container healthcheck calls /healthz/ over plain HTTP from inside the
    # container, where there is no TLS. Without this exemption it would be
    # answered with a 301 and the check could never pass in production - and a
    # check that accepted the 301 would prove only that Django redirects, not
    # that it can reach the database.
    #
    # Safe to exempt: the endpoint returns a status and nothing else, and in
    # deployment it is only reachable from inside the Docker network because
    # Caddy fronts the application.
    SECURE_REDIRECT_EXEMPT = [r"^healthz/$"]
    X_FRAME_OPTIONS = "DENY"

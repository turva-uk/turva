"""Alert the people running Turva before the malware scanner stops uploads.

ADR 0013. Uploads are refused once the scanner's signatures are more than
7 days old, or while it cannot be reached. Mark Bailey asked for a real,
fast alert 3 days before, so `check_scanner` runs every 15 minutes and emails
`SCANNER_ALERT_EMAILS`: once when a problem starts, a reminder once a day
while it lasts, and an all-clear when it ends. A scanner unreachable for
less than 15 minutes, as in a restart, sends nothing.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction

from safety_file.errors import ScanUnavailableError

from .clamd import SIGNATURE_MAX_AGE, ClamdScanner, ClamdVersion
from .models import ScannerAlertState, ScannerCondition

#: Signatures this old are alerted on, 3 days before uploads are refused.
STALE_ALERT_AGE = timedelta(days=4)
#: How long the scanner may be unreachable before anyone is told.
UNREACHABLE_GRACE = timedelta(minutes=15)
#: How often a reminder is sent while a problem lasts.
REMINDER_EVERY = timedelta(days=1)

WHAT_TO_CHECK = """What to check:
- That the clamav container can reach ClamAV's mirrors, database.clamav.net,
  over outbound HTTPS. freshclam, inside it, downloads the signatures.
- freshclam's messages in the clamav container's log.
- That the clamav container is running and has enough memory: about 1 GiB,
  and twice that while it loads new signatures."""


@dataclass(frozen=True)
class Found:
    """What one check found: the condition, and the signatures if clamd answered."""

    condition: ScannerCondition
    version: ClamdVersion | None = None
    reason: str = ""


def look(scanner: ClamdScanner, now: datetime) -> Found:
    """Ask clamd which signatures it is running, and judge their age."""
    try:
        version = scanner.version()
    except ScanUnavailableError as exc:
        return Found(ScannerCondition.UNREACHABLE, reason=str(exc))

    if now - version.published >= STALE_ALERT_AGE:
        return Found(ScannerCondition.STALE, version=version)

    return Found(ScannerCondition.FINE, version=version)


def check_and_alert(scanner: ClamdScanner, now: datetime) -> str | None:
    """Check the scanner once, and email an alert if one is due.

    Returns the subject of the email sent, or None. The state is updated
    only after the email has gone, so a failed send is retried next run.
    """
    found = look(scanner, now)

    with transaction.atomic():
        state, _ = ScannerAlertState.objects.select_for_update().get_or_create(pk=1)
        if state.condition != found.condition or state.since is None:
            state.condition = found.condition
            state.since = now
            state.last_alert_at = None

        subject = _due(state, found, now)
        if subject is not None:
            send_mail(
                subject,
                _body(state, found, now),
                settings.DEFAULT_FROM_EMAIL,
                settings.SCANNER_ALERT_EMAILS,
            )
            state.last_alert_at = now
            state.alert_open = found.condition != ScannerCondition.FINE
        state.save()

    return subject


def _due(state: ScannerAlertState, found: Found, now: datetime) -> str | None:
    """The subject of the alert due now, if any."""
    site = settings.SITE_BASE_URL

    if found.condition == ScannerCondition.FINE:
        return f"Turva's malware scanner is working again: {site}" if state.alert_open else None

    if found.condition == ScannerCondition.UNREACHABLE and state.since is not None:
        if now - state.since < UNREACHABLE_GRACE:
            return None

    if state.last_alert_at is not None and now - state.last_alert_at < REMINDER_EVERY:
        return None

    if found.condition == ScannerCondition.UNREACHABLE:
        return f"Turva's malware scanner cannot be reached: {site}"

    age = (now - _version(found).published).days
    return f"Turva's malware signatures are {age} days old: {site}"


def _body(state: ScannerAlertState, found: Found, now: datetime) -> str:
    site = settings.SITE_BASE_URL

    if found.condition == ScannerCondition.FINE:
        return (
            f"Turva's malware scanner at {site} is working again, with signatures "
            f"version {_version(found).signature_version}. Supplier uploads and downloads work "
            "again.\n"
        )

    if found.condition == ScannerCondition.UNREACHABLE:
        return (
            f"Turva at {site} has not been able to reach its malware scanner since "
            f"{_when(state.since or now)}.\n\n"
            "Every supplier upload and download is refused until it answers again, since "
            "Turva neither stores nor gives out a document it could not scan.\n\n"
            f"The last error was: {found.reason}\n\n{WHAT_TO_CHECK}\n"
        )

    version = _version(found)
    refused_from = version.published + SIGNATURE_MAX_AGE
    if now > refused_from:
        when = f"Supplier uploads and downloads have been refused since {_when(refused_from)}"
    else:
        when = f"Supplier uploads and downloads will be refused from {_when(refused_from)}"
    return (
        f"The malware signatures Turva at {site} scans with are version "
        f"{version.signature_version}, which is {(now - version.published).days} "
        "days old. They should update several times a day.\n\n"
        f"{when}, as Turva does not trust signatures more than "
        f"{SIGNATURE_MAX_AGE.days} days old.\n\n{WHAT_TO_CHECK}\n"
    )


def _version(found: Found) -> ClamdVersion:
    """The signatures clamd reported: always there unless it could not be reached."""
    if found.version is None:
        raise ValueError("clamd answered, so its signature version should be known.")

    return found.version


def _when(moment: datetime) -> str:
    return f"{moment:%d %B %Y %H:%M} UTC"

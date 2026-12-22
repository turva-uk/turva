"""Which safety files' hazard logs a save would write differently.

A hazard log committed before typed text was escaped as it is now is still
shown and exported, in the form it was written, until the file's next
ordinary save writes it again. This says, for one safety file, which form
its committed log is in, which hazards the next save would change, and
whether any field cannot be shown as typed at all. It reads and writes
nothing but Git reads: no operator command commits to a safety file's
history.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from app.safetyfiles.plain_fields import READINGS, first_unfaithful
from safety_file import SafetyFileRepository
from safety_file.errors import SafetyFileError
from safety_file.models import Hazard, Mitigation
from safety_file.render import WORD_WRITINGS, WordWriting, draws_callouts, render_hazard_log

#: Where the committed log is.
LOG_PATH = "docs/hazards/index.md"

#: What a report found: written as a save writes it now, written an older
#: way, out of date with its hazards, or not readable at all.
LogState = Literal["current", "older", "out-of-date", "unreadable"]


@dataclass(frozen=True)
class LogReport:
    """What one safety file's committed hazard log is.

    Attributes:
        state: Which of the `LogState`s it is in.
        writing: The way it was written, when it matches one.
        changed: The hazards whose detail the next save would write
            differently, for a log written an older way.
        unfaithful: A field no view could show as typed, such as
            "HAZ-003's cause", or None.
    """

    state: LogState
    writing: WordWriting | None = None
    changed: tuple[str, ...] = ()
    unfaithful: str | None = None


def hazard_log_report(repository: SafetyFileRepository) -> LogReport:
    """Report on one safety file's committed hazard log, at its head.

    Args:
        repository: The safety file.

    Returns:
        Its `LogReport`.
    """
    try:
        head = repository.head_sha
        committed = repository.version_at(head, LOG_PATH)
        hazards = repository.hazards()
        mitigations = repository.mitigations()
        name = repository.manifest.name
        callouts = draws_callouts(repository.site_settings_at(head))
    except SafetyFileError, OSError, UnicodeDecodeError:
        return LogReport("unreadable")

    unfaithful = first_unfaithful(hazards, mitigations, READINGS)
    writing = next(
        (
            words
            for words in WORD_WRITINGS
            if committed.rstrip()
            == render_hazard_log(
                hazards=hazards, mitigations=mitigations, name=name, words=words, callouts=callouts
            ).rstrip()
        ),
        None,
    )

    if writing is None:
        return LogReport("out-of-date", unfaithful=unfaithful)
    if writing == "words":
        return LogReport("current", writing, unfaithful=unfaithful)

    changed = tuple(
        hazard.id
        for hazard in hazards
        if _detail(hazard, mitigations, "words", callouts)
        != _detail(hazard, mitigations, writing, callouts)
    )

    return LogReport("older", writing, changed, unfaithful)


def _detail(
    hazard: Hazard, mitigations: list[Mitigation], words: WordWriting, callouts: bool
) -> str:
    """One hazard's part of the log, written one way, with a name that never changes."""
    linked = [mitigation for mitigation in mitigations if mitigation.id in hazard.mitigations]

    return render_hazard_log(
        hazards=[hazard], mitigations=linked, name="Safety file", words=words, callouts=callouts
    )

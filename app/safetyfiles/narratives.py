"""A hazard's or a mitigation's narrative, opened and saved part by part.

A narrative is the Markdown body of a hazard or mitigation file, below its
frontmatter. It is opened for an editor and saved exactly as a safety
document is: the editor is sent the narrative's parts, a save names the
parts left alone and sends the ones changed, and `checked_save()` builds
the new narrative from the stored copy and proves it before anything is
written. A part left alone comes from Git, never from the browser. See
ADR 0014.

This module imports no web framework.
"""

from __future__ import annotations

from collections.abc import Sequence

from app.safetyfiles.document_saves import SITE_SETTINGS_UNKNOWN, Part, SaveRefused, checked_save
from app.safetyfiles.documents import SiteReading, shown_reading, site_reading_at
from app.safetyfiles.editing import editing_parts
from safety_file import SafetyFileRepository
from safety_file.models import Hazard, Mitigation
from safety_file.repository import DOCS_DIR

#: Why a narrative sent as text is refused: nothing could prove it (ADR 0014).
NARRATIVE_AS_PARTS = (
    "Send the narrative as its parts, in narrative. Turva does not save a narrative "
    "sent as text, because it cannot check it."
)

#: Why a narrative cannot be drawn, in a narrative's words rather than a document's.
NARRATIVE_UNAVAILABLE_MESSAGES = {
    "too-complex": (
        "This narrative is too large or deeply nested to display safely. Nothing from it is shown."
    ),
    "unsupported-formatting": (
        "Turva cannot faithfully display this narrative's formatting. "
        "No formatted interpretation is shown. The committed Markdown source below is read-only "
        "text, not rendered HTML; review its markup before relying on the content."
    ),
}


def stored_narrative(body: str) -> str:
    """A narrative exactly as Turva writes it to the file.

    The frontmatter writer drops a narrative's leading and trailing blank
    lines and ends it with one newline. Blank lines at the edges change
    nothing a reader shows. Opening and checking the narrative in this
    form means the bytes proven are the bytes written.

    Args:
        body: The narrative as read from the file.

    Returns:
        The narrative ending in exactly one newline, or empty when it holds
        nothing but newlines.
    """
    text = body.strip("\n")

    return f"{text}\n" if text else ""


def narrative_path(repository: SafetyFileRepository, record: Hazard | Mitigation) -> str:
    """The record's page inside `docs/`, as the site resolves its links against it."""
    return str(repository.path_for(record)).removeprefix(f"{DOCS_DIR}/")


def narrative_reading(repository: SafetyFileRepository, record: Hazard | Mitigation) -> dict:
    """A record's narrative as its page draws it, read by the reader its save is proven with.

    `checked_save()` refuses a save Turva's reader cannot display, so the
    page draws the narrative with that same reader, and links resolve
    against the record's own page, as on the file's site.

    Args:
        repository: The safety file's repository.
        record: The hazard or mitigation, as read at HEAD.

    Returns:
        What `shown_reading()` gives, with a narrative's messages.
    """
    site = site_reading_at(repository, repository.head_sha)

    return shown_reading(
        stored_narrative(record.body),
        narrative_path(repository, record),
        messages=NARRATIVE_UNAVAILABLE_MESSAGES,
        site=site,
    )


def editing_narrative(repository: SafetyFileRepository, record: Hazard | Mitigation) -> dict:
    """The parts of a record's narrative an editor works on, or why it cannot be edited.

    Give them only to someone who may edit, and read them under the same
    snapshot as the record, at the repository's HEAD.

    Args:
        repository: The safety file's repository.
        record: The hazard or mitigation, as read at HEAD.

    Returns:
        `blocks`, the parts, and `unavailable`, None; or `blocks` None and
        `unavailable` the reason a person reads. `marks` says whether the
        file's own site shows underline and strikethrough, and `callouts`
        whether it draws a callout as a box.
    """
    site = site_reading_at(repository, repository.head_sha)
    blocks, unavailable = editing_parts(stored_narrative(record.body), site, what="narrative")

    # Whether the file's own site shows underline and strikethrough, so the
    # editor offers them only there, and whether it draws a callout, so the
    # editor reads `!!! note` as the site does.
    return {
        "blocks": blocks,
        "unavailable": unavailable,
        "marks": site is not None and site.marks,
        "callouts": site is None or site.callouts,
    }


def checked_narrative(
    stored: str, parts: Sequence[Part], *, source_path: str, site: SiteReading
) -> str:
    """Build a narrative from a save, and prove it safe to store.

    Args:
        stored: The narrative as stored at the version the person opened,
            or empty for a new record.
        parts: The save, in narrative order.
        source_path: The record's page inside `docs/`.
        site: How the file's own site reads Markdown at that version.

    Returns:
        The narrative to store, in the form `stored_narrative()` gives.

    Raises:
        SaveRefused: Anything could not be proven. Nothing was saved.
    """
    base = stored_narrative(stored).encode("utf-8")
    result = checked_save(base, parts, source_path=source_path, site=site).decode("utf-8")

    if not result.strip("\n"):
        return ""

    # The base is already in the stored form, and a save keeps what follows
    # its last part, so this holds. Check it rather than trim after the
    # proof: trimming then would store bytes nobody checked.
    if stored_narrative(result) != result:
        raise SaveRefused(
            "Nothing was saved. Turva would store the narrative's blank lines differently from "
            "what it checked."
        )

    return result


def proven_narrative(
    repository: SafetyFileRepository,
    record: Hazard | Mitigation,
    parts: Sequence[Part],
    *,
    stored: str,
    version: str,
) -> str:
    """Prove a save of a record's narrative, inside an opened-version edit.

    Call under the edit's lock, with `version` the version the person
    opened, which the edit has already checked is the repository's HEAD.

    Args:
        repository: The safety file's repository.
        record: The record as it will be saved, for its path.
        parts: The save, in narrative order.
        stored: The narrative as stored at `version`, or empty for a new
            record.
        version: The version the person opened.

    Returns:
        The narrative to store.

    Raises:
        SaveRefused: The save could not be proven. Nothing was saved.
    """
    site = site_reading_at(repository, version)
    if site is None:
        raise SaveRefused(
            f"Nothing was saved. {SITE_SETTINGS_UNKNOWN}, so this narrative cannot be changed here."
        )

    return checked_narrative(
        stored, parts, source_path=narrative_path(repository, record), site=site
    )

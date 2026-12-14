"""Who changed each field and each narrative part of a record since somebody opened it.

When a hazard or mitigation save meets a newer version, the form reopens
on it and the person settles the difference. Each field and each part of
the narrative they are shown names the save that last changed it, as a
document's parts do in `document_changes.py`.

The record's saves are replayed in order, following its file through a
retitle by its identifier. A field whose value differs from the version
before was changed by that save. The narrative is divided into parts and
replayed exactly as a document is, on the narrative alone, so the
frontmatter is never treated as a part.

Where Turva cannot work this out exactly, it says so, and never guesses
an author: too many saves to replay, or a version it cannot read.

This module imports no web framework.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.safetyfiles.blocks import block_hashes
from app.safetyfiles.document_changes import (
    MAX_REPLAYED,
    NOT_REPLAYED,
    NOT_SPLIT,
    DocumentChanges,
    replayed_parts,
)
from app.safetyfiles.documents import MAX_SOURCE_BYTES
from app.safetyfiles.narratives import stored_narrative
from safety_file import SafetyFileRepository, frontmatter
from safety_file.errors import (
    DocumentIntegrityError,
    FrontmatterError,
    UnreadableSourceError,
    ValidationError,
)
from safety_file.models import Hazard, Mitigation

#: The fields a person edits on each form, in the form's order. Dates,
#: identifiers and a hazard's mitigation links are not edited there.
HAZARD_FIELDS = (
    "title",
    "status",
    "owner",
    "cause",
    "effect",
    "harm",
    "initial",
    "residual",
    "justification",
)
MITIGATION_FIELDS = ("title", "status", "owner", "control_type", "hazards", "evidence")

NOT_READ = "A version in between cannot be read, so Turva cannot say who changed what."


@dataclass(frozen=True)
class RecordChanges:
    """What happened to a hazard or mitigation between the version opened and the latest.

    Attributes:
        parts: The saves in between, and who changed each narrative part,
            as a document's are given.
        fields: For each form field whose value differs from the opened
            version, the index in `parts.commits` of the save that last
            changed it. None when Turva cannot say, and `parts` says why.
    """

    parts: DocumentChanges
    fields: dict[str, int] | None


def record_changes_since(
    repository: SafetyFileRepository, record: Hazard | Mitigation, since: str, head: str
) -> RecordChanges:
    """Who changed each field and narrative part of `record` after `since`.

    Call inside the repository's snapshot, with `head` its HEAD, so every
    version read is one the response describes.

    Args:
        repository: The safety file's repository.
        record: The hazard or mitigation, as read at `head`.
        since: The version the person opened, an ancestor of `head`.
        head: The latest version.

    Returns:
        The saves in between, and the save that last changed each field and
        each part, where Turva can say.
    """
    commits = repository.record_history_between(record.id, since, head)
    if len(commits) > MAX_REPLAYED:
        return RecordChanges(DocumentChanges(commits, None, None, NOT_REPLAYED), None)

    names = HAZARD_FIELDS if isinstance(record, Hazard) else MITIGATION_FIELDS
    try:
        versions = {
            revision: _record_at(repository, record.id, revision)
            for revision in [since, *(commit.sha for commit in commits)]
        }
    except DocumentIntegrityError, FrontmatterError, UnreadableSourceError, ValidationError:
        return RecordChanges(DocumentChanges(commits, None, None, NOT_READ), None)

    fields = _changed_fields(names, [versions[since][0], *(versions[c.sha][0] for c in commits)])

    try:
        authors, deleted = replayed_parts(
            since,
            commits,
            lambda revision: block_hashes(stored_narrative(versions[revision][1]).encode("utf-8")),
        )
    except DocumentIntegrityError:
        return RecordChanges(DocumentChanges(commits, None, None, NOT_SPLIT), fields)

    return RecordChanges(DocumentChanges(commits, authors, deleted, None), fields)


def _changed_fields(names: tuple[str, ...], versions: list[dict[str, Any]]) -> dict[str, int]:
    """For each field the last version holds differently from the first, the save that set it.

    `versions` is the opened version, then each save's, in order, so the
    save at index i of the commits is version i + 1.
    """
    last: dict[str, int] = {}

    for index, (before, after) in enumerate(zip(versions, versions[1:], strict=False)):
        for name in names:
            if before.get(name) != after.get(name):
                last[name] = index

    opened, newest = versions[0], versions[-1]

    return {
        name: last[name] for name in names if name in last and opened.get(name) != newest.get(name)
    }


def _record_at(
    repository: SafetyFileRepository, identifier: str, revision: str
) -> tuple[dict[str, Any], str]:
    """The record's frontmatter and narrative as committed at `revision`.

    Raises:
        UnreadableSourceError: The record is not in that version, or cannot
            be read as bounded text.
        ValidationError: Two files at that version name the record.
        FrontmatterError: The file's frontmatter cannot be read.
    """
    path = repository.record_path_at(revision, identifier)
    if path is None:
        raise UnreadableSourceError("missing", f"{identifier} is not in version {revision}.")

    text = repository.committed_text(revision, path, max_bytes=MAX_SOURCE_BYTES)

    return frontmatter.parse(text)

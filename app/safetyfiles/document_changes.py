"""Who changed each part of a safety document since somebody opened it.

When a save meets a newer version, the person settles the difference in
the editor, part by part. Each part they are shown names the person who
last changed it, so a colleague's correction is read as theirs, with when
they made it.

Git records who changed the file, not which part. So the versions in
between are replayed in order: each is split into its blocks, matched
with the version before by `align_blocks()`, and a block with no match
was changed by that version's commit. A block that matches keeps the
author it had.

Where Turva cannot work this out exactly, it says so, and the editor says
"Changed since you opened it" instead: a version in between that cannot
be split, or too many saves to replay. It never guesses an author.

This module imports no web framework.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.safetyfiles.blocks import align_blocks, block_hashes
from app.safetyfiles.documents import MAX_SOURCE_BYTES
from safety_file import Commit, SafetyFileRepository
from safety_file.errors import DocumentIntegrityError, UnreadableSourceError

#: The most saves Turva replays to name each part's author. Past this, every
#: part says "Changed since you opened it", and the summary names everyone.
MAX_REPLAYED = 100

NOT_REPLAYED = "More saves were made than Turva replays, so it cannot say who changed each part."
NOT_SPLIT = (
    "A version in between cannot be divided into parts, so Turva cannot say who changed each part."
)


@dataclass(frozen=True)
class DocumentChanges:
    """What happened to a document between the version opened and the latest.

    Attributes:
        commits: The saves that changed the document after it was opened,
            oldest first.
        blocks: For each block of the latest version, in order, the index
            in `commits` of the save that last changed it, or None where
            it is as it was when opened. None when Turva cannot say.
        deleted: For each block of the opened version no longer in the
            latest, its id and the index in `commits` of the save that
            removed it. None when Turva cannot say.
        unavailable: Why `blocks` and `deleted` are None, or None.
    """

    commits: list[Commit]
    blocks: list[int | None] | None
    deleted: list[tuple[int, int]] | None
    unavailable: str | None


def changes_since(
    repository: SafetyFileRepository, path: str, since: str, head: str
) -> DocumentChanges:
    """Who changed each part of the document at `path` after `since`.

    Call inside the repository's snapshot, with `head` its HEAD, so every
    version read is one the response describes.

    Args:
        repository: The safety file's repository.
        path: The document's path in the repository.
        since: The version the person opened, an ancestor of `head`.
        head: The latest version.

    Returns:
        The saves in between, and each part's last author where Turva can
        say.
    """
    commits = repository.history_between(path, since, head)
    if len(commits) > MAX_REPLAYED:
        return DocumentChanges(commits, None, None, NOT_REPLAYED)

    try:
        hashes = _hashes(repository, since, path)
        # For each block of the version reached so far: the opened block it
        # still is, and the save that last changed it.
        origins: list[int | None] = list(range(len(hashes)))
        authors: list[int | None] = [None] * len(hashes)
        deleted: list[tuple[int, int]] = []

        for index, commit in enumerate(commits):
            after = _hashes(repository, commit.sha, path)
            matched = {j: i for i, j in align_blocks(hashes, after)}
            survivors = {matched[j] for j in matched}

            deleted += [
                (origin, index)
                for i, origin in enumerate(origins)
                if origin is not None and i not in survivors
            ]
            origins = [origins[matched[j]] if j in matched else None for j in range(len(after))]
            authors = [authors[matched[j]] if j in matched else index for j in range(len(after))]
            hashes = after
    except DocumentIntegrityError, UnreadableSourceError:
        return DocumentChanges(commits, None, None, NOT_SPLIT)

    return DocumentChanges(commits, authors, sorted(deleted), None)


def _hashes(repository: SafetyFileRepository, revision: str, path: str) -> list[str]:
    """The block hashes of the document as committed at `revision`."""
    text = repository.committed_text(revision, path, max_bytes=MAX_SOURCE_BYTES)

    return block_hashes(text.encode("utf-8"))

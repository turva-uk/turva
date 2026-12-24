"""`SafetyFileRepository` - the storage layer for one Clinical Safety Management File.

This is the only place that touches a safety file's working tree. Everything
above it - Django views, the CLI, the AI assistant - goes through this class, so
that the invariants hold no matter who is calling:

- every write is validated before it reaches disk
- every write is committed, attributed to the person who caused it
- the generated hazard log is regenerated whenever a hazard changes
- identifiers are allocated sequentially and never reused

No framework imports. See ADR 0001.
"""

from __future__ import annotations

import re
import unicodedata
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, replace
from datetime import date
from pathlib import Path, PurePosixPath
from typing import Any, Self

import yaml

from . import frontmatter, git
from .confidentiality import Confidentiality
from .delegation import Delegations
from .errors import (
    DirtyRepositoryError,
    DocumentIntegrityError,
    DocumentReadBackError,
    DuplicateSourceError,
    NotASafetyFileError,
    OriginalMismatchError,
    SafetyFileError,
    SchemaVersionError,
    StaleVersionError,
    SupplierClashError,
    UnknownSourceError,
    UnknownSupplierItemError,
    UnreadableSourceError,
    ValidationError,
)
from .evidence import EvidenceRecord
from .git import Author, Commit
from .locking import RepositoryLock
from .models import (
    HAZARD_ID_PATTERN,
    MITIGATION_ID_PATTERN,
    Hazard,
    Manifest,
    Mitigation,
    SupplierReference,
)
from .render import draws_callouts, render_hazard_log
from .sources import Extraction, ReviewEntry, Source, effective_decisions, parse_reviews
from .sources.models import Candidate, Decision, Original
from .sources.originals import original_name, sha256_of
from .sources.scanning import CheckedUpload
from .team import FileTeam
from .words import one_line_problem
from .workshops import Workshop, Workshops, check_minutes

MANIFEST_PATH = Path(".turva") / "manifest.yaml"
TEAM_PATH = Path(".turva") / "team.yaml"
#: The NDA setting (ADR 0011). Absent until a CSO first sets it.
CONFIDENTIALITY_PATH = Path(".turva") / "confidentiality.yaml"
DELEGATION_PATH = Path(".turva") / "delegation.yaml"
EVIDENCE_PATH = Path(".turva") / "evidence.yaml"
#: When workshops were held (ADR 0019).
WORKSHOPS_PATH = Path(".turva") / "workshops.yaml"
WORKSHOP_MINUTES_DIR = Path(".turva") / "workshop-minutes"
DOCS_DIR = Path("docs")
HAZARDS_DIR = DOCS_DIR / "hazards"
MITIGATIONS_DIR = DOCS_DIR / "mitigations"
HAZARD_LOG_PATH = HAZARDS_DIR / "index.md"
#: The most of a site's `mkdocs.yml` that is read, for its extensions.
MAX_SITE_SETTINGS_BYTES = 64 * 1024
#: Supplier sources, outside docs/ so the site and the PDF never publish them.
SOURCES_DIR = Path("sources")
#: The entries a source directory holds beside its original, which is named by
#: its media type, such as `original.pdf` (ADR 0011).
SOURCE_ENTRIES = {"source.yaml", "extractions", "reviews"}
SOURCE_DIRECTORY_PATTERN = re.compile(r"^SRC-\d{3}$")
#: The only name a file in `extractions/` or `reviews/` may have.
RUN_FILE_PATTERN = re.compile(r"^EXT-\d{3}\.yaml$")

#: Folders whose files are saved only through their own validated paths:
#: hazards and mitigations by `save_hazard` and `save_mitigation`, and the
#: generated hazard log by neither, since it is rebuilt on every hazard save.
_NOT_DOCUMENTS = (HAZARDS_DIR, MITIGATIONS_DIR)

_SLUG_STRIP = re.compile(r"[^a-z0-9]+")
_FULL_SHA = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")


def _record_directory(identifier: str) -> Path:
    """The directory a hazard's or mitigation's file is in, from its identifier.

    Raises:
        ValueError: The identifier is not a hazard's or mitigation's.
    """
    if HAZARD_ID_PATTERN.fullmatch(identifier):
        return HAZARDS_DIR
    if MITIGATION_ID_PATTERN.fullmatch(identifier):
        return MITIGATIONS_DIR

    raise ValueError(f"{identifier!r} is not a hazard's or mitigation's identifier.")


def _require_full_sha(revision: str) -> None:
    """Refuse anything but a full, lower-case commit reference."""
    if not isinstance(revision, str) or not _FULL_SHA.fullmatch(revision):
        raise ValueError("A version must be a full commit reference, of 40 or 64 characters.")


def slugify(text: str, *, max_length: int = 50) -> str:
    """Turn a title into a filename-safe slug.

    Used for the human-readable part of a filename only. The identifier in the
    frontmatter is authoritative, so a slug changing when a title is corrected
    does not change the artefact's identity.
    """
    normalised = unicodedata.normalize("NFKD", text)
    ascii_text = normalised.encode("ascii", "ignore").decode("ascii").lower()
    slug = _SLUG_STRIP.sub("-", ascii_text).strip("-")
    if len(slug) > max_length:
        slug = slug[:max_length].rstrip("-")
    return slug or "untitled"


def committed_organisation_id(root: Path) -> str | None:
    """The organisation named by a file's team as it was last committed.

    A file whose team cannot be read grants nothing, so Turva cannot check who
    may open it. Before telling anyone such a file is unavailable, the caller
    confirms which organisation it belongs to from Git, not from the index
    alone. This reads only that one value from `.turva/team.yaml` at `HEAD`,
    so uncommitted changes in the working tree do not change the answer, and
    it makes none of the team's other checks.

    Args:
        root: The safety file's repository folder.

    Returns:
        The organisation's ID as a canonical UUID, or `None` when the folder,
        its repository, its last commit, the committed team or the value in
        it cannot be read.
    """
    root = Path(root)

    try:
        if not git.is_repository(root) or not git.is_commit(root, "HEAD"):
            return None
        data = yaml.safe_load(git.show(root, "HEAD", TEAM_PATH.as_posix()))
    except SafetyFileError, OSError, yaml.YAMLError:
        return None

    value = data.get("organisation_id") if isinstance(data, dict) else None
    try:
        if not isinstance(value, str) or str(uuid.UUID(value)) != value:
            return None
    except ValueError:
        return None

    return value


# The keys of a team record written before mitigation members (ADR 0015).
# A record with exactly these is one `add_members_list()` may upgrade.
_TEAM_KEYS_BEFORE_MEMBERS = frozenset(
    {"organisation_id", "organisation_name", "accountable", "collaborators", "reason"}
)


def lacks_members_list(root: Path) -> bool:
    """Whether a file's last committed team was written before mitigation members.

    ADR 0015 made `members` a required list in `.turva/team.yaml`, with no
    upgrade, because no live safety file existed. A record committed before
    then has every other key but no `members`, and cannot be read since.
    This reads the record at `HEAD`, so uncommitted changes do not change
    the answer, and makes none of the team's other checks.

    Args:
        root: The safety file's repository folder.

    Returns:
        True only when the committed record has exactly the keys a record had
        before `members`. False when it cannot be read, or has any other shape.
    """
    root = Path(root)

    try:
        if not git.is_repository(root) or not git.is_commit(root, "HEAD"):
            return False
        data = yaml.safe_load(git.show(root, "HEAD", TEAM_PATH.as_posix()))
    except SafetyFileError, OSError, yaml.YAMLError:
        return False

    return isinstance(data, dict) and set(data) == _TEAM_KEYS_BEFORE_MEMBERS


def document_path(path: str) -> str:
    """Check that `path` may name a document page, and give it back unchanged.

    A document is a Markdown page under `docs/` that people write: the
    overview, the risk management plan and the safety case report. Hazards,
    mitigations and the generated hazard log are refused, because each has its
    own validated way of being saved. The path must already be in its plain
    form, so `docs//x.md` or `docs/./x.md` cannot name the same file twice.
    """
    refused = ValidationError(f"{path!r} is not a document Turva saves. Nothing was written.")

    if type(path) is not str or not path or "\\" in path:
        raise refused
    pure = PurePosixPath(path)
    if (
        str(pure) != path
        or pure.is_absolute()
        or any(part in {"", ".", ".."} for part in pure.parts)
        or pure.parts[0] != str(DOCS_DIR)
        or len(pure.parts) < 2
        or pure.suffix != ".md"
        or any(pure.is_relative_to(PurePosixPath(folder)) for folder in _NOT_DOCUMENTS)
    ):
        raise refused

    return path


def _commit_message(message: str) -> str:
    """Give back `message` if Git can commit with it, or refuse before anything is written.

    Git refuses an empty message and cannot take a NUL in one. Found at the
    commit, the files are already written and the tree is left dirty.
    """
    if type(message) is not str or not message.strip() or "\0" in message:
        raise ValidationError("A save needs a commit message Git can use. Nothing was written.")

    return message


def _document_bytes(text: str) -> bytes:
    """The exact bytes a document's text is stored as, or a refusal.

    Checked before anything is written. A NUL could not be read back as text,
    and a lone surrogate cannot be written as UTF-8 at all, so either would
    otherwise fail halfway through a save.
    """
    if type(text) is not str:
        raise ValidationError("A document's text must be text. Nothing was written.")
    if "\0" in text:
        raise ValidationError("A document cannot hold a NUL character. Nothing was written.")
    try:
        return text.encode("utf-8")
    except UnicodeEncodeError:
        raise ValidationError(
            "A document's text holds a character that cannot be stored. Nothing was written."
        ) from None


@dataclass(frozen=True)
class ArtefactFile:
    """An artefact and the repository-relative path it lives at."""

    path: str
    artefact: Hazard | Mitigation


@dataclass(frozen=True)
class ReviewStatus:
    """Where review of a source stands, for its latest reading."""

    #: The latest reading, or None before the source has been read
    extraction: str | None
    #: The items of that reading with no standing decision, in its order
    outstanding: list[str]

    @property
    def complete(self) -> bool:
        """Every item of the latest reading is decided. Not proof the reading found everything."""
        return self.extraction is not None and not self.outstanding


@dataclass(frozen=True)
class ReviewDecision:
    """One decision as recorded, and the hazard it promoted or linked, if any."""

    entry: ReviewEntry
    hazard: Hazard | None


class SafetyFileRepository:
    """A safety file on disk, backed by Git."""

    def __init__(self, root: Path) -> None:
        self.root = Path(root)
        self._lock = RepositoryLock(self.root)
        if not git.is_repository(self.root):
            raise NotASafetyFileError(f"{self.root} is not a Git repository")
        if not (self.root / MANIFEST_PATH).is_file():
            raise NotASafetyFileError(
                f"{self.root} has no {MANIFEST_PATH}; it is a Git repository but "
                "not a Turva safety file"
            )
        self._check_schema_version()

    @contextmanager
    def snapshot(self, *, timeout: float = 5) -> Iterator[Self]:
        """A coherent multi-read response while participating writers are excluded."""
        with self._lock.hold(exclusive=False, timeout=timeout):
            if not self.is_clean or self._ignored_artefacts():
                raise DirtyRepositoryError(
                    "This safety file has uncommitted changes. They cannot be presented as "
                    "committed evidence; ask an administrator to inspect the repository."
                )
            self._check_schema_version()
            self.team()
            yield self

    @contextmanager
    def edit(self, *, expected_head: str | None = None, timeout: float = 5) -> Iterator[Self]:
        """Serialise a complete edit, including identifier allocation and the log.

        Callers editing an earlier read must supply its full HEAD. This rejects
        stale forms, rather than merging safety judgements or losing updates.
        Nested saves on this instance keep the outer lock. No failed write is
        discarded: a dirty tree blocks further writes until an administrator
        inspects it. This is a lock, not a rollback transaction.
        """
        with self._lock.hold(exclusive=True, timeout=timeout):
            if expected_head is not None and self.head_sha != expected_head:
                raise StaleVersionError(
                    "This safety file changed after you opened it. Nothing from this request "
                    "was saved. Keep your draft, open the latest version in another tab, "
                    "and compare before starting a fresh edit."
                )
            if not self.is_clean or self._ignored_artefacts():
                raise DirtyRepositoryError(
                    "This safety file has uncommitted changes. No new save is allowed: ask "
                    "an administrator to inspect them so they are not attributed to you."
                )
            self._check_schema_version()
            self.team()
            yield self

    def _ignored_artefacts(self) -> bool:
        # `git status` intentionally hides ignored files, but the domain reader
        # must not present an ignored/untracked hazard as committed evidence.
        return bool(
            git.run(
                [
                    "ls-files",
                    "--others",
                    "--ignored",
                    "--exclude-standard",
                    "--",
                    f"{HAZARDS_DIR}/HAZ-*.md",
                    f"{MITIGATIONS_DIR}/MIT-*.md",
                    str(TEAM_PATH),
                    str(CONFIDENTIALITY_PATH),
                    str(DELEGATION_PATH),
                    str(EVIDENCE_PATH),
                    str(WORKSHOPS_PATH),
                    str(MANIFEST_PATH),
                ],
                cwd=self.root,
            ).strip()
        )

    # ---------------------------------------------------------------- creation

    @classmethod
    def create(
        cls,
        root: Path,
        *,
        name: str,
        standard: str,
        template_dir: Path,
        values: dict[str, Any],
        author: Author,
        project_id: str | None = None,
        created: date | None = None,
        team: FileTeam | None = None,
    ) -> SafetyFileRepository:
        """Scaffold a new safety file from a template and make the first commit.

        With a `team`, the file is created as version 2, with its clinical
        safety team in `.turva/team.yaml`, all in that one commit. So a
        failure leaves no file without its team, and a file never exists,
        even for a moment, outside the team it was created for. Without one,
        it is an owner-controlled version 1 file, adopted later by
        `save_team()`.

        Imported lazily to keep the module graph acyclic: scaffolding needs the
        repository, and the repository offers scaffolding as a constructor.
        """
        from .scaffold import scaffold

        # The name is the overview's heading, a table cell, a quoted YAML
        # value and the first commit's subject, and none can hold a line break.
        problem = one_line_problem(name)
        if problem is not None:
            raise ValidationError(f"the safety file's name holds {problem}; it must be on one line")

        root = Path(root)
        if root.exists() and any(root.iterdir()):
            raise ValidationError(f"{root} already exists and is not empty")

        created = created or date.today()
        project_id = project_id or str(uuid.uuid4())

        git.init(root)
        scaffold(
            root=root,
            template_dir=template_dir,
            values={
                **values,
                "name": name,
                "project_id": project_id,
                "created": created.isoformat(),
            },
            manifest=Manifest(
                # Owner-only files stay version 1 until explicitly adopted.
                # Version 2 requires the named team, written below or later
                # by save_team().
                schema_version=1 if team is None else 2,
                project_id=project_id,
                name=name,
                standard=standard,
                template=template_dir.name,
                template_version=1,
                created=created,
            ),
        )
        # Scaffolding has written the manifest and git.init has run, so the
        # directory is already a valid safety file and can be opened normally.
        repository = cls(root)

        # Generate the hazard log before the first commit, rather than
        # committing the template's hand-written placeholder and replacing it
        # the first time a hazard is saved. One producer for this file means it
        # cannot drift from what `render_hazard_log` would say.
        repository._write_hazard_log()

        if team is not None:
            repository._write_first_team(team)

        git.commit_all(
            root,
            f"feat: create safety file for {name}",
            author=author,
        )
        return repository

    def _write_first_team(self, team: FileTeam) -> None:
        """Write a new file's team, to be committed with everything else.

        Raises:
            ValidationError: Git would ignore the team or the manifest, so the
                first commit would leave them out.
        """
        team = FileTeam.from_dict(team.to_dict())
        for path in (TEAM_PATH, MANIFEST_PATH):
            if git.run(["check-ignore", "--", str(path)], cwd=self.root, check=False).strip():
                raise ValidationError("Git ignores the team or manifest; nothing was written")

        (self.root / TEAM_PATH).write_text(
            yaml.safe_dump(team.to_dict(), sort_keys=False, allow_unicode=True),
            encoding="utf-8",
        )

    # ---------------------------------------------------------------- manifest

    def _check_schema_version(self) -> None:
        version = self.manifest.schema_version
        if type(version) is not int or version < 1:
            raise SchemaVersionError("A safety-file schema version must be a positive integer")
        if version > Manifest.CURRENT_SCHEMA_VERSION:
            raise SchemaVersionError(
                f"{self.root} uses schema version {version}, but this version of "
                f"Turva understands up to {Manifest.CURRENT_SCHEMA_VERSION}. "
                "Upgrade Turva rather than opening this file with an older version, "
                "which could silently drop fields it does not recognise."
            )

    @property
    def manifest(self) -> Manifest:
        raw = (self.root / MANIFEST_PATH).read_text(encoding="utf-8")
        try:
            return Manifest.from_dict(yaml.safe_load(raw))
        except yaml.YAMLError as exc:
            raise ValidationError("The safety-file manifest YAML could not be read") from exc

    def team(self) -> FileTeam | None:
        """The recorded team, never an assertion that appointments remain valid."""
        self._check_schema_version()
        path = self.root / TEAM_PATH
        if self.manifest.schema_version == 1:
            if path.exists():
                raise ValidationError("A version-1 file cannot contain a version-2 team record")
            return None
        if not path.is_file() or path.is_symlink():
            raise ValidationError("A version-2 safety file requires its own .turva/team.yaml")
        try:
            return FileTeam.from_dict(yaml.safe_load(path.read_text(encoding="utf-8")))
        except yaml.YAMLError as exc:
            raise ValidationError("The file team YAML could not be read") from exc

    def add_members_list(
        self,
        author: Author,
        message: str = "chore(team): add the members list a team record now needs",
    ) -> str:
        """Give a team record written before mitigation members its empty `members` list.

        ADR 0015 made `members` required with no upgrade, because no live
        safety file existed, so a record written before then cannot be read.
        This adds the list, empty, in one commit attributed to `author`, and
        changes nothing else in the file. It appends to the history and never
        rewrites it. `team()` cannot read such a record, so this takes the
        lock and checks the tree itself, as `edit()` does, rather than through
        `edit()`.

        Args:
            author: The person the commit is attributed to.
            message: The commit message.

        Returns:
            The new commit's SHA.

        Raises:
            DirtyRepositoryError: The tree has uncommitted changes, which an
                administrator inspects before anything is written.
            ValidationError: The committed record is not one written before
                `members`, or the upgraded record would still not be valid.
        """
        with self._lock.hold(exclusive=True, timeout=5):
            if not self.is_clean or self._ignored_artefacts():
                raise DirtyRepositoryError(
                    "This safety file has uncommitted changes, so its team record was not "
                    "upgraded. Ask an administrator to inspect them first."
                )
            self._check_schema_version()
            if not lacks_members_list(self.root):
                raise ValidationError(
                    "This team record was not written before mitigation members, "
                    "so it was not changed"
                )

            path = self.root / TEAM_PATH
            if not path.is_file() or path.is_symlink():
                raise ValidationError("A version-2 safety file requires its own .turva/team.yaml")
            if git.run(["check-ignore", "--", str(TEAM_PATH)], cwd=self.root, check=False).strip():
                raise ValidationError("Git ignores the team record; nothing was written")

            data = yaml.safe_load(path.read_text(encoding="utf-8"))
            team = FileTeam.from_dict({**data, "members": []})
            path.write_text(
                yaml.safe_dump(team.to_dict(), sort_keys=False, allow_unicode=True),
                encoding="utf-8",
            )
            sha = git.commit_all(self.root, message, author=author, paths=[str(TEAM_PATH)])

        if sha is None:
            raise ValidationError(
                "The upgraded team record matched the old one; nothing was written"
            )

        return sha

    def save_team(
        self,
        team: FileTeam,
        author: Author,
        message: str = "feat(team): record named CSOs and accountability",
    ) -> str | None:
        """Adopt a legacy file or replace its team in one attributable commit.

        This is the explicit v1-to-v2 upgrade; no evidence pages are rewritten.
        Organisation transfers require a separate deliberate workflow. A
        save that would leave an active delegation naming someone no longer
        among the members is refused: `save_delegations` changes both
        together.
        """
        team = FileTeam.from_dict(team.to_dict())
        with self.edit():
            previous = self.team()
            if previous and previous.organisation_id != team.organisation_id:
                raise ValidationError("A file team cannot transfer a file to another organisation")

            # An active delegation must name someone still among the members,
            # so a team save that drops a member removes their access first.
            if problems := self._delegation_problems(team, self.delegations()):
                raise ValidationError("; ".join(problems))

            for path in (TEAM_PATH, MANIFEST_PATH):
                if git.run(["check-ignore", "--", str(path)], cwd=self.root, check=False).strip():
                    raise ValidationError("Git ignores the team or manifest; nothing was written")
            manifest = yaml.safe_load((self.root / MANIFEST_PATH).read_text(encoding="utf-8"))
            # Adoption moves a version-1 file to 2. A later version keeps its
            # number: saving a team never downgrades a file's layout.
            manifest["schema_version"] = max(manifest["schema_version"], 2)
            (self.root / MANIFEST_PATH).write_text(
                yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8"
            )
            (self.root / TEAM_PATH).write_text(
                yaml.safe_dump(team.to_dict(), sort_keys=False, allow_unicode=True),
                encoding="utf-8",
            )
            return git.commit_all(self.root, message, author=author)

    def delegations(self) -> Delegations:
        """Every delegation recorded in the file, removed ones included (ADR 0016).

        A file that has never delegated a mitigation has no
        `.turva/delegation.yaml`, and so has none. A version-1 file has no
        team, so it cannot hold one.
        """
        self._check_schema_version()
        path = self.root / DELEGATION_PATH
        if not path.exists() and not path.is_symlink():
            return Delegations()
        if self.manifest.schema_version == 1:
            raise ValidationError("A version-1 file cannot record delegations")
        if not path.is_file() or path.is_symlink():
            raise ValidationError(".turva/delegation.yaml must be a file")
        try:
            return Delegations.from_dict(yaml.safe_load(path.read_text(encoding="utf-8")))
        except yaml.YAMLError as exc:
            raise ValidationError("The delegation YAML could not be read") from exc

    def save_delegations(
        self,
        delegations: Delegations,
        author: Author,
        *,
        message: str,
        team: FileTeam | None = None,
    ) -> str | None:
        """Record the file's delegations, and the team when it changes too, in one commit.

        A first delegation to someone adds them to the team's members, so
        the two files change together and the history never shows one
        without the other. Who may delegate is the application's decision.

        Args:
            delegations: Every delegation the file now records, removed ones
                included.
            author: The CSO who made the change.
            message: The commit message, saying what was delegated or
                removed.
            team: The team to record with it, or None to keep the team as
                it is.

        Returns:
            The new version.

        Raises:
            ValidationError: The file has no team, the file does not
                validate, an active delegation names a mitigation the file
                does not have or a person not among the team's members, or
                Git ignores a path to be written.
        """
        delegations = Delegations.from_dict(delegations.to_dict())
        with self.edit():
            if self.manifest.schema_version == 1:
                raise ValidationError(
                    "Adopt this safety file into an organisation with a file team before "
                    "delegating a mitigation."
                )
            self._refuse_invalid("delegating a mitigation")
            current = self.team()
            if team is not None:
                team = FileTeam.from_dict(team.to_dict())
                if current is not None and current.organisation_id != team.organisation_id:
                    raise ValidationError(
                        "A file team cannot transfer a file to another organisation"
                    )
            recorded = team or current
            if recorded is None:
                raise ValidationError("A safety file needs a team before it can delegate")
            if problems := self._delegation_problems(recorded, delegations):
                raise ValidationError("; ".join(problems))
            self._refuse_rewritten_delegations(self.delegations(), delegations)

            paths = [DELEGATION_PATH, TEAM_PATH] if team is not None else [DELEGATION_PATH]
            for path in paths:
                self._refuse_ignored(path)
            if team is not None:
                (self.root / TEAM_PATH).write_text(
                    yaml.safe_dump(team.to_dict(), sort_keys=False, allow_unicode=True),
                    encoding="utf-8",
                )
            (self.root / DELEGATION_PATH).write_text(
                yaml.safe_dump(delegations.to_dict(), sort_keys=False, allow_unicode=True),
                encoding="utf-8",
            )

            return git.commit_all(self.root, _commit_message(message), author=author)

    @staticmethod
    def _refuse_rewritten_delegations(previous: Delegations, delegations: Delegations) -> None:
        """A recorded delegation is never deleted or changed, except to remove access.

        Removing access fills in an active delegation's removal and leaves
        the rest of it as it was. A removed delegation never changes again.
        """
        saved = {value.id: value for value in delegations.delegations}

        for before in previous.delegations:
            after = saved.get(before.id)
            removal_only = (
                after is not None
                and before.active
                and not after.active
                and replace(after, removed=None) == before
            )
            if after != before and not removal_only:
                raise ValidationError(
                    f"A recorded delegation of {before.mitigation_id} to {before.person.name} "
                    "is never deleted or changed, except to remove access; nothing was written"
                )

    def _delegation_problems(self, team: FileTeam, delegations: Delegations) -> list[str]:
        """What is wrong between the team, the mitigations and the delegations.

        Only an active delegation is checked against the team: a removed one
        is history, and may name someone no longer among the members.
        """
        known = {mitigation.id for mitigation in self.mitigations()}
        members = {member.user_id for member in team.members}
        problems: list[str] = []

        for delegation in delegations.delegations:
            if delegation.mitigation_id not in known:
                problems.append(
                    f"A delegation names a mitigation this file does not have: "
                    f"{delegation.mitigation_id}"
                )
            if delegation.active and delegation.person.user_id not in members:
                problems.append(
                    f"{delegation.person.name} holds {delegation.mitigation_id} but is not "
                    "among the team's members"
                )

        return problems

    def evidence(self) -> EvidenceRecord:
        """Every evidence submission recorded in the file, decided or not (ADR 0018).

        A file whose members have never submitted evidence has no
        `.turva/evidence.yaml`, and so has none. A version-1 file has no
        team or delegations, so it cannot hold one.
        """
        self._check_schema_version()
        path = self.root / EVIDENCE_PATH
        if not path.exists() and not path.is_symlink():
            return EvidenceRecord()
        if self.manifest.schema_version == 1:
            raise ValidationError("A version-1 file cannot record evidence submissions")
        if not path.is_file() or path.is_symlink():
            raise ValidationError(".turva/evidence.yaml must be a file")
        try:
            return EvidenceRecord.from_dict(yaml.safe_load(path.read_text(encoding="utf-8")))
        except yaml.YAMLError as exc:
            raise ValidationError("The evidence YAML could not be read") from exc

    def save_evidence(
        self,
        record: EvidenceRecord,
        author: Author,
        *,
        message: str,
        mitigation: Mitigation | None = None,
    ) -> str | None:
        """Record the file's evidence submissions, and a verified mitigation with them, in one commit.

        A verification sets the mitigation's status and evidence in the same
        commit as the decision, so the history never shows one without the
        other. It never changes a hazard: a mitigation whose hazards differ
        from the recorded ones is refused, so no reverse link is written.
        Who may submit or decide is the application's decision.

        Args:
            record: Every submission the file now records, earlier ones
                included and unchanged except for a decision or a
                replacement added once.
            author: The member who submitted, or the CSO who decided.
            message: The commit message, saying what was sent or decided.
            mitigation: The mitigation as a verification leaves it, or None
                to leave every mitigation as it is.

        Returns:
            The new version, or None when nothing changed.

        Raises:
            ValidationError: The file does not validate, a submission does
                not match the delegation it names, a recorded submission
                would be deleted or changed, the mitigation would change a
                hazard link or has no evidence, or Git ignores a path to be
                written.
        """
        record = EvidenceRecord.from_dict(record.to_dict())
        with self.edit():
            if self.manifest.schema_version == 1:
                raise ValidationError(
                    "Adopt this safety file into an organisation with a file team before "
                    "recording evidence."
                )
            self._refuse_invalid("recording evidence")
            if problems := self._evidence_problems(self.delegations(), record):
                raise ValidationError("; ".join(problems))
            self._refuse_rewritten_evidence(self.evidence(), record)

            paths = [str(EVIDENCE_PATH)]
            if mitigation is not None:
                mitigation.__post_init__()
                recorded = self.mitigation(mitigation.id)
                if sorted(mitigation.hazards) != sorted(recorded.hazards):
                    raise ValidationError(
                        f"Recording evidence never changes which hazards {mitigation.id} "
                        "controls; nothing was written"
                    )
                if (
                    mitigation.status in {"implemented", "verified"}
                    and not mitigation.evidence.strip()
                ):
                    raise ValidationError(
                        f"{mitigation.id}: an implemented or verified mitigation must record "
                        "evidence"
                    )
                paths += [self.path_for(mitigation), str(HAZARD_LOG_PATH)]
            for relative in paths:
                self._refuse_ignored(Path(relative))

            (self.root / EVIDENCE_PATH).write_text(
                yaml.safe_dump(record.to_dict(), sort_keys=False, allow_unicode=True),
                encoding="utf-8",
            )
            if mitigation is not None:
                self._write_artefact(mitigation)
                self._write_hazard_log()

            return self._commit_read_back(paths, _commit_message(message), author=author)

    @staticmethod
    def _refuse_rewritten_evidence(previous: EvidenceRecord, record: EvidenceRecord) -> None:
        """A recorded submission is never deleted, moved or changed, except once.

        A waiting submission may gain a decision, or the id of the later
        submission that replaced it, and nothing else. New submissions are
        added after the recorded ones.
        """
        saved = record.submissions

        for index, before in enumerate(previous.submissions):
            after = saved[index] if index < len(saved) else None
            if after == before:
                continue
            once = (
                after is not None
                and before.waiting
                and not after.waiting
                and replace(after, decision=None, replaced_by=None) == before
            )
            if not once:
                raise ValidationError(
                    f"A recorded submission for {before.mitigation_id} from {before.person.name} "
                    "is never deleted or changed, except to record its decision; nothing was "
                    "written"
                )

    def _evidence_problems(self, delegations: Delegations, record: EvidenceRecord) -> list[str]:
        """What is wrong between the delegations, the mitigations and the submissions."""
        known = {mitigation.id for mitigation in self.mitigations()}
        by_id = {value.id: value for value in delegations.delegations}
        problems: list[str] = []

        for submission in record.submissions:
            delegation = by_id.get(submission.delegation_id)
            if delegation is None:
                problems.append(
                    f"A submission for {submission.mitigation_id} names a delegation this file "
                    "does not have"
                )
                continue
            if submission.mitigation_id not in known:
                problems.append(
                    f"A submission names a mitigation this file does not have: "
                    f"{submission.mitigation_id}"
                )
            if submission.mitigation_id != delegation.mitigation_id:
                problems.append(
                    f"A submission for {submission.mitigation_id} names a delegation of "
                    f"{delegation.mitigation_id}"
                )
            if submission.person != delegation.person:
                problems.append(
                    f"A submission from {submission.person.name} names a delegation to "
                    f"{delegation.person.name}"
                )

        return problems

    def workshops(self) -> Workshops:
        """Every workshop recorded in the file, oldest first (ADR 0019).

        A file that has never recorded one has no `.turva/workshops.yaml`,
        and so has none. Version-1 and version-2 files may both hold one.
        """
        path = self.root / WORKSHOPS_PATH
        if not path.exists() and not path.is_symlink():
            return Workshops()
        if not path.is_file() or path.is_symlink():
            raise ValidationError(".turva/workshops.yaml must be a file")
        try:
            return Workshops.from_dict(yaml.safe_load(path.read_text(encoding="utf-8")))
        except yaml.YAMLError as exc:
            raise ValidationError("The workshop YAML could not be read") from exc

    def record_workshop(
        self, workshop: Workshop, author: Author, minutes: str | None = None
    ) -> str | None:
        """Add one workshop to the record, in one attributable commit (ADR 0019).

        Entries only append: one already recorded is never changed or
        removed, so a wrong one is put right by recording another. Who may
        record is the application's decision. Minutes given here are
        written in the same commit, as `save_workshop_minutes` writes them.

        Args:
            workshop: The workshop to add.
            author: Who recorded it.
            minutes: Its minutes, as Markdown, or None to write none yet.

        Returns:
            The new version.

        Raises:
            ValidationError: The file does not validate, the minutes are
                empty or too long, or Git ignores the record's or the
                minutes' path.
        """
        workshop = Workshop.from_dict(workshop.to_dict())
        if minutes is not None:
            minutes = check_minutes(minutes)

        with self.edit():
            self._refuse_invalid("recording a workshop")
            recorded = Workshops((*self.workshops().workshops, workshop))
            self._refuse_ignored(WORKSHOPS_PATH)
            minutes_path = WORKSHOP_MINUTES_DIR / f"{len(recorded.workshops)}.md"
            if minutes is not None:
                self._refuse_ignored(minutes_path)

            (self.root / WORKSHOPS_PATH).write_text(
                yaml.safe_dump(recorded.to_dict(), sort_keys=False, allow_unicode=True),
                encoding="utf-8",
            )
            if minutes is not None:
                (self.root / WORKSHOP_MINUTES_DIR).mkdir(parents=True, exist_ok=True)
                (self.root / minutes_path).write_text(minutes, encoding="utf-8")

            return git.commit_all(
                self.root,
                f"feat(workshops): record a workshop held on {workshop.held_on.isoformat()}",
                author=author,
            )

    def workshop_minutes(self, number: int) -> str | None:
        """The minutes of the workshop recorded `number`th, or None when none are written.

        Workshops are numbered from 1 in the order recorded, which never
        changes, because entries only append.
        """
        path = self.root / WORKSHOP_MINUTES_DIR / f"{number}.md"
        if not path.exists() and not path.is_symlink():
            return None
        if not path.is_file() or path.is_symlink():
            raise ValidationError(f"{WORKSHOP_MINUTES_DIR}/{number}.md must be a file")

        return path.read_text(encoding="utf-8")

    def save_workshop_minutes(self, number: int, minutes: str, author: Author) -> str | None:
        """Write the minutes of one workshop, in one attributable commit.

        Unlike the workshop record, minutes are a document: each save may
        change them, and their history is the file's Git history. Who may
        write them is the application's decision.

        Args:
            number: The workshop's place in the order recorded, from 1.
            minutes: The minutes, as Markdown.
            author: Who wrote them.

        Returns:
            The new version, or None when nothing changed.

        Raises:
            ValidationError: No workshop has that number, the minutes are
                empty or too long, the file does not validate, or Git
                ignores the minutes' path.
        """
        minutes = check_minutes(minutes)
        with self.edit():
            self._refuse_invalid("writing a workshop's minutes")
            count = len(self.workshops().workshops)
            if not 1 <= number <= count:
                raise ValidationError(f"No workshop {number} is recorded in this file")
            path = WORKSHOP_MINUTES_DIR / f"{number}.md"
            self._refuse_ignored(path)
            (self.root / WORKSHOP_MINUTES_DIR).mkdir(parents=True, exist_ok=True)
            (self.root / path).write_text(minutes, encoding="utf-8")

            return git.commit_all(
                self.root,
                f"docs(workshops): write the minutes of workshop {number}",
                author=author,
            )

    def first_commit(self) -> Commit:
        """The commit that created this safety file."""
        return git.first_commit(self.root)

    def confidentiality(self) -> Confidentiality | None:
        """The file's NDA setting, or None when it has never been set (ADR 0011).

        Only a file with a team can hold one, since only a CSO named on the
        team may set it.
        """
        path = self.root / CONFIDENTIALITY_PATH
        if not path.exists() and not path.is_symlink():
            return None
        if self.manifest.schema_version == 1:
            raise ValidationError("A version-1 file cannot record an NDA setting")
        if not path.is_file() or path.is_symlink():
            raise ValidationError(".turva/confidentiality.yaml must be a file")
        try:
            return Confidentiality.from_dict(yaml.safe_load(path.read_text(encoding="utf-8")))
        except yaml.YAMLError as exc:
            raise ValidationError("The NDA setting YAML could not be read") from exc

    @property
    def under_nda(self) -> bool:
        """Whether the file is held under an NDA, and so must never be shared."""
        setting = self.confidentiality()
        return setting is not None and setting.under_nda

    def set_confidentiality(self, *, under_nda: bool, reason: str, author: Author) -> str | None:
        """Turn the NDA setting on, or off with a reason, in one attributable commit.

        Who may is the application's decision: a CSO named on the file's team.
        Turning it off never removes a supplier document already in history.
        """
        setting = Confidentiality(under_nda=under_nda, reason="" if under_nda else reason)
        with self.edit():
            if self.manifest.schema_version == 1:
                raise ValidationError(
                    "Adopt this safety file into an organisation with a file team before "
                    "marking it as under an NDA."
                )
            self._refuse_invalid("changing the NDA setting")
            if self.under_nda == under_nda:
                raise ValidationError(
                    "This safety file is already under an NDA."
                    if under_nda
                    else "This safety file is not under an NDA."
                )
            self._refuse_ignored(CONFIDENTIALITY_PATH)
            (self.root / CONFIDENTIALITY_PATH).write_text(
                yaml.safe_dump(setting.to_dict(), sort_keys=False, allow_unicode=True),
                encoding="utf-8",
            )
            return git.commit_all(
                self.root,
                "feat(confidentiality): mark this safety file as under an NDA"
                if under_nda
                else f"feat(confidentiality): this safety file is no longer under an NDA: {_one_line(reason)}",
                author=author,
            )

    def save_site_settings(self, settings: str, author: Author, *, message: str) -> str | None:
        """Commit new site settings, with the hazard log rewritten to match, in one commit.

        The hazard log is written in the form the new settings call for, so
        the committed log is current as soon as the settings are. Which
        settings are allowed is the application's decision.

        Args:
            settings: The new text of `mkdocs.yml`.
            author: Who the change is attributed to.
            message: The commit message.

        Returns:
            The commit SHA, or None when nothing changed.
        """
        message = _commit_message(message)

        with self.edit():
            self._refuse_invalid("changing the site settings")
            path = self.root / "mkdocs.yml"
            if path.is_symlink():
                raise ValidationError("mkdocs.yml must not be a symbolic link")
            self._refuse_ignored(Path("mkdocs.yml"))
            path.write_text(settings, encoding="utf-8")
            self._write_hazard_log()

            return git.commit_all(self.root, message, author=author)

    @property
    def supports_sources(self) -> bool:
        """Whether this file's layout allows supplier sources (version 3)."""
        return self.manifest.schema_version >= 3

    def enable_supplier_sources(self, author: Author) -> str | None:
        """The explicit, per-file upgrade from version 2 to 3. Never automatic.

        A version-1 file must adopt a file team first: supplier input is
        reviewed by named CSOs, so it needs a team to review it.
        """
        with self.edit():
            version = self.manifest.schema_version
            if version == 1:
                raise ValidationError(
                    "Adopt this safety file into an organisation with a file team before "
                    "adding supplier documents to it."
                )
            if version >= 3:
                raise ValidationError("This safety file can already hold supplier documents.")
            self._refuse_invalid("enabling supplier documents")
            if git.run(
                ["check-ignore", "--", str(MANIFEST_PATH)], cwd=self.root, check=False
            ).strip():
                raise ValidationError("Git ignores the manifest; nothing was written")
            manifest = yaml.safe_load((self.root / MANIFEST_PATH).read_text(encoding="utf-8"))
            manifest["schema_version"] = 3
            (self.root / MANIFEST_PATH).write_text(
                yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8"
            )
            return git.commit_all(
                self.root,
                "feat(sources): allow supplier sources in this safety file",
                author=author,
            )

    # ----------------------------------------------------------------- reading

    def _artefact_paths(self, directory: Path, prefix: str) -> list[Path]:
        absolute = self.root / directory
        if not absolute.is_dir():
            return []
        return sorted(path for path in absolute.glob(f"{prefix}-*.md") if path.name != "index.md")

    def hazards(self) -> list[Hazard]:
        """Every hazard, ordered by identifier."""
        hazards = []
        for path in self._artefact_paths(HAZARDS_DIR, "HAZ"):
            metadata, body = frontmatter.read(path)
            hazard = Hazard.from_frontmatter(metadata, body)
            self._check_id_matches_filename(hazard.id, path)
            if hazard.source and not self.supports_sources:
                raise ValidationError(
                    f"{hazard.id} names a supplier source, but this safety file's layout "
                    "does not allow supplier sources. Refusing to read it."
                )
            hazards.append(hazard)
        return sorted(hazards, key=lambda hazard: hazard.id)

    # ----------------------------------------------------------- supplier input

    def _source_directories(self) -> list[Path]:
        absolute = self.root / SOURCES_DIR
        if not absolute.exists():
            return []
        if not self.supports_sources:
            raise ValidationError(
                "This safety file holds a sources/ directory, but its layout does not "
                "allow supplier sources. Refusing to read it."
            )
        if not absolute.is_dir() or absolute.is_symlink():
            raise ValidationError("sources/ must be a directory")
        return sorted(
            path
            for path in absolute.iterdir()
            if SOURCE_DIRECTORY_PATTERN.fullmatch(path.name)
            and path.is_dir()
            and not path.is_symlink()
        )

    def sources(self) -> list[Source]:
        """Every supplier source, ordered by identifier."""
        sources = []
        for directory in self._source_directories():
            sources.append(self._read_source(directory))
        return sources

    def source(self, source_id: str) -> Source:
        directory = self.root / SOURCES_DIR / source_id
        if source_id not in {path.name for path in self._source_directories()}:
            raise UnknownSourceError(f"There is no supplier source {source_id}")
        return self._read_source(directory)

    def original_path(self, source: Source) -> Path:
        """Where a source's original is committed, relative to the repository."""
        return SOURCES_DIR / source.id / original_name(source.original.media_type)

    def original(self, source_id: str, *, version: str | None = None) -> bytes:
        """A source's original document, as committed at `version`, or as it is now.

        Refused, never returned, when the bytes do not match the checksum the
        source records at that version, so no one reads or compares against
        different bytes. `FileNotFoundError` when it is not there at all.
        """
        if version is None:
            source = self.source(source_id)
            path = self.root / self.original_path(source)
            if not path.is_file() or path.is_symlink():
                raise FileNotFoundError(f"{source_id} has no original")
            data = path.read_bytes()
        else:
            record = git.show(
                self.root, version, f"{SOURCES_DIR.as_posix()}/{source_id}/source.yaml"
            )
            source = Source.from_dict(yaml.safe_load(record))
            entry = git.tree_entry(self.root, version, self.original_path(source).as_posix())
            if entry is None or entry[1] != "blob" or entry[0] not in ("100644", "100755"):
                raise FileNotFoundError(f"{source_id} has no original at {version}")
            data = git.blob_bytes(self.root, entry[2])
        if sha256_of(data) != source.original.sha256:
            raise OriginalMismatchError(
                f"{source_id}'s original no longer matches its recorded checksum. "
                "It is not shown, so no one compares against different bytes."
            )
        return data

    def original_available(self, source: Source) -> bool:
        """Whether a source's original is committed whole, matching its checksum."""
        try:
            self.original(source.id)
        except OSError, OriginalMismatchError:
            return False
        return True

    def _read_source(self, directory: Path) -> Source:
        path = directory / "source.yaml"
        if not path.is_file() or path.is_symlink():
            raise ValidationError(f"{directory.name} has no source.yaml")
        source = Source.from_dict(self._yaml(path))
        if source.id != directory.name:
            raise ValidationError(f"{directory.name}/source.yaml records the id {source.id}")
        return source

    def extractions(self, source_id: str) -> list[Extraction]:
        """Every extraction run of one source, ordered by identifier."""
        directory = self.root / SOURCES_DIR / source_id / "extractions"
        self.source(source_id)
        if not directory.is_dir():
            return []
        runs = []
        for path in sorted(directory.glob("EXT-*.yaml")):
            extraction = Extraction.from_dict(self._yaml(path))
            if extraction.id != path.stem or extraction.source != source_id:
                raise ValidationError(
                    f"{source_id}/extractions/{path.name} records another identity"
                )
            runs.append(extraction)
        return runs

    def reviews(self, source_id: str, extraction_id: str) -> list[ReviewEntry]:
        """The CSO's decisions about one extraction run, oldest first."""
        path = self.root / SOURCES_DIR / source_id / "reviews" / f"{extraction_id}.yaml"
        if not path.exists():
            return []
        return parse_reviews(self._yaml(path))

    # ------------------------------------------------------ adding supplier input

    def next_source_id(self) -> str:
        """The next `SRC` number, never one used before, even if since removed."""
        pattern = re.compile(r"(?:^|/)SRC-(\d{3})(?:/|$)")
        names = [path.name for path in (self.root / SOURCES_DIR).glob("SRC-*")]
        names += git.run(
            ["log", "--format=", "--name-only", "--", SOURCES_DIR.as_posix()], cwd=self.root
        ).split()
        numbers = {int(match.group(1)) for name in names if (match := pattern.search(name))}
        return f"SRC-{max(numbers, default=0) + 1:03d}"

    def add_source(
        self,
        upload: CheckedUpload,
        *,
        author: Author,
        title: str,
        supplier: str,
        supplier_reference: str,
        supplier_version: str,
        supplier_date: date | None,
        supplied_filename: str,
        supersedes: str | None = None,
        confirm_clash: bool = False,
        enable_sources: bool = False,
    ) -> Source:
        """Commit a supplier document and its record to the safety file.

        The bytes are committed as `sources/SRC-00N/original.docx` or
        `original.pdf`, beside `source.yaml`, which records their SHA-256, in
        one attributable commit (ADR 0011). `upload` comes from
        `check_upload`, which refuses a document and scans it for malware
        before this is called and before any lock is taken (ADR 0013), so a
        slow scan never holds up another save. Everything here that can
        refuse an upload runs before anything is written too, so a refused
        upload leaves no file, no commit and no used `SRC` number.

        With `enable_sources`, a file that cannot hold supplier documents yet
        is upgraded to layout version 3 first, in its own commit, but only
        once every check on the upload has passed: a refused first upload
        leaves the file as it was.

        Nothing about the scan is written to the safety file: the caller
        logs it.

        Callers that opened an earlier version wrap this in
        `edit(expected_head=...)`, as for hazards (ADR 0004).
        """
        data = upload.data
        media_type = upload.media_type
        checksum = sha256_of(data)

        with self.edit():
            upgrade = not self.supports_sources
            if upgrade and not enable_sources:
                raise ValidationError(
                    "This safety file cannot hold supplier documents yet. Enable supplier "
                    "sources for it first."
                )
            if upgrade and supersedes is not None:
                raise ValidationError(
                    f"This safety file holds no supplier documents yet, so this one cannot "
                    f"supersede {supersedes}. Nothing was written."
                )
            self._refuse_invalid("adding a supplier document")
            existing = [] if upgrade else self.sources()
            for other in existing:
                if other.original.sha256 == checksum:
                    raise DuplicateSourceError(other.id)
            clashes = [
                other.id
                for other in existing
                if supplier_reference.strip()
                and other.supplier_reference == supplier_reference
                and other.supplier_version == supplier_version
            ]
            if clashes and not confirm_clash:
                raise SupplierClashError(clashes)
            previous = self.source(supersedes) if supersedes is not None else None
            if previous is not None and previous.status != "active":
                raise ValidationError(
                    f"{previous.id} is {previous.status}; only an active source can be superseded"
                )

            source = Source(
                id=self.next_source_id(),
                kind="supplier-dcb0129",
                status="active",
                title=title,
                supplier=supplier,
                supplier_reference=supplier_reference,
                supplier_version=supplier_version,
                supplier_date=supplier_date,
                original=Original(
                    media_type=media_type,
                    size_bytes=len(data),
                    sha256=checksum,
                    supplied_filename=supplied_filename,
                ),
                supersedes=supersedes,
            )
            pending = [source]
            if previous is not None:
                pending.append(replace(previous, status="superseded", superseded_by=source.id))
            for record in pending:
                record.__post_init__()
            original = SOURCES_DIR / source.id / original_name(media_type)
            self._refuse_ignored(SOURCES_DIR / source.id / "source.yaml")
            self._refuse_ignored(original)
            if upgrade:
                # The explicit upgrade, only now that nothing can refuse the upload.
                self.enable_supplier_sources(author)

            for record in pending:
                self._write_source(record)
            (self.root / original).write_bytes(data)
            git.commit_all(
                self.root,
                f"feat({source.id}): add supplier document {_one_line(title)}",
                author=author,
            )
            return source

    def withdraw_source(self, source_id: str, *, reason: str, author: Author) -> Source:
        """Withdraw a source with a reason, as a new commit. Nothing is unlinked or deleted.

        Hazards promoted from it keep their reference, and its original stays
        in the file's history. Removing a mistaken upload means rewriting that
        history, through the procedure outside Turva, recorded as an incident
        (ADR 0011).
        """
        with self.edit():
            self._refuse_invalid("withdrawing a supplier document")
            source = self.source(source_id)
            if source.status == "withdrawn":
                raise ValidationError(f"{source_id} is already withdrawn")
            withdrawn = replace(source, status="withdrawn", withdrawn_reason=reason)
            withdrawn.__post_init__()
            self._write_source(withdrawn)
            git.commit_all(
                self.root, f"feat({source_id}): withdraw supplier document", author=author
            )
            return withdrawn

    def next_extraction_id(self, source_id: str) -> str:
        """The next `EXT` number for one source, never one used before."""
        pattern = re.compile(r"(?:^|/)EXT-(\d{3})\.yaml$")
        folder = SOURCES_DIR / source_id / "extractions"
        names = [path.name for path in (self.root / folder).glob("EXT-*.yaml")]
        names += git.run(
            ["log", "--format=", "--name-only", "--", folder.as_posix()], cwd=self.root
        ).split()
        numbers = {int(match.group(1)) for name in names if (match := pattern.search(name))}
        return f"EXT-{max(numbers, default=0) + 1:03d}"

    def add_extraction(self, extraction: Extraction, *, author: Author) -> Extraction:
        """Record one extraction run of a source, in its own attributable commit.

        The run gets the source's next `EXT` number here, under the lock, so
        two readings never share one. Re-reading a source adds a run; earlier
        runs are kept unchanged (layout rule 11). The run must be of this
        source's exact bytes (rule 10), and a withdrawn source is not read.

        Callers that opened an earlier version wrap this in
        `edit(expected_head=...)`, as for hazards (ADR 0004).
        """
        with self.edit():
            self._refuse_invalid("saving an extraction")
            source = self.source(extraction.source)
            if source.status == "withdrawn":
                raise ValidationError(
                    f"{source.id} is withdrawn; nothing more is extracted from it"
                )
            if extraction.source_sha256 != source.original.sha256:
                raise ValidationError(
                    f"This extraction is of different bytes than {source.id} records. Nothing was written."
                )

            recorded = replace(extraction, id=self.next_extraction_id(source.id))
            recorded.__post_init__()
            path = SOURCES_DIR / source.id / "extractions" / f"{recorded.id}.yaml"
            self._refuse_ignored(path)
            (self.root / path).parent.mkdir(parents=True, exist_ok=True)
            (self.root / path).write_text(
                yaml.safe_dump(recorded.to_dict(), sort_keys=False, allow_unicode=True),
                encoding="utf-8",
            )
            git.commit_all(
                self.root,
                f"feat({source.id}): record {recorded.id}, read by "
                f"{recorded.extractor_name} version {recorded.extractor_version}",
                author=author,
            )
            return recorded

    def extraction(self, source_id: str, extraction_id: str) -> Extraction:
        """One reading of a source; `UnknownSupplierItemError` if it has none by that id."""
        for run in self.extractions(source_id):
            if run.id == extraction_id:
                return run
        raise UnknownSupplierItemError(f"{source_id} has no extraction {extraction_id}")

    def review_status(self, source_id: str) -> ReviewStatus:
        """Whether every item in the source's latest reading has a standing decision.

        Complete is a statement about review, not proof that the reading
        found every hazard the document holds.
        """
        runs = self.extractions(source_id)
        if not runs:
            return ReviewStatus(extraction=None, outstanding=[])

        latest = runs[-1]
        standing = effective_decisions(self.reviews(source_id, latest.id))
        outstanding = [item.id for item in latest.items if item.id not in standing]

        return ReviewStatus(extraction=latest.id, outstanding=outstanding)

    def record_decision(
        self,
        source_id: str,
        extraction_id: str,
        item_id: str,
        decision: Decision,
        *,
        author: Author,
        opened_version: str,
        reason: str = "",
        hazard_id: str | None = None,
        hazards: list[str] | None = None,
        new_hazard: Hazard | None = None,
    ) -> ReviewDecision:
        """Append one CSO decision about one item, in its own attributable commit.

        The decision and every hazard it touches are one commit, with the
        regenerated hazard log, so the reference between a hazard and its
        supplier item is never half made (layout rule 12):

        - `promoted` records `new_hazard`, in the CSO's own words and with
          the CSO's own scores, under the next `HAZ` number. Nothing is
          taken from the item: for an item Turva could not read, the CSO
          wrote every word of it. An item already promoted may be promoted
          again, for another hazard it holds; the new entry names every
          hazard made from it so far;
        - `linked` adds the item to each existing hazard in `hazards`, or to
          `hazard_id` alone;
        - `excluded` touches no hazard;
        - `revoked` withdraws the item's standing decision and takes the item
          off the hazards it named. It never deletes a hazard.

        A candidate and an item Turva could not read take the same decisions
        (layout rule 15). `acknowledged` is no longer recorded: an entry
        already in a review is still read. A decision is made on an
        outstanding item of the source's latest reading; a decided item is
        revoked first, unless it is promoted again. `opened_version` must be
        the version this write starts from: callers wrap this in
        `edit(expected_head=...)`, so a decision made on an older version is
        refused rather than recorded (ADR 0004).
        """
        with self.edit():
            self._refuse_invalid("recording a decision")
            if opened_version != self.head_sha:
                raise StaleVersionError(
                    "This safety file has changed since the decision was opened. "
                    "Nothing was written."
                )

            source = self.source(source_id)
            run = self.extraction(source_id, extraction_id)
            item = run.item(item_id)
            if item is None:
                raise UnknownSupplierItemError(f"{source_id}/{extraction_id} has no item {item_id}")
            runs = self.extractions(source_id)
            if decision != "revoked":
                if source.status == "withdrawn":
                    raise ValidationError(f"{source_id} is withdrawn; its items are not decided")
                if run.id != runs[-1].id:
                    raise ValidationError(
                        f"{run.id} is not {source_id}'s latest extraction, {runs[-1].id}. "
                        "Decide its items there."
                    )

            if decision == "acknowledged":
                raise ValidationError(
                    "An acknowledgement is no longer recorded. Add the item's hazards to the "
                    "log, link it to hazards already there, or leave it out with a reason."
                )
            standing = effective_decisions(self.reviews(source_id, run.id))
            if decision == "revoked" and item_id not in standing:
                raise ValidationError(f"{item_id} has no decision to revoke")
            another = (
                decision == "promoted"
                and item_id in standing
                and standing[item_id].decision == "promoted"
            )
            if decision != "revoked" and item_id in standing and not another:
                raise ValidationError(
                    f"{item_id} is already {standing[item_id].decision}. Revoke that decision first."
                )

            reference = SupplierReference(
                ref=f"{source_id}/{run.id}/{item_id}",
                supplier_id=item.supplier_id if isinstance(item, Candidate) else "",
            )
            changed: list[Hazard] = []
            named: list[str] = []

            if decision == "promoted":
                if new_hazard is None:
                    raise ValidationError("A promotion needs the hazard in the CSO's own words")
                if new_hazard.source:
                    raise ValidationError("A new hazard's supplier reference is set by Turva")
                if new_hazard.mitigations:
                    # Rule 5 needs both sides of a link, which only a hazard save writes.
                    raise ValidationError(
                        "A promoted hazard is recorded without mitigations; link them after"
                    )
                promoted = replace(new_hazard, id=self.next_hazard_id(), source=[reference])
                promoted.initial.__post_init__()
                if promoted.residual is not None:
                    promoted.residual.__post_init__()
                promoted.__post_init__()
                self._validate_cross_references(hazard=promoted)
                changed.append(promoted)
                earlier = standing[item_id].named_hazards if another else []
                named = [*earlier, promoted.id]
            elif new_hazard is not None:
                raise ValidationError(f"Only a promotion records a new hazard, not {decision}")

            covering = [hazard_id] if hazard_id is not None else list(hazards or [])
            if covering and decision != "linked":
                raise ValidationError(
                    f"Only a link names the hazards that cover an item, not {decision}"
                )
            if hazard_id is not None and hazards:
                raise ValidationError("A link names its hazards once")
            if decision == "linked":
                if not covering:
                    raise ValidationError("A link names the hazards that cover the item")
                if len(set(covering)) != len(covering):
                    raise ValidationError("A link names each hazard once")
                changed.extend(
                    self._with_reference(self.hazard(each), reference) for each in covering
                )
                named = covering

            if decision == "revoked":
                for each in standing[item_id].named_hazards:
                    hazard = self.hazard(each)
                    changed.append(
                        replace(
                            hazard,
                            source=[r for r in hazard.source if r.ref != reference.ref],
                            updated=date.today(),
                        )
                    )

            entry = ReviewEntry(
                item=item_id,
                decision=decision,
                opened_version=opened_version,
                hazards=named,
                reason=reason,
            )
            self._append_decision(source_id, run.id, entry, changed, author=author)

            return ReviewDecision(entry=entry, hazard=changed[0] if named else None)

    def _with_reference(self, hazard: Hazard, reference: SupplierReference) -> Hazard:
        """The hazard with one more supplier item it covers."""
        if any(existing.ref == reference.ref for existing in hazard.source):
            raise ValidationError(f"{hazard.id} already references {reference.ref}")

        return replace(hazard, source=[*hazard.source, reference], updated=date.today())

    def _append_decision(
        self,
        source_id: str,
        extraction_id: str,
        entry: ReviewEntry,
        hazards: list[Hazard],
        *,
        author: Author,
    ) -> None:
        """Write the appended review file, each changed hazard and the log, then commit."""
        path = SOURCES_DIR / source_id / "reviews" / f"{extraction_id}.yaml"
        hazard_paths = [self.path_for(hazard) for hazard in hazards]
        # Check every destination before the first write, so an ignored path
        # never leaves half a decision on disk.
        for relative in [path.as_posix(), *hazard_paths, str(HAZARD_LOG_PATH)]:
            self._refuse_ignored(Path(relative))

        entries = [existing.to_dict() for existing in self.reviews(source_id, extraction_id)]
        entries.append(entry.to_dict())
        (self.root / path).parent.mkdir(parents=True, exist_ok=True)
        (self.root / path).write_text(
            yaml.safe_dump(entries, sort_keys=False, allow_unicode=True), encoding="utf-8"
        )
        for hazard in hazards:
            self._write_artefact(hazard)
        self._write_hazard_log()

        named = f" as {', '.join(entry.named_hazards)}" if entry.named_hazards else ""
        self._commit_read_back(
            [path.as_posix(), *hazard_paths, str(HAZARD_LOG_PATH)],
            f"feat({source_id}): {entry.decision} {extraction_id}/{entry.item}{named}",
            author=author,
        )

    def _write_source(self, source: Source) -> None:
        path = self.root / SOURCES_DIR / source.id / "source.yaml"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            yaml.safe_dump(source.to_dict(), sort_keys=False, allow_unicode=True), encoding="utf-8"
        )

    def _refuse_invalid(self, action: str) -> None:
        """Every write refuses a file that does not validate, as hazard saves do."""
        if problems := self.validate():
            raise ValidationError(
                f"This safety file does not validate. Ask an administrator to inspect it "
                f"before {action}: " + "; ".join(problems)
            )

    def _refuse_ignored(self, path: Path) -> None:
        if git.run(["check-ignore", "--", path.as_posix()], cwd=self.root, check=False).strip():
            raise ValidationError(f"Git ignores {path.as_posix()}; nothing was written")

    @staticmethod
    def _yaml(path: Path) -> Any:
        if path.is_symlink():
            raise ValidationError(f"{path.name} must not be a symbolic link")
        try:
            return yaml.safe_load(path.read_text(encoding="utf-8"))
        except yaml.YAMLError as exc:
            raise ValidationError(f"{path.name} could not be read as YAML") from exc

    def mitigations(self) -> list[Mitigation]:
        """Every mitigation, ordered by identifier."""
        mitigations = []
        for path in self._artefact_paths(MITIGATIONS_DIR, "MIT"):
            metadata, body = frontmatter.read(path)
            mitigation = Mitigation.from_frontmatter(metadata, body)
            self._check_id_matches_filename(mitigation.id, path)
            mitigations.append(mitigation)
        return sorted(mitigations, key=lambda mitigation: mitigation.id)

    def hazard(self, hazard_id: str) -> Hazard:
        for hazard in self.hazards():
            if hazard.id == hazard_id:
                return hazard
        raise ValidationError(f"{hazard_id} not found in {self.root}")

    def mitigation(self, mitigation_id: str) -> Mitigation:
        for mitigation in self.mitigations():
            if mitigation.id == mitigation_id:
                return mitigation
        raise ValidationError(f"{mitigation_id} not found in {self.root}")

    @staticmethod
    def _check_id_matches_filename(identifier: str, path: Path) -> None:
        """Layout rule 3.

        A mismatch means someone renamed a file without updating its
        frontmatter, or vice versa. Either way the artefact now has two
        identities and the history of one of them is broken.
        """
        if not path.name.startswith(f"{identifier}-") and path.stem != identifier:
            raise ValidationError(
                f"{path.name} contains id {identifier!r}, which does not match its "
                "filename. The frontmatter id is authoritative; rename the file to "
                f"{identifier}-<slug>.md"
            )

    # ---------------------------------------------------------- identity rules

    def next_hazard_id(self) -> str:
        return self._next_id(HAZARDS_DIR, "HAZ")

    def next_mitigation_id(self) -> str:
        return self._next_id(MITIGATIONS_DIR, "MIT")

    def _next_id(self, directory: Path, prefix: str) -> str:
        """Allocate the next sequential identifier.

        Based on the highest identifier *ever allocated*, which is not the same
        as the highest currently on disk. Git history is consulted as well as
        the working tree, so an identifier whose file was deleted out of band is
        still never handed out again.

        Reuse would be a serious fault rather than a cosmetic one: `git log` for
        the new file would return the deleted hazard's history, silently
        attaching one safety decision's audit trail to a different hazard.
        """
        pattern = re.compile(rf"{prefix}-(\d{{3}})")

        numbers = {
            int(match.group(1))
            for path in self._artefact_paths(directory, prefix)
            if (match := pattern.search(path.name))
        }
        numbers |= {
            int(match.group(1))
            for historical in git.paths_ever_added(self.root, f"{directory}/{prefix}-*.md")
            if (match := pattern.search(Path(historical).name))
        }

        highest = max(numbers, default=0)
        return f"{prefix}-{highest + 1:03d}"

    def path_for(self, artefact: Hazard | Mitigation) -> str:
        directory = HAZARDS_DIR if isinstance(artefact, Hazard) else MITIGATIONS_DIR
        return str(directory / f"{artefact.id}-{slugify(artefact.title)}.md")

    # ----------------------------------------------------------------- writing

    def save_hazard(
        self,
        hazard: Hazard,
        author: Author,
        *,
        message: str | None = None,
    ) -> str | None:
        """Validate, write, regenerate the hazard log, and commit.

        Returns the commit SHA, or None if nothing changed on disk.
        """
        with self.edit():
            # Dataclasses are mutable. Constructor validation alone does not
            # protect a caller that edits a loaded object before saving it.
            hazard.initial.__post_init__()
            if hazard.residual is not None:
                hazard.residual.__post_init__()
            hazard.__post_init__()
            self._validate_cross_references(hazard=hazard)
            return self._save(
                hazard,
                author=author,
                message=message or f"feat({hazard.id}): {hazard.title}",
            )

    def save_mitigation(
        self,
        mitigation: Mitigation,
        author: Author,
        *,
        message: str | None = None,
    ) -> str | None:
        """Validate, write, regenerate the hazard log, and commit."""
        with self.edit():
            mitigation.__post_init__()
            # Legacy version-1 files may lack evidence: keep them readable, but
            # never save an evidenced status without an evidence statement.
            if mitigation.status in {"implemented", "verified"} and not mitigation.evidence.strip():
                raise ValidationError(
                    f"{mitigation.id}: an implemented or verified mitigation must record evidence"
                )
            self._validate_cross_references(mitigation=mitigation)
            return self._save(
                mitigation,
                author=author,
                message=message or f"feat({mitigation.id}): {mitigation.title}",
            )

    def _save(
        self,
        artefact: Hazard | Mitigation,
        *,
        author: Author,
        message: str,
    ) -> str | None:
        # A link is one decision, not two independent saves. Prepare both sides
        # before touching disk, then publish them and the generated log in one
        # attributable commit under the outer edit lock (TH-003/TH-004).
        message = _commit_message(message)
        if problems := self.validate():
            raise ValidationError(
                "This safety file does not validate. Ask an administrator to inspect it "
                "before saving: " + "; ".join(problems)
            )
        pending: list[Hazard | Mitigation] = [artefact]
        related: list[Hazard] | list[Mitigation]
        if isinstance(artefact, Hazard):
            related = self.mitigations()
            selected = artefact.mitigations
            reverse_field = "hazards"
        else:
            related = self.hazards()
            selected = artefact.hazards
            reverse_field = "mitigations"
        for other in related:
            references = getattr(other, reverse_field)
            wanted = other.id in selected
            if (artefact.id in references) != wanted:
                references = [identifier for identifier in references if identifier != artefact.id]
                if wanted:
                    references.append(artefact.id)
                # The field is named at run time, so mypy cannot check its
                # type here; reverse_field is always a list of identifiers.
                reverse_link: dict[str, Any] = {reverse_field: sorted(references)}
                pending.append(
                    replace(
                        other,
                        **reverse_link,
                        updated=max(other.updated, artefact.updated),
                    )
                )

        # Check every destination before the first write, including counterparts
        # and the log. Otherwise an ignored reverse link can leave half an edit.
        paths = [self.path_for(item) for item in pending] + [str(HAZARD_LOG_PATH)]
        for relative in paths:
            if git.run(["check-ignore", "--", relative], cwd=self.root, check=False).strip():
                raise ValidationError(
                    "Git ignores this safety evidence path. Ask an administrator to inspect the ignore rules before saving; nothing from this save was written."
                )
        for item in pending:
            self._write_artefact(item)
        self._write_hazard_log()
        return self._commit_read_back(paths, message, author=author)

    def _commit_read_back(self, written: list[str], message: str, *, author: Author) -> str | None:
        """Commit everything, then prove Git holds each written file exactly as written.

        A hazard's or mitigation's narrative is saved as a document is, so it
        is read back as a document is (ADR 0014). Git can change what it
        stores, through a line-ending rule or a filter in `.gitattributes`,
        so each file in `written` is read back from the new commit and
        compared, byte for byte, with what was put on disk.

        Returns the commit SHA, or None, with no commit, when nothing changed.

        Raises:
            DocumentReadBackError: Git holds different bytes from what was
                written. The commit is named, and left in place for an
                administrator: never reset, and never followed by a second
                commit that would bury it.
            DocumentIntegrityError: Nothing was committed, but only because
                a rule made Git store the change as no change.
        """
        meant = {relative: (self.root / relative).read_bytes() for relative in written}

        sha = git.commit_all(self.root, message, author=author)

        # Read back even when nothing was committed: Git may have stored the
        # files as unchanged only because a rule rewrote them.
        for relative, data in meant.items():
            if self._stored_bytes(sha or "HEAD", relative, size=len(data)) == data:
                continue
            if sha is None:
                raise DocumentIntegrityError(
                    f"Nothing was committed: Git would store {relative} differently from what "
                    "was saved, because of a rule in the safety file's .gitattributes. Ask an "
                    "administrator to inspect it before anything else is saved."
                )
            raise DocumentReadBackError(
                f"{relative} was committed as {sha}, but Git holds different text from what "
                "was saved. The commit has not been undone. Ask an administrator to inspect "
                "it, and the safety file's .gitattributes, before anything else is saved.",
                commit=sha,
            )

        return sha

    def _stored_bytes(self, revision: str, relative: str, *, size: int) -> bytes | None:
        """What Git holds for `relative` at `revision`, or None if it cannot be read.

        Read with a limit of the size that was written, so a blob that grew
        is unreadable, and so different.
        """
        text = self._stored_text(revision, relative, size=size)

        return None if text is None else text.encode("utf-8")

    def _write_artefact(self, item: Hazard | Mitigation) -> None:
        """Write one artefact to its file, named from its title.

        A retitle, or a file named by hand, moves to that name without
        changing the artefact's permanent identity, so one id never has two files.
        """
        relative = self.path_for(item)
        target = self.root / relative

        for existing in self._artefact_paths(Path(relative).parent, item.id.split("-")[0]):
            if existing.name.startswith(f"{item.id}-") and existing != target:
                git.run(
                    ["rm", "--quiet", "--", str(existing.relative_to(self.root))], cwd=self.root
                )

        frontmatter.write(target, item.to_frontmatter(), item.body)

    def close_hazard(
        self,
        hazard_id: str,
        justification: str,
        author: Author,
    ) -> str | None:
        """Close a hazard with a justification.

        There is no `delete_hazard`. Hazards are never deleted - a safety record
        that can disappear is not a safety record - so closing is the only exit,
        and it requires a reason.
        """
        with self.edit():
            hazard = self.hazard(hazard_id)
            hazard.status = "closed"
            hazard.justification = justification
            hazard.updated = date.today()
            return self.save_hazard(
                hazard,
                author,
                message=f"feat({hazard.id}): close hazard",
            )

    def save_document(
        self,
        path: str,
        text: str,
        author: Author,
        *,
        message: str,
    ) -> str | None:
        """Write one document page exactly as given, commit it, and prove Git holds it.

        `path` must name a page that is already committed at HEAD, as a regular
        file: this saves documents, it never creates or moves one. The text is
        written byte for byte, line endings and all, and committed alone under
        `author`. Then the committed blob is read back from Git and compared
        with `text`. Git can change what it stores, through a line-ending rule
        or a filter in `.gitattributes`, so the comparison is the proof that
        the commit holds what was meant.

        Returns the commit SHA, or None, with no commit, when nothing changed.
        A mismatch raises `DocumentReadBackError`, naming the commit. It is
        left in place for an administrator: never reset, and never followed by
        a second commit that would bury it.
        """
        relative = document_path(path)
        data = _document_bytes(text)
        message = _commit_message(message)

        with self.edit():
            try:
                self._committed_file_entry("HEAD", relative)
            except UnreadableSourceError:
                raise ValidationError(
                    f"{relative} is not a document already saved in this safety file. "
                    "Nothing was written."
                ) from None
            target = self.root / relative
            if target.is_symlink() or not target.resolve().is_relative_to(self.root.resolve()):
                raise ValidationError(
                    f"{relative} is a link, which is not saved. Nothing was written."
                )
            if git.run(["check-ignore", "--", relative], cwd=self.root, check=False).strip():
                raise ValidationError(
                    "Git ignores this document's path. Ask an administrator to inspect the "
                    "ignore rules before saving; nothing was written."
                )
            if problems := self.validate():
                raise ValidationError(
                    "This safety file does not validate. Ask an administrator to inspect it "
                    "before saving: " + "; ".join(problems)
                )

            target.write_bytes(data)
            sha = git.commit_all(self.root, message, author=author, paths=[relative])

            # Read back even when nothing was committed: Git may have stored
            # the text as unchanged only because a rule rewrote it.
            if self._stored_text(sha or "HEAD", relative, size=len(data)) == text:
                return sha
            if sha is None:
                raise DocumentIntegrityError(
                    f"Nothing was committed: Git would store {relative} differently from what "
                    "was saved, because of a rule in the safety file's .gitattributes. Ask an "
                    "administrator to inspect it before anything else is saved."
                )
            raise DocumentReadBackError(
                f"{relative} was committed as {sha}, but Git holds different text from what "
                "was saved. The commit has not been undone. Ask an administrator to inspect "
                "it, and the safety file's .gitattributes, before anything else is saved.",
                commit=sha,
            )

    def _stored_text(self, revision: str, relative: str, *, size: int) -> str | None:
        """What Git holds for `relative` at `revision`, or None if it cannot be read as text.

        Read with a limit of the size that was written, so a blob that grew is
        unreadable, and so different.
        """
        try:
            return self.committed_text(revision, relative, max_bytes=max(size, 1))
        except UnreadableSourceError:
            return None

    def _write_hazard_log(self) -> None:
        (self.root / HAZARD_LOG_PATH).write_text(
            render_hazard_log(
                hazards=self.hazards(),
                mitigations=self.mitigations(),
                name=self.manifest.name,
                callouts=draws_callouts(self._site_settings_on_disk()),
            ),
            encoding="utf-8",
        )

    def _site_settings_on_disk(self) -> str | None:
        """The site's `mkdocs.yml` as it will be committed with the log, or None.

        Read from the working tree, since a new safety file's log is written
        before its first commit. A link, or a file too large or not text,
        counts as none, as in `site_settings_at()`.
        """
        path = self.root / "mkdocs.yml"
        if path.is_symlink() or not path.is_file():
            return None

        data = path.read_bytes()
        if len(data) > MAX_SITE_SETTINGS_BYTES or b"\0" in data:
            return None
        try:
            return data.decode("utf-8")
        except UnicodeDecodeError:
            return None

    def site_settings_at(self, revision: str) -> str | None:
        """The site's `mkdocs.yml` as committed at `revision`, or None.

        None when the file has none, or it cannot be read as text within
        `MAX_SITE_SETTINGS_BYTES`. `draws_callouts()` counts either as a
        site that draws callouts, as the older files' sites do.
        """
        try:
            return self.committed_text(revision, "mkdocs.yml", max_bytes=MAX_SITE_SETTINGS_BYTES)
        except UnreadableSourceError:
            return None

    # -------------------------------------------------------------- validation

    def _validate_cross_references(
        self,
        *,
        hazard: Hazard | None = None,
        mitigation: Mitigation | None = None,
    ) -> None:
        """Layout rule 5: references must exist and agree on both sides.

        Checked against what is already on disk plus the artefact being saved,
        so saving a hazard that names a mitigation which does not exist yet
        fails loudly instead of leaving a dangling reference in the record.
        """
        if hazard is not None:
            known = {existing.id for existing in self.mitigations()}
            unknown = set(hazard.mitigations) - known
            if unknown:
                raise ValidationError(
                    f"{hazard.id} references mitigations that do not exist: "
                    f"{', '.join(sorted(unknown))}. Create them first, or remove "
                    "the reference."
                )
        if mitigation is not None:
            known = {existing.id for existing in self.hazards()}
            unknown = set(mitigation.hazards) - known
            if unknown:
                raise ValidationError(
                    f"{mitigation.id} references hazards that do not exist: "
                    f"{', '.join(sorted(unknown))}."
                )

    def validate(self) -> list[str]:
        """Check the whole safety file. Returns a list of problems, empty if sound.

        Returns rather than raises, because the interface needs to show a CSO
        everything that is wrong at once, not the first thing.
        """
        problems: list[str] = []

        try:
            hazards = self.hazards()
        except Exception as exc:  # noqa: BLE001 - reporting, not handling
            return [f"could not read hazards: {exc}"]
        try:
            mitigations = self.mitigations()
        except Exception as exc:  # noqa: BLE001
            return [f"could not read mitigations: {exc}"]

        hazard_ids = {hazard.id for hazard in hazards}
        mitigation_ids = {mitigation.id for mitigation in mitigations}

        for hazard in hazards:
            for mitigation_id in hazard.mitigations:
                if mitigation_id not in mitigation_ids:
                    problems.append(f"{hazard.id} references unknown {mitigation_id}")
                else:
                    reverse = self.mitigation(mitigation_id).hazards
                    if hazard.id not in reverse:
                        problems.append(
                            f"{hazard.id} lists {mitigation_id}, but {mitigation_id} "
                            f"does not list {hazard.id}"
                        )

        for mitigation in mitigations:
            for hazard_id in mitigation.hazards:
                if hazard_id not in hazard_ids:
                    problems.append(f"{mitigation.id} references unknown {hazard_id}")
                else:
                    reverse = self.hazard(hazard_id).mitigations
                    if mitigation.id not in reverse:
                        problems.append(
                            f"{mitigation.id} lists {hazard_id}, but {hazard_id} "
                            f"does not list {mitigation.id}"
                        )

        problems.extend(self._validate_sources(hazards))
        try:
            self.confidentiality()
        except ValidationError as exc:
            problems.append(str(exc))
        problems.extend(self._validate_delegations())
        problems.extend(self._validate_evidence())
        problems.extend(self._validate_workshops())
        problems.extend(self._validate_workshop_minutes())
        return problems

    def _validate_workshops(self) -> list[str]:
        """The workshop record reads, and no committed entry was changed or removed."""
        try:
            self.workshops()
        except ValidationError as exc:
            return [str(exc)]

        committed = self._committed_versions(WORKSHOPS_PATH)
        current = self._current_text(WORKSHOPS_PATH)
        if committed and current is None:
            return [".turva/workshops.yaml was removed; workshops only append"]

        previous: list[Any] = []
        for text in [*committed, *([current] if current is not None else [])]:
            try:
                entries = (yaml.safe_load(text) or {}).get("workshops", [])
            except yaml.YAMLError, AttributeError:
                return [".turva/workshops.yaml could not be read as YAML"]
            if not isinstance(entries, list) or entries[: len(previous)] != previous:
                return [".turva/workshops.yaml changed an earlier workshop; workshops only append"]
            previous = entries

        return []

    def _validate_workshop_minutes(self) -> list[str]:
        """Each minutes file is a regular file for a workshop that is recorded."""
        directory = self.root / WORKSHOP_MINUTES_DIR
        if not directory.exists() and not directory.is_symlink():
            return []
        if not directory.is_dir() or directory.is_symlink():
            return [f"{WORKSHOP_MINUTES_DIR} must be a directory"]
        try:
            count = len(self.workshops().workshops)
        except ValidationError:
            return []

        problems: list[str] = []
        for path in sorted(directory.iterdir()):
            stem = path.name.removesuffix(".md")
            if not path.name.endswith(".md") or not stem.isdecimal() or str(int(stem)) != stem:
                problems.append(f"{WORKSHOP_MINUTES_DIR}/{path.name} is not named for a workshop")
                continue
            if not 1 <= int(stem) <= count:
                problems.append(f"{WORKSHOP_MINUTES_DIR}/{path.name} has no workshop recorded")
                continue
            if not path.is_file() or path.is_symlink():
                problems.append(f"{WORKSHOP_MINUTES_DIR}/{path.name} must be a file")
                continue
            try:
                check_minutes(path.read_text(encoding="utf-8"))
            except UnicodeDecodeError:
                problems.append(f"{WORKSHOP_MINUTES_DIR}/{path.name} must be UTF-8 text")
            except ValidationError as exc:
                problems.append(f"{WORKSHOP_MINUTES_DIR}/{path.name}: {exc}")

        return problems

    def _current_text(self, file_path: Path) -> str | None:
        path = self.root / file_path
        return path.read_text(encoding="utf-8") if path.is_file() else None

    def _validate_delegations(self) -> list[str]:
        """The delegation record reads, and agrees with the team and mitigations."""
        try:
            delegations = self.delegations()
            if not delegations.delegations:
                return []
            team = self.team()
        except (ValidationError, SchemaVersionError) as exc:
            return [str(exc)]
        if team is None:
            return ["Delegations are recorded, but the file has no team"]

        return self._delegation_problems(team, delegations)

    def _validate_evidence(self) -> list[str]:
        """The evidence record reads, and agrees with the delegations and mitigations."""
        try:
            record = self.evidence()
            if not record.submissions:
                return []
            delegations = self.delegations()
        except (ValidationError, SchemaVersionError) as exc:
            return [str(exc)]

        return self._evidence_problems(delegations, record)

    def _validate_sources(self, hazards: list[Hazard]) -> list[str]:
        """Layout rules 9 to 13, for supplier sources, extractions and decisions."""
        problems: list[str] = []
        if not self.supports_sources:
            if (self.root / SOURCES_DIR).exists():
                problems.append("sources/ exists, but this file's layout does not allow it")
            return problems
        try:
            directories = self._source_directories()
        except Exception as exc:  # noqa: BLE001 - reporting, not handling
            return [f"could not read sources: {exc}"]
        problems.extend(self._validate_nothing_removed())
        if (self.root / SOURCES_DIR).is_dir():
            problems.extend(self._validate_sources_root(directories))
        source_ids = {directory.name for directory in directories}

        # Every decision naming a hazard, keyed by its full reference.
        named: dict[str, set[str]] = {}
        items: set[str] = set()
        for directory in directories:
            try:
                source = self._read_source(directory)
            except Exception as exc:  # noqa: BLE001
                problems.append(f"{directory.name}: {exc}")
                continue
            problems.extend(self._validate_source_entries(directory, source))
            problems.extend(self._validate_checksum_unchanged(source))
            for name in ("supersedes", "superseded_by"):
                other = getattr(source, name)
                if other is not None and other not in source_ids:
                    problems.append(f"{source.id}.{name} names {other}, which does not exist")
            try:
                runs = self.extractions(source.id)
            except Exception as exc:  # noqa: BLE001
                problems.append(f"{source.id}: could not read extractions: {exc}")
                continue
            for run in runs:
                prefix = f"{source.id}/{run.id}"
                # Rule 10: an extraction is of these exact bytes.
                if run.source_sha256 != source.original.sha256:
                    problems.append(
                        f"{prefix} was read from different bytes than {source.id} records"
                    )
                # Rule 11: an extraction is never modified, and reviews only append.
                problems.extend(
                    self._validate_unmodified(
                        SOURCES_DIR / source.id / "extractions" / f"{run.id}.yaml"
                    )
                )
                review_path = SOURCES_DIR / source.id / "reviews" / f"{run.id}.yaml"
                problems.extend(self._validate_append_only(review_path))
                try:
                    entries = self.reviews(source.id, run.id)
                except Exception as exc:  # noqa: BLE001
                    problems.append(f"{prefix}: could not read reviews: {exc}")
                    continue
                for entry in entries:
                    if run.item(entry.item) is None:
                        problems.append(
                            f"{prefix}: a decision names {entry.item}, which this run does not hold"
                        )
                for item_id in (item.id for item in run.items):
                    items.add(f"{prefix}/{item_id}")
                for item_id, entry in effective_decisions(entries).items():
                    for hazard_id in entry.named_hazards:
                        named.setdefault(f"{prefix}/{item_id}", set()).add(hazard_id)

        # Rule 12: hazard source references resolve, in both directions.
        listed: dict[str, set[str]] = {}
        for hazard in hazards:
            for reference in hazard.source:
                listed.setdefault(reference.ref, set()).add(hazard.id)
                if reference.ref not in items:
                    problems.append(f"{hazard.id} references unknown {reference.ref}")
                elif hazard.id not in named.get(reference.ref, set()):
                    problems.append(
                        f"{hazard.id} references {reference.ref}, but no standing decision "
                        f"on {reference.ref} names {hazard.id}"
                    )
        for ref, hazard_ids in named.items():
            for hazard_id in hazard_ids - listed.get(ref, set()):
                problems.append(
                    f"A decision on {ref} names {hazard_id}, but {hazard_id} does not reference it"
                )
        return problems

    def _validate_sources_root(self, directories: list[Path]) -> list[str]:
        # Rule 9: `sources/` holds source directories and nothing else, so an
        # original is always inside the source it belongs to.
        known = set(directories)
        problems = []
        for path in sorted((self.root / SOURCES_DIR).iterdir()):
            if path in known:
                continue
            found = sorted(path.rglob("*")) if path.is_dir() and not path.is_symlink() else []
            names = ", ".join(item.relative_to(self.root).as_posix() for item in found) or path.name
            problems.append(f"sources/ holds {names}, outside any source directory")
        return problems

    def _validate_source_entries(self, directory: Path, source: Source) -> list[str]:
        # Rule 9 and ADR 0011: a source directory holds its record, its
        # extractions, its reviews and exactly one original, named by its media
        # type, whose bytes match the checksum the record holds.
        name = original_name(source.original.media_type)
        problems = [
            f"{directory.name} holds {path.name}, which a source must not contain"
            for path in sorted(directory.iterdir())
            if path.name not in SOURCE_ENTRIES | {name}
        ]
        original = directory / name
        if not original.is_file() or original.is_symlink():
            problems.append(f"{directory.name} has no {name}")
        elif sha256_of(original.read_bytes()) != source.original.sha256:
            problems.append(f"{directory.name}/{name} does not match its recorded checksum")
        runs: set[str] = set()
        for folder in ("extractions", "reviews"):
            path = directory / folder
            if not path.exists():
                continue
            if not path.is_dir() or path.is_symlink():
                problems.append(f"{directory.name}/{folder} must be a directory")
                continue
            for entry in sorted(path.iterdir()):
                if not RUN_FILE_PATTERN.fullmatch(entry.name) or not entry.is_file():
                    problems.append(
                        f"{directory.name}/{folder} holds {entry.name}, which a source must not contain"
                    )
                elif folder == "extractions":
                    runs.add(entry.name)
                elif entry.name not in runs:
                    problems.append(
                        f"{directory.name}/reviews/{entry.name} records decisions about a run "
                        "that does not exist"
                    )
        return problems

    def _validate_nothing_removed(self) -> list[str]:
        # Rules 9 and 11: supplier records are appended to, never deleted. A
        # withdrawn source stays, with its reason.
        added = git.run(
            ["log", "--no-renames", "--diff-filter=A", "--format=", "--name-only", "--", "sources"],
            cwd=self.root,
        ).split()
        return [
            f"{path} has been removed; supplier records are never deleted"
            for path in sorted(set(added))
            if not (self.root / path).exists()
        ]

    def _committed_versions(self, file_path: Path) -> list[str]:
        """Every committed version of a file at exactly this path, oldest first.

        Not `history()`, which follows renames: a new extraction that resembles
        an old one must not be read as the old one's later version.
        """
        path = file_path.as_posix()
        shas = git.run(
            ["log", "--no-renames", "--diff-filter=AM", "--format=%H", "--", path], cwd=self.root
        ).split()
        return [self.version_at(sha, path) for sha in reversed(shas)]

    def _validate_checksum_unchanged(self, source: Source) -> list[str]:
        # Rule 9: the recorded checksum is the identity; it never changes.
        path = SOURCES_DIR / source.id / "source.yaml"
        versions = self._committed_versions(path)
        if not versions:
            return []
        try:
            first = Source.from_dict(yaml.safe_load(versions[0]))
        except Exception as exc:  # noqa: BLE001
            return [f"{source.id}: its first committed record could not be read: {exc}"]
        if first.original.to_dict() != source.original.to_dict():
            return [f"{source.id}: its recorded original has changed since it was first committed"]
        return []

    def _validate_unmodified(self, file_path: Path) -> list[str]:
        versions = self._committed_versions(file_path)
        current = (self.root / file_path).read_text(encoding="utf-8")
        if len(versions) > 1 or (versions and versions[-1] != current):
            return [f"{file_path.as_posix()} has been modified; an extraction is never changed"]
        return []

    def _validate_append_only(self, file_path: Path) -> list[str]:
        versions = self._committed_versions(file_path)
        if (self.root / file_path).exists():
            versions.append((self.root / file_path).read_text(encoding="utf-8"))
        problems = []
        previous: list[Any] = []
        for text in versions:
            try:
                entries = yaml.safe_load(text) or []
            except yaml.YAMLError:
                problems.append(f"{file_path.as_posix()} could not be read as YAML")
                break
            if not isinstance(entries, list) or entries[: len(previous)] != previous:
                problems.append(
                    f"{file_path.as_posix()} changed an earlier decision; reviews only append"
                )
                break
            previous = entries
        return problems

    # ------------------------------------------------------------- audit trail

    def history(self, file_path: str | None = None, limit: int | None = 50) -> list[Commit]:
        """The commit history of one artefact, or of the whole safety file.

        Newest first, and complete when `limit` is None.
        """
        return git.history(self.root, file_path=file_path, limit=limit)

    def history_between(self, file_path: str, since: str, until: str) -> list[Commit]:
        """The commits after `since`, up to `until`, that changed one artefact.

        Oldest first. Both versions must be full commit references, so
        nothing a caller passes can reach Git as an option.

        Raises:
            ValueError: A version is not a full commit reference.
        """
        _require_full_sha(since)
        _require_full_sha(until)

        return git.history_between(self.root, since, until, file_path)

    def is_ancestor(self, ancestor: str, descendant: str) -> bool:
        """Whether `ancestor` is a commit Git knows, and `descendant` or one before it.

        A version that is not in the repository is not an ancestor of
        anything, so the answer is False rather than an error.

        Raises:
            ValueError: A version is not a full commit reference.
        """
        _require_full_sha(ancestor)
        _require_full_sha(descendant)
        if not (git.is_commit(self.root, ancestor) and git.is_commit(self.root, descendant)):
            return False

        return git.is_ancestor(self.root, ancestor, descendant)

    def record_history_between(self, identifier: str, since: str, until: str) -> list[Commit]:
        """The commits after `since`, up to `until`, that changed one hazard or mitigation.

        Oldest first. A retitle moves the record's file, so this follows it
        by identifier, under any of its names.

        Raises:
            ValueError: A version is not a full commit reference, or the
                identifier is not a hazard's or mitigation's.
        """
        _require_full_sha(since)
        _require_full_sha(until)

        return git.record_history_between(
            self.root, since, until, _record_directory(identifier).as_posix(), identifier
        )

    def record_path_at(self, revision: str, identifier: str) -> str | None:
        """Where a hazard or mitigation was committed at `revision`, or None if it was not.

        Found by its identifier, so a retitle in between does not lose it.

        Raises:
            ValueError: The version is not a full commit reference, or the
                identifier is not a hazard's or mitigation's.
            ValidationError: Two files at that version name the record.
        """
        _require_full_sha(revision)
        directory = _record_directory(identifier)
        names = [
            name
            for name in git.tree_names(self.root, revision, directory.as_posix())
            if name.startswith(f"{identifier}-") and name.endswith(".md")
        ]

        if len(names) > 1:
            raise ValidationError(
                f"{identifier} has more than one file at {revision}, so Turva cannot tell "
                "which is the record."
            )

        return (directory / names[0]).as_posix() if names else None

    def hazard_history(self, hazard_id: str, limit: int | None = 50) -> list[Commit]:
        """Every recorded decision about one hazard."""
        return self.history(self.path_for(self.hazard(hazard_id)), limit=limit)

    def mitigation_history(self, mitigation_id: str, limit: int | None = 50) -> list[Commit]:
        """Every recorded decision about one mitigation, including link changes."""
        return self.history(self.path_for(self.mitigation(mitigation_id)), limit=limit)

    def version_at(self, revision: str, file_path: str) -> str:
        """An artefact as it stood at a past commit."""
        return git.show(self.root, revision, file_path)

    def committed_text(self, revision: str, file_path: str, *, max_bytes: int) -> str:
        """Bounded UTF-8 text of a regular file exactly as committed at `revision`.

        Reads the Git object, never the working tree, so an uncommitted or
        ignored edit cannot be presented as the committed source. Symlinks,
        submodules and directories are refused rather than followed, and an
        oversized or undecodable source is refused whole rather than truncated.
        """
        if type(max_bytes) is not int or max_bytes <= 0:
            raise ValueError("The committed text reading limit must be a positive integer.")
        obj, size = self._committed_file_entry(revision, file_path)
        if size is None or size > max_bytes:
            raise UnreadableSourceError(
                "too-large", f"{file_path} is larger than the {max_bytes}-byte reading limit."
            )
        data = git.blob_bytes(self.root, obj)
        if len(data) > max_bytes:
            raise UnreadableSourceError(
                "too-large", f"{file_path} is larger than the {max_bytes}-byte reading limit."
            )
        if b"\0" in data:
            raise UnreadableSourceError("not-text", f"{file_path} contains non-text NUL bytes.")
        try:
            return data.decode("utf-8")
        except UnicodeDecodeError:
            raise UnreadableSourceError(
                "not-text", f"{file_path} is not valid UTF-8 text."
            ) from None

    def _committed_file_entry(self, revision: str, file_path: str) -> tuple[str, int | None]:
        """The object and size of `file_path` at `revision`, if it is a regular file.

        Symlinks, submodules and directories are refused rather than followed.
        """
        entry = git.tree_entry(self.root, revision, file_path)
        if entry is None:
            raise UnreadableSourceError(
                "missing", f"{file_path} is not present in the committed version {revision}."
            )
        mode, kind, obj, size = entry
        if kind != "blob" or mode not in {"100644", "100755"}:
            raise UnreadableSourceError(
                "not-a-file",
                f"{file_path} is committed as a link or other non-file entry, which is not read.",
            )

        return obj, size

    @property
    def head_sha(self) -> str:
        return git.head_sha(self.root)

    @property
    def is_clean(self) -> bool:
        return git.is_clean(self.root)


def _one_line(text: str) -> str:
    """Text for a commit subject: whitespace collapsed, kept short."""
    words = " ".join(text.split())
    return words if len(words) <= 60 else words[:57].rstrip() + "..."

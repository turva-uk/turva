"""Creating safety files: the bridge between Django and the storage layer.

The ordering here is the whole point, so it is worth stating: **the repository
is created first, and the index row second.** The repository is the system of
record. If the database write fails afterwards, the evidence still exists on
disk and `reindex_safety_files` recovers it. Doing it the other way round would
allow a row describing a safety file that was never written.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Sequence
from dataclasses import dataclass, replace
from uuid import UUID

from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from app.accounts.models import User
from app.organisations.models import Membership, Organisation
from app.safetyfiles.access import (  # noqa: F401 - shared public import
    check_responsible,
    checked_csos,
    creation_organisations,
    edit_evidence,
    identity_for,
    visible_to,
)
from app.safetyfiles.blocks import INVISIBLE_CHARACTERS
from app.safetyfiles.document_saves import (
    SITE_SETTINGS_UNKNOWN,
    Part,
    SaveRefused,
    checked_save,
)
from app.safetyfiles.documents import BY_KEY, MAX_SOURCE_BYTES, site_reading_at
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.narratives import NARRATIVE_AS_PARTS, proven_narrative
from app.safetyfiles.plain_fields import check_shown_as_typed
from safety_file import Author, SafetyFileRepository
from safety_file.errors import UnreadableSourceError, ValidationError
from safety_file.models import Assessment, Hazard, Mitigation
from safety_file.team import FileTeam
from safety_file.words import Markdown, Words, one_line_problem

logger = logging.getLogger(__name__)

#: Written into template fields the creating user has not supplied. Deliberately
#: conspicuous: a safety case with unanswered sections should read as unfinished
#: rather than quietly plausible. The same reasoning as leaving the sign-off
#: block of a new safety case report blank.
TO_BE_COMPLETED = "*To be completed.*"

#: An email address that can be written as a Markdown link, `<...>`: no
#: space, angle bracket or backslash, which would end the link or be read
#: inside it as typed.
LINKABLE_EMAIL = re.compile(r"[^\s<>\\@]+@[^\s<>\\@]+")

#: Why a safety file cannot be created in an organisation. Shown to the person,
#: so it says what to do.
NOT_APPOINTED = (
    "You do not hold a current CSO appointment in this organisation. "
    "Reload the page to see your organisations."
)

#: Slug length cap, leaving room for the numeric suffix a collision adds.
MAX_SLUG_LENGTH = 72


@dataclass(frozen=True)
class SafetyFileDetails:
    """What the creating user types. Everything else is chosen, derived or deferred.

    The organisation is not among them: it is chosen from the creator's own
    organisations and passed to `create_safety_file()` as the `Organisation`
    itself, so its name is written as Turva records it, never as typed.
    """

    name: str
    standard: str
    intended_use: str


def allocate_slug(name: str) -> str:
    """A unique, filesystem-safe directory name for a new safety file.

    Checked against both the database *and* the filesystem. The filesystem check
    is not redundant: a repository can exist without a row, which is exactly the
    state left behind if an earlier creation failed between the two writes, and
    reusing that directory would graft a new safety file onto another's history.
    """
    base = slugify(name)[:MAX_SLUG_LENGTH].strip("-") or "safety-file"
    root = settings.SAFETY_FILE_ROOT

    candidate = base
    suffix = 1
    while SafetyFile.objects.filter(slug=candidate).exists() or (root / candidate).exists():
        suffix += 1
        candidate = f"{base}-{suffix}"
    return candidate


def author_for(user: User) -> Author:
    """The Git identity a user's changes are committed under.

    Falls back to the email address when no name is recorded, because a commit
    must always name someone. It must never fall back to a service account -
    see TH-004 in SAFETY.md.
    """
    return Author(name=user.get_full_name() or user.email, email=user.email)


def template_values(
    details: SafetyFileDetails, owner: User, organisation: str
) -> dict[str, Words | Markdown]:
    """Fill the template's placeholders.

    The creating user answers three questions and chooses the organisation,
    whose name is `organisation`. Their own name and email become
    the Clinical Safety Officer details, because the person setting up a safety
    file is almost always the CSO - and where that is wrong it is visible in the
    rendered document and editable afterwards.

    Everything else is marked as outstanding rather than invented. Phase one's
    workflow is shell project, then AI-assisted discovery, then the customer
    fills the gaps, so unanswered fields are the expected state of a new file.

    What a person typed, here or in their profile, is `Words`, which the
    scaffold writes so every reader shows the characters typed. Only what
    Turva writes itself is `Markdown`: the "To be completed" marker and the
    email links.

    Raises:
        ValidationError: The creator's email address cannot be written as a
            link, which the clinical risk management plan's contact row is.
    """
    if not LINKABLE_EMAIL.fullmatch(owner.email):
        raise ValidationError(
            "the creator's email address cannot be written into the safety file as a "
            "link, because it holds a space, an angle bracket or a backslash"
        )

    to_be_completed = Markdown(TO_BE_COMPLETED)

    return {
        "organisation": Words(organisation),
        # Each line typed is its own paragraph, as it looked in the box.
        "intended_use": Words(details.intended_use, paragraphs=True),
        # An address written bare is a link on the file's own site and plain
        # text in Turva, so it would lock the table it sits in. In angle
        # brackets every reader, and the editor, show it as a link.
        "cso_name": Words(owner.get_full_name()) or Markdown(f"<{owner.email}>"),
        # The template puts this inside `<...>` already.
        "cso_email": Markdown(owner.email),
        # From the creator's profile when they have recorded one. Turva has not
        # checked it against the regulator's register, and the generated
        # documents say so - see the note in the clinical risk management plan
        # template. A safety file that printed an unverified registration as
        # though it were confirmed would be making a claim on someone's behalf
        # that nobody had checked (TH-009 in SAFETY.md).
        "cso_registration": Words(owner.professional_registration) or to_be_completed,
        "clinical_context": to_be_completed,
        "risk_acceptability_criteria": to_be_completed,
        "governance": to_be_completed,
        "residual_risk_statement": to_be_completed,
    }


def create_safety_file(
    details: SafetyFileDetails,
    owner: User,
    organisation: Organisation,
    *,
    expected_appointment: UUID | str,
    reason: str,
) -> SafetyFile:
    """Scaffold a repository with its clinical safety team, and index it.

    The file is created in `organisation`, one where the owner holds a
    current CSO appointment, with the owner as its accountable CSO and the
    team in its first version (ADR 0006, amended 22 December 2026). So a new
    file is never outside the team it was created for.

    Returns the index row. Raises whatever the storage layer raises if the
    repository cannot be written - there is nothing useful to do with a failure
    here except show it, since no safety file was created.

    Args:
        details: What the owner typed.
        owner: The person creating the file, its first accountable CSO.
        organisation: The organisation chosen for the file.
        expected_appointment: The owner's CSO appointment in `organisation`
            as the form showed it, so a changed appointment is refused.
        reason: The owner's reason for the team decision, recorded with it.

    Raises:
        PermissionDenied: The owner holds no current CSO appointment in
            `organisation`. Nothing was written. The check is here, at the
            shared boundary, so no caller can create a file without it.
        StaleVersionError: The appointment changed after the form opened.
            Nothing was written.
    """
    with transaction.atomic():
        # The organisation's row, then the owner's: the order `locked_file()`
        # keeps, with no file row yet to lock. Withdrawing an appointment
        # takes the organisation's row, so it waits until the file and its
        # team are committed, or the check below sees it withdrawn.
        locked = Organisation.objects.select_for_update().filter(pk=organisation.pk).first()
        User.objects.select_for_update().get(pk=owner.pk)
        if locked is None or locked.pk not in {
            choice.pk for choice in creation_organisations(owner)
        }:
            raise PermissionDenied(NOT_APPOINTED)

        member = Membership.objects.get(organisation=locked, user=owner)
        checked = checked_csos(locked, [str(member.pk)], {str(member.pk): expected_appointment})
        team = FileTeam(
            organisation_id=str(locked.pk),
            organisation_name=locked.name,
            accountable=identity_for(checked[str(member.pk)]),
            collaborators=(),
            members=(),
            reason=reason,
        )

        _refuse_unstorable_organisation(locked.name)

        # Before anything is written, so a creator whose email cannot be
        # written into the file leaves no empty folder behind.
        values = template_values(details, owner, locked.name)

        # Reserve the directory atomically. Two requests can choose the same
        # slug between a filesystem check and Git init; only one may claim
        # that path.
        settings.SAFETY_FILE_ROOT.mkdir(parents=True, exist_ok=True)
        while True:
            slug = allocate_slug(details.name)
            try:
                (settings.SAFETY_FILE_ROOT / slug).mkdir()
                break
            except FileExistsError:
                continue
        safety_file = SafetyFile(
            slug=slug,
            name=details.name,
            standard=details.standard,
            organisation=locked.name,
            organisation_unit=locked,
            team_managed=True,
            owner=owner,
        )

        template_dir = settings.SAFETY_FILE_TEMPLATE_ROOT / _template_for(details.standard)

        # The repository first, with its team in the same first commit. Its
        # manifest carries the UUID allocated above, so the row and the
        # repository agree on identity from the moment both exist.
        SafetyFileRepository.create(
            safety_file.repository_path,
            name=details.name,
            standard=details.standard,
            template_dir=template_dir,
            values=values,
            author=author_for(owner),
            project_id=str(safety_file.id),
            team=team,
        )

        try:
            with transaction.atomic():
                safety_file.save()
        except Exception:
            # Deliberately not deleting the repository. It is the system of
            # record, it is valid, and `reindex_safety_files` will adopt it
            # with its team. Removing evidence to tidy up after a database
            # error is the wrong instinct.
            logger.exception(
                "Indexing failed for safety file %s at %s. The repository exists and "
                "is intact; run `manage.py reindex_safety_files` to adopt it.",
                safety_file.id,
                safety_file.repository_path,
            )
            raise

    return safety_file


def _refuse_unstorable_organisation(name: str) -> None:
    """Refuse an organisation name a new safety file could not store as named.

    An operator names an organisation, and nothing there checks the name
    fits on one line, as a heading, a table cell and quoted YAML need. A
    name that does not is refused here, with nothing written, rather than
    written so it reads as something else.

    Raises:
        ValidationError: The name holds a line break, a control character or
            a character nobody can see.
    """
    hidden = [label for character, label in INVISIBLE_CHARACTERS.items() if character in name]
    problem = one_line_problem(name) or (
        f"a character nobody can see: {', '.join(hidden)}" if hidden else None
    )
    if problem is not None:
        raise ValidationError(
            f"the organisation's name holds {problem}, so it cannot be written into "
            "a safety file; an operator must correct the organisation's name"
        )


def save_hazard(
    safety_file: SafetyFile,
    actor: User,
    values: dict,
    *,
    expected_head: str,
    hazard_id: str | None = None,
    narrative: Sequence[Part] | None = None,
) -> tuple[Hazard, str]:
    """One deliberate, authorised form save to the repository, never a DB row.

    Identifier allocation, stale-version check, validation, generated log and
    attributable commit are inside one shared repository lock. Existing links,
    identifiers and creation dates cannot be changed by this operation.

    `narrative` is the narrative's save, part by part, proven against the
    stored narrative with `proven_narrative()` before anything is written.
    Left out, the stored narrative is kept as it is.

    Raises:
        SaveRefused: The narrative's save could not be proven, or the hazard
            log could not show a field as typed. Nothing was saved.
    """
    allowed = {
        "title",
        "status",
        "owner",
        "cause",
        "effect",
        "harm",
        "justification",
        "initial",
        "residual",
    }
    _no_narrative_text(values)
    if set(values) - allowed:
        raise ValidationError(
            "Identifiers, dates, mitigation links and derived risk cannot be set by this save."
        )

    with edit_evidence(safety_file, actor, expected_head) as repository:
        data = dict(values)
        if "owner" in data:
            recorded = None if hazard_id is None else repository.hazard(hazard_id).owner
            data["owner"] = check_responsible(safety_file, repository, data["owner"], recorded)

        for field in ("initial", "residual"):
            if field == "residual" and field in data and data[field] is None:
                # Layout rule 14: an open hazard may wait for this assessment.
                continue
            if field in data:
                if not isinstance(data[field], dict) or set(data[field]) != {
                    "severity",
                    "likelihood",
                }:
                    raise ValidationError(f"{field} must contain only severity and likelihood.")
                data[field] = Assessment.from_dict(data[field], field)
        if hazard_id is None:
            hazard = Hazard(
                id=repository.next_hazard_id(),
                created=timezone.localdate(),
                updated=timezone.localdate(),
                **data,
            )
            current: Hazard | None = None
        else:
            current = repository.hazard(hazard_id)
            hazard = replace(current, **data)

        if narrative is not None:
            hazard.body = proven_narrative(
                repository,
                hazard,
                narrative,
                stored=current.body if current else "",
                version=expected_head,
            )

        check_shown_as_typed(hazard)

        if current is not None and hazard != current:
            hazard.updated = timezone.localdate()
        repository.save_hazard(
            hazard,
            author_for(actor),
            message=f"feat({hazard.id}): {'record' if hazard_id is None else 'update'} hazard - {hazard.title}",
        )
        return repository.hazard(hazard.id), repository.head_sha


def _no_narrative_text(values: dict) -> None:
    """Refuse a narrative sent as text, which nothing could prove (ADR 0014).

    A narrative reaches Git only as its parts, through `proven_narrative()`.
    """
    if "body" in values:
        raise ValidationError(NARRATIVE_AS_PARTS)


def save_mitigation(
    safety_file: SafetyFile,
    actor: User,
    values: dict,
    *,
    expected_head: str,
    mitigation_id: str | None = None,
    narrative: Sequence[Part] | None = None,
) -> tuple[Mitigation, str]:
    """Save evidence and both sides of its hazard links as one opened-version edit.

    Linking or changing a mitigation never changes a hazard's risk assessment.
    Responsibility is recorded text, not an invitation or access grant.
    `narrative` is proven as `save_hazard()` proves a hazard's.

    Raises:
        SaveRefused: The narrative's save could not be proven, or the hazard
            log could not show its title as typed. Nothing was saved.
    """
    allowed = {"title", "status", "owner", "control_type", "hazards", "evidence"}
    _no_narrative_text(values)
    if set(values) - allowed:
        raise ValidationError("Identifiers, dates and risk assessments cannot be set by this save.")

    with edit_evidence(safety_file, actor, expected_head) as repository:
        values = dict(values)
        if "owner" in values:
            recorded = None if mitigation_id is None else repository.mitigation(mitigation_id).owner
            values["owner"] = check_responsible(safety_file, repository, values["owner"], recorded)

        if mitigation_id is None:
            mitigation = Mitigation(
                id=repository.next_mitigation_id(),
                created=timezone.localdate(),
                updated=timezone.localdate(),
                **values,
            )
            current: Mitigation | None = None
        else:
            current = repository.mitigation(mitigation_id)
            mitigation = replace(current, **values)

        if narrative is not None:
            mitigation.body = proven_narrative(
                repository,
                mitigation,
                narrative,
                stored=current.body if current else "",
                version=expected_head,
            )

        check_shown_as_typed(mitigation)

        if current is not None and mitigation != current:
            mitigation.updated = timezone.localdate()
        repository.save_mitigation(
            mitigation,
            author_for(actor),
            message=f"feat({mitigation.id}): {'record' if mitigation_id is None else 'update'} mitigation - {mitigation.title}",
        )
        return repository.mitigation(mitigation.id), repository.head_sha


#: Documents Turva writes itself, which no one edits as text.
GENERATED_DOCUMENTS = frozenset({"hazard-log"})


def save_document(
    safety_file: SafetyFile,
    actor: User,
    key: str,
    parts: Sequence[Part],
    *,
    expected_head: str,
) -> str | None:
    """Save a person's edit to one controlled safety document, part by part.

    The document is chosen by its fixed key, never by a path. Inside one
    opened-version edit, which takes the shared locks and checks again that
    the actor may edit, the server reads the document as stored at the
    version the person opened, builds the new text itself from that copy
    and the parts sent, and proves it with `checked_save()`. Only then is
    it committed, under the acting person. A kept part always comes from
    Git, never from the browser. See ADR 0014.

    Args:
        safety_file: The file the document belongs to.
        actor: The person saving.
        key: The document's key, such as "risk-management-plan".
        parts: The save, in document order.
        expected_head: The version the person opened.

    Returns:
        The new commit, or None when the save changed nothing.

    Raises:
        ValidationError: The key names no document, or one Turva generates.
        PermissionDenied: The actor may not edit this file.
        StaleVersionError: The file changed after the person opened it.
        SaveRefused: The save could not be proven to keep the document as
            written. Nothing was saved.
        DocumentReadBackError: Git holds different text from what was meant.
            A commit exists, and is left for an administrator.
    """
    document = BY_KEY.get(key)
    if document is None:
        raise ValidationError("There is no such document in a safety file.")
    if document.key in GENERATED_DOCUMENTS:
        raise ValidationError(
            "The hazard log is written by Turva from the hazards themselves, so it cannot be "
            "edited. Change a hazard instead."
        )

    path = f"docs/{document.path}"

    with edit_evidence(safety_file, actor, expected_head) as repository:
        try:
            stored = repository.committed_text(expected_head, path, max_bytes=MAX_SOURCE_BYTES)
        except UnreadableSourceError as error:
            raise SaveRefused(
                "Nothing was saved. Turva cannot read this document as it is stored, so it "
                "cannot be changed here."
            ) from error

        site = site_reading_at(repository, expected_head)
        if site is None:
            raise SaveRefused(
                f"Nothing was saved. {SITE_SETTINGS_UNKNOWN}, so this document cannot be "
                "changed here."
            )

        result = checked_save(stored.encode("utf-8"), parts, source_path=document.path, site=site)

        return repository.save_document(
            path,
            result.decode("utf-8"),
            author_for(actor),
            message=f"docs({document.key}): update {document.title}",
        )


def _template_for(standard: str) -> str:
    """Map a standard onto its template directory.

    Only DCB0160 has a template so far. DCB0129 falls back to it rather than
    failing, because the two share most of their structure and a deployment
    template is a closer starting point than nothing - but the difference is
    real, so this is tracked in the roadmap rather than left to look deliberate.
    """
    return {
        "DCB0160": "dcb0160-deployment",
        "DCB0129": "dcb0160-deployment",
    }[standard]

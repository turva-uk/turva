"""TH-006: removing someone from the organisation removes their delegations (ADR 0016).

Leaving ends a membership, so no delegation of theirs may stay active: a
rejoined member must be delegated again. The removal is written to each
safety file as a commit by the administrator, before the membership ends.
If any file cannot be written, the membership stays.
"""

from __future__ import annotations

import pytest
from django.core.exceptions import ValidationError

from app.api.member_lists import access_of
from app.api.tests.test_hazard_writes import VALUES as HAZARD
from app.api.tests.test_mitigation_writes import VALUES as MITIGATION
from app.api.tests.test_organisations import appoint, team_context, team_values
from app.api.tests.test_organisations import builds as builds
from app.api.tests.test_safety_files import a_safety_file
from app.safetyfiles.models import IndexedDelegation
from app.safetyfiles.services import save_hazard, save_mitigation
from app.safetyfiles.teams import LEFT_ORGANISATION, RESTORED, save_file_team
from app.safetyfiles.tests.test_mitigation_members import context, give
from safety_file import git
from safety_file.errors import GitError
from safety_file.repository import SafetyFileRepository

pytestmark = pytest.mark.django_db

__all__ = ["builds", "context", "team_context"]


def remove(context):
    """End the engineer's membership, as an administrator does on the organisation's page."""
    return appoint(
        context["organisation"],
        context["admin"],
        context["engineer_membership"],
        active=False,
        is_cso=False,
    )


def second_file(context):
    """Another of the organisation's safety files, with the engineer delegated its MIT-001."""
    owner = context["owner"]
    file = a_safety_file(owner, name="Fictional second system")
    # A file with no team may name only its owner (#330).
    named = {"owner": owner.email}
    save_hazard(file, owner, {**HAZARD, **named}, expected_head=file.repository().head_sha)
    save_mitigation(file, owner, {**MITIGATION, **named}, expected_head=file.repository().head_sha)
    save_file_team(
        file,
        owner,
        **team_values(context, expected_head=file.repository().head_sha),
    )
    file.refresh_from_db()
    give({**context, "file": file})

    return file


def test_leaving_removes_every_delegation_as_a_commit_by_the_administrator(context):
    give(context)
    give(context, mitigation_id="MIT-002")
    admin = context["admin"]

    remove(context)

    repository = context["file"].repository()
    commit = repository.history(limit=1)[0]
    assert commit.author_email == admin.email
    assert (
        commit.subject == "feat(delegation): remove a member's access on leaving the organisation"
    )
    recorded = repository.delegations().delegations
    assert [value.active for value in recorded] == [False, False]
    assert {value.removed.reason for value in recorded} == {LEFT_ORGANISATION}
    assert {value.removed.by.email for value in recorded} == {admin.email}
    assert {access_of(repository.team(), value) for value in recorded} == {"left"}
    assert not IndexedDelegation.objects.filter(active=True).exists()
    context["engineer_membership"].refresh_from_db()
    assert not context["engineer_membership"].active


def test_a_member_with_no_delegations_leaves_without_a_commit(context):
    before = context["file"].repository().head_sha

    remove(context)

    assert context["file"].repository().head_sha == before
    context["engineer_membership"].refresh_from_db()
    assert not context["engineer_membership"].active


def test_a_file_that_cannot_be_written_keeps_the_membership_and_changes_nothing(context):
    give(context)
    file = context["file"]
    repository = file.repository()
    before = repository.head_sha
    (repository.root / "stray-note.md").write_text("Fictional uncommitted note.\n")

    with pytest.raises(ValidationError) as refused:
        remove(context)

    # A refusal written for people is passed on as it is.
    assert file.name in str(refused.value)
    assert "uncommitted changes" in str(refused.value)
    assert repository.head_sha == before
    assert [value.active for value in repository.delegations().delegations] == [True]
    context["engineer_membership"].refresh_from_db()
    assert context["engineer_membership"].active


def test_a_write_failing_partway_gives_back_what_was_removed(context, monkeypatch, caplog):
    give(context)
    other = second_file(context)
    first, second = sorted([context["file"], other], key=lambda value: value.pk)
    save = SafetyFileRepository.save_delegations

    def failing(self, delegations, author, *, message, team=None):
        if self.root == second.repository().root and "leaving" in message:
            raise GitError(["commit"], 1, "fictional disk full")
        return save(self, delegations, author, message=message, team=team)

    monkeypatch.setattr(SafetyFileRepository, "save_delegations", failing)

    with pytest.raises(ValidationError) as refused:
        remove(context)

    message = str(refused.value)
    assert second.name in message
    # Git's own words, which can name server paths, go to the log, not the page.
    assert "fictional disk full" not in message
    assert "Turva could not write to it, and has logged why." in message
    assert "fictional disk full" in caplog.text
    assert f"{first.name} had already been removed, and has been given back" in message
    context["engineer_membership"].refresh_from_db()
    assert context["engineer_membership"].active

    written = first.repository()
    left, back = written.delegations().delegations
    assert left.removed.reason == LEFT_ORGANISATION
    assert back.active and back.ask == left.ask
    assert back.mitigation_id == left.mitigation_id
    assert back.delegated_by.email == context["admin"].email
    restore = written.history(limit=1)[0]
    assert restore.subject == "fix(delegation): give a member's access back"
    body = git.run(["log", "-1", "--format=%b"], cwd=written.root)
    assert RESTORED in body
    assert access_of(written.team(), back) == "active"
    indexed = IndexedDelegation.objects.filter(safety_file=first, active=True)
    assert [str(value) for value in indexed.values_list("delegation_id", flat=True)] == [back.id]
    assert [value.active for value in second.repository().delegations().delegations] == [True]


def test_rejoining_does_not_bring_a_delegation_back(context):
    give(context)
    remove(context)

    membership = context["engineer_membership"]
    membership.active = True
    membership.save()

    repository = context["file"].repository()
    assert [
        access_of(repository.team(), value) for value in repository.delegations().delegations
    ] == ["left"]

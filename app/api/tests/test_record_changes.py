"""#260: who changed each field and narrative part of a record since it was opened.

A hazard or mitigation form that meets a newer version reopens on it, and
each field and narrative part names the save that last changed it, as a
document's parts do (TH-003, TH-004). Every test runs the real API and a
real Git repository.
"""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from app.api.tests.parts import kept, written
from app.api.tests.test_narrative_saves import MITIGATION, opened, patch, url
from app.api.tests.test_narrative_saves import file as file
from app.api.tests.test_narrative_saves import owner as owner
from app.api.tests.test_safety_files import make_user
from app.api.views import saved_by
from app.safetyfiles import record_changes
from app.safetyfiles.document_changes import NOT_REPLAYED
from app.safetyfiles.models import Visibility
from safety_file.git import Commit

pytestmark = pytest.mark.django_db


def save(client, file, *, kind="hazard", identifier="HAZ-001", **values):
    """A save of some fields alone, leaving the narrative as stored."""
    return client.patch(
        url(file, kind, identifier),
        {"expected_head": file.repository().head_sha, **values},
        content_type="application/json",
    )


def since(client, file, opened_at: str, kind="hazard", identifier="HAZ-001"):
    return client.get(url(file, kind, identifier), {"since": opened_at})


def changed(client, file, opened_at: str, **where) -> dict:
    response = since(client, file, opened_at, **where)
    assert response.status_code == 200, response.content

    return response.json()["changed_since"]


def test_a_field_somebody_else_changed_is_named_with_their_save(client, owner, file):
    client.force_login(owner)
    opened_at = file.repository().head_sha
    assert save(client, file, cause="A fictional new cause.").status_code == 200
    assert save(client, file, harm="A fictional new harm.").status_code == 200

    answer = changed(client, file, opened_at)

    # The two saves after the opened version, oldest first, as Git records them.
    saves = list(reversed(file.repository().history(limit=2)))
    assert [commit["subject"] for commit in answer["commits"]] == [c.subject for c in saves]
    assert [commit["author_email"] for commit in answer["commits"]] == [owner.email, owner.email]
    assert answer["fields"] == {"cause": 0, "harm": 1}
    assert answer["blocks"] == [None, None, None]
    assert answer["unavailable"] is None


def test_a_save_the_person_asking_made_is_marked_as_theirs(client, owner, file):
    # As when they saved the same record in another tab: the page says
    # "you", not their own name.
    client.force_login(owner)
    opened_at = file.repository().head_sha
    assert save(client, file, cause="A fictional new cause.").status_code == 200

    assert [commit["by_you"] for commit in changed(client, file, opened_at)["commits"]] == [True]


def test_a_save_is_matched_to_the_person_asking_by_email_alone():
    commit = Commit(
        sha="0" * 40,
        subject="Fictional save",
        author_name="Dr Anita Patel",
        author_email="Anita.Patel@riverbank.example.nhs.uk",
        committed_at=datetime(2026, 12, 15, 5, 59, tzinfo=UTC),
    )
    same_person = make_user("anita.patel@riverbank.example.nhs.uk")
    namesake = make_user("a.patel@riverbank.example.nhs.uk")

    assert saved_by(commit, same_person) is True
    assert saved_by(commit, namesake) is False


def test_a_field_changed_back_is_not_named(client, owner, file):
    client.force_login(owner)
    opened_at = file.repository().head_sha
    original = file.repository().hazard("HAZ-001").cause
    assert save(client, file, cause="A fictional new cause.").status_code == 200
    assert save(client, file, cause=original).status_code == 200

    assert changed(client, file, opened_at)["fields"] == {}


def test_a_retitle_in_between_is_followed(client, owner, file):
    client.force_login(owner)
    opened_at = file.repository().head_sha
    before = file.repository().path_for(file.repository().hazard("HAZ-001"))
    assert save(client, file, title="A fictional new title").status_code == 200
    assert save(client, file, effect="A fictional new effect.").status_code == 200
    after = file.repository().path_for(file.repository().hazard("HAZ-001"))
    assert before != after

    answer = changed(client, file, opened_at)

    assert len(answer["commits"]) == 2
    assert answer["fields"] == {"title": 0, "effect": 1}
    assert answer["blocks"] == [None, None, None]


def test_a_narrative_part_somebody_else_changed_is_named(client, owner, file):
    client.force_login(owner)
    opened_at = file.repository().head_sha
    first, _, third = opened(client, file)["narrative"]["blocks"]
    saved = patch(client, file, [kept(first), written("A fictional correction."), kept(third)])
    assert saved.status_code == 200, saved.content

    answer = changed(client, file, opened_at)

    assert answer["fields"] == {}
    assert answer["blocks"] == [None, 0, None]
    assert answer["deleted"] == [{"id": 1, "commit": 0}]


def test_a_removed_narrative_part_is_named_with_the_save_that_removed_it(client, owner, file):
    client.force_login(owner)
    opened_at = file.repository().head_sha
    first, second, _ = opened(client, file)["narrative"]["blocks"]
    assert patch(client, file, [kept(first), kept(second)]).status_code == 200

    answer = changed(client, file, opened_at)

    assert answer["blocks"] == [None, None]
    assert answer["deleted"] == [{"id": 2, "commit": 0}]


def test_another_records_saves_are_not_counted(client, owner, file):
    client.force_login(owner)
    opened_at = file.repository().head_sha
    created = client.post(
        url(file, "mitigation"),
        {**MITIGATION, "expected_head": opened_at},
        content_type="application/json",
    )
    assert created.status_code == 201, created.content

    # The new mitigation links HAZ-001, so its save changed HAZ-001's file:
    # that save is named, but it changed no field the hazard form edits.
    answer = changed(client, file, opened_at)

    assert len(answer["commits"]) == 1
    assert answer["fields"] == {}
    assert answer["blocks"] == [None, None, None]


def test_a_mitigations_linked_hazards_are_a_field(client, owner, file):
    client.force_login(owner)
    created = client.post(
        url(file, "mitigation"),
        {**MITIGATION, "hazards": [], "expected_head": file.repository().head_sha},
        content_type="application/json",
    )
    assert created.status_code == 201, created.content
    opened_at = file.repository().head_sha
    linked = save(client, file, kind="mitigation", identifier="MIT-001", hazards=["HAZ-001"])
    assert linked.status_code == 200, linked.content

    answer = changed(client, file, opened_at, kind="mitigation", identifier="MIT-001")

    assert answer["fields"] == {"hazards": 0}


def test_too_many_saves_to_replay_says_so_and_names_nothing(client, owner, file, monkeypatch):
    monkeypatch.setattr(record_changes, "MAX_REPLAYED", 1)
    client.force_login(owner)
    opened_at = file.repository().head_sha
    assert save(client, file, cause="A fictional new cause.").status_code == 200
    assert save(client, file, harm="A fictional new harm.").status_code == 200

    answer = changed(client, file, opened_at)

    assert len(answer["commits"]) == 2
    assert answer["fields"] is None
    assert answer["blocks"] is None
    assert answer["unavailable"] == NOT_REPLAYED


def test_a_reader_is_told_nothing_about_changes(client, owner, file):
    opened_at = file.repository().head_sha
    client.force_login(owner)
    assert save(client, file, cause="A fictional new cause.").status_code == 200
    file.visibility = Visibility.PUBLIC
    file.save()
    client.force_login(make_user("reader@riverbank.example.nhs.uk"))

    response = since(client, file, opened_at)

    assert response.status_code == 200
    assert response.json()["changed_since"] is None


def test_no_version_given_says_nothing_about_changes(client, owner, file):
    client.force_login(owner)

    assert opened(client, file)["changed_since"] is None


@pytest.mark.parametrize("kind,identifier", [("hazard", "HAZ-001"), ("mitigation", "MIT-001")])
def test_a_version_that_is_not_an_earlier_one_is_refused(client, owner, file, kind, identifier):
    client.force_login(owner)
    if kind == "mitigation":
        created = client.post(
            url(file, "mitigation"),
            {**MITIGATION, "expected_head": file.repository().head_sha},
            content_type="application/json",
        )
        assert created.status_code == 201, created.content

    unknown = since(client, file, "a" * 40, kind, identifier)
    blank = since(client, file, "", kind, identifier)

    assert unknown.status_code == 400
    assert unknown.json()["since"] == [
        "That version is not an earlier version of this safety file, "
        "so Turva cannot say what changed after it."
    ]
    assert blank.status_code == 400
    assert blank.json()["since"] == ["This field may not be blank."]

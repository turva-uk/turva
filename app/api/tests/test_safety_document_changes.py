"""R10: who changed each part of a document since an editor opened it (TH-003, TH-004).

After a save meets a newer version, the editor shows each colleague's
change with their name. These tests run the real path: the API, the
repository's snapshot and a real Git history, and check that each part is
put to the person who last changed it, and that Turva says so plainly
when it cannot tell.
"""

from __future__ import annotations

import pytest
from django.urls import reverse

from app.api.tests.test_safety_files import a_safety_file, make_user
from app.safetyfiles import document_changes
from app.safetyfiles.document_changes import NOT_REPLAYED, NOT_SPLIT
from app.safetyfiles.models import Visibility
from safety_file import Author, git

pytestmark = pytest.mark.django_db

PATEL = Author(name="Dr Anita Patel", email="a.patel@riverbank.example.nhs.uk")
OKAFOR = Author(name="Joseph Okafor", email="j.okafor@riverbank.example.nhs.uk")

OPENED = "# Fictional overview\n\nFirst part.\n\nSecond part.\n\nThird part.\n"


@pytest.fixture
def owner():
    return make_user("cso@riverbank.example.nhs.uk", first="Fictional", last="Officer")


@pytest.fixture
def file(owner):
    return a_safety_file(owner)


@pytest.fixture
def opened(file) -> str:
    """The version the editor opened: a short overview of four parts."""
    return commit_as(file, OPENED, PATEL)


def commit_as(file, content: str | bytes, author: Author, path: str = "docs/index.md") -> str:
    """A save by `author`, outside the editor, as a colleague's would land."""
    target = file.repository_path / path
    if isinstance(content, bytes):
        target.write_bytes(content)
    else:
        target.write_text(content, encoding="utf-8")
    git.run(["add", "--all"], cwd=file.repository_path)
    git.run(
        ["commit", "--quiet", "-m", f"docs: fictional change by {author.name}"],
        cwd=file.repository_path,
        author=author,
    )

    return file.repository().head_sha


def changes(client, file, since: str) -> dict:
    response = client.get(
        reverse("v1:safety-document", kwargs={"slug": file.slug, "key": "overview"}),
        {"since": since},
    )
    assert response.status_code == 200, response.content

    return response.json()


def authors(body: dict) -> list[str | None]:
    """Each part's last author by name, or None where it is as opened."""
    named = body["changed_since"]["commits"]

    return [
        None if index is None else named[index]["author_name"]
        for index in body["changed_since"]["blocks"]
    ]


def test_without_since_nothing_is_said_about_changes(client, owner, file, opened):
    client.force_login(owner)
    response = client.get(
        reverse("v1:safety-document", kwargs={"slug": file.slug, "key": "overview"})
    )

    assert response.json()["changed_since"] is None


def test_one_save_in_between_names_its_author_on_the_part_it_changed(client, owner, file, opened):
    commit_as(file, OPENED.replace("Second part.", "Second part, corrected."), OKAFOR)
    client.force_login(owner)

    body = changes(client, file, opened)

    assert [commit["author_name"] for commit in body["changed_since"]["commits"]] == [OKAFOR.name]
    assert authors(body) == [None, None, OKAFOR.name, None]
    assert body["changed_since"]["unavailable"] is None
    assert [commit["by_you"] for commit in body["changed_since"]["commits"]] == [False]


def test_a_save_the_person_asking_made_is_marked_as_theirs(client, owner, file, opened):
    # As when they saved the same document in another tab: the page says
    # "you", not their own name.
    commit_as(
        file,
        OPENED.replace("Second part.", "Second part, corrected."),
        Author(name=owner.get_full_name(), email=owner.email),
    )
    client.force_login(owner)

    body = changes(client, file, opened)

    assert [commit["by_you"] for commit in body["changed_since"]["commits"]] == [True]


def test_the_later_of_two_saves_is_named_on_a_part_both_changed(client, owner, file, opened):
    first = OPENED.replace("First part.", "First part, by Patel.").replace(
        "Third part.", "Third part, by Patel."
    )
    commit_as(file, first, PATEL)
    commit_as(file, first.replace("Third part, by Patel.", "Third part, by Okafor."), OKAFOR)
    client.force_login(owner)

    body = changes(client, file, opened)

    assert authors(body) == [None, PATEL.name, None, OKAFOR.name]
    assert len(body["changed_since"]["commits"]) == 2


def test_a_part_added_at_the_top_is_the_only_one_named(client, owner, file, opened):
    commit_as(file, "A new opening line.\n\n" + OPENED, OKAFOR)
    client.force_login(owner)

    assert authors(changes(client, file, opened)) == [OKAFOR.name, None, None, None, None]


def test_a_deleted_part_names_who_removed_it(client, owner, file, opened):
    commit_as(file, OPENED.replace("Second part.\n\n", ""), OKAFOR)
    client.force_login(owner)

    body = changes(client, file, opened)

    assert authors(body) == [None, None, None]
    assert body["changed_since"]["deleted"] == [{"id": 2, "commit": 0}]


def test_a_changed_part_is_also_listed_as_removed_from_the_opened_version(
    client, owner, file, opened
):
    # At the level of whole blocks a change is a removal and an addition:
    # the opened part is gone, and the new one carries its author.
    commit_as(file, OPENED.replace("Second part.", "Second part, corrected."), OKAFOR)
    client.force_login(owner)

    body = changes(client, file, opened)

    assert body["changed_since"]["deleted"] == [{"id": 2, "commit": 0}]
    assert authors(body) == [None, None, OKAFOR.name, None]


def test_a_save_to_another_file_is_left_out(client, owner, file, opened):
    commit_as(
        file, "# Another fictional page\n", OKAFOR, path="docs/clinical-risk-management-plan.md"
    )
    client.force_login(owner)

    body = changes(client, file, opened)

    assert body["changed_since"]["commits"] == []
    assert authors(body) == [None, None, None, None]


def test_since_the_latest_version_nothing_changed(client, owner, file, opened):
    client.force_login(owner)

    body = changes(client, file, opened)

    assert body["changed_since"] == {
        "commits": [],
        "blocks": [None, None, None, None],
        "deleted": [],
        "unavailable": None,
    }


def test_a_version_in_between_that_cannot_be_divided_names_no_part(client, owner, file, opened):
    commit_as(file, b"# Fictional overview\n\nNot \xff text.\n", OKAFOR)
    commit_as(file, OPENED.replace("Third part.", "Third part, mended."), PATEL)
    client.force_login(owner)

    body = changes(client, file, opened)

    assert body["changed_since"]["blocks"] is None
    assert body["changed_since"]["deleted"] is None
    assert body["changed_since"]["unavailable"] == NOT_SPLIT
    assert [commit["author_name"] for commit in body["changed_since"]["commits"]] == [
        OKAFOR.name,
        PATEL.name,
    ]


def test_too_many_saves_name_everyone_but_no_part(
    client, owner, file, opened, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setattr(document_changes, "MAX_REPLAYED", 1)
    commit_as(file, OPENED.replace("First part.", "One."), OKAFOR)
    commit_as(file, OPENED.replace("First part.", "Two."), PATEL)
    client.force_login(owner)

    body = changes(client, file, opened)

    assert body["changed_since"]["blocks"] is None
    assert body["changed_since"]["unavailable"] == NOT_REPLAYED
    assert len(body["changed_since"]["commits"]) == 2


@pytest.mark.parametrize("since", ["abc123", "A" * 40, "-" + "a" * 39, ""])
def test_a_reference_that_is_not_a_full_commit_is_refused(client, owner, file, opened, since):
    client.force_login(owner)
    response = client.get(
        reverse("v1:safety-document", kwargs={"slug": file.slug, "key": "overview"}),
        {"since": since},
    )

    assert response.status_code == 400
    assert "since" in response.json()


def test_a_version_this_file_does_not_hold_is_refused(client, owner, file, opened):
    client.force_login(owner)
    response = client.get(
        reverse("v1:safety-document", kwargs={"slug": file.slug, "key": "overview"}),
        {"since": "f" * 40},
    )

    assert response.status_code == 400
    assert "not an earlier version" in response.json()["since"][0]


def test_a_version_outside_this_files_history_is_refused(client, owner, file, opened):
    # A commit with the same content but no parent: Git knows it, and it
    # is not an earlier version of this file.
    stray = git.run(
        ["commit-tree", "HEAD^{tree}", "-m", "fictional stray"],
        cwd=file.repository_path,
        author=PATEL,
    ).strip()
    client.force_login(owner)
    response = client.get(
        reverse("v1:safety-document", kwargs={"slug": file.slug, "key": "overview"}),
        {"since": stray},
    )

    assert response.status_code == 400


def test_a_reader_who_may_not_edit_is_told_nothing_about_changes(client, owner, file, opened):
    # The reader already sees the document; who changed which part is for
    # an editor settling a conflict, against blocks only an editor is given.
    commit_as(file, OPENED.replace("Second part.", "Second part, corrected."), OKAFOR)
    file.visibility = Visibility.PUBLIC
    file.save(update_fields=["visibility"])
    reader = make_user("reader@example.org", first="Fictional", last="Reader")
    client.force_login(reader)

    body = changes(client, file, opened)

    assert body["can_edit"] is False
    assert body["changed_since"] is None


def test_someone_who_may_not_read_the_file_learns_nothing(client, owner, file, opened):
    outsider = make_user("j.okafor@riverbank.example.nhs.uk", first="Joseph", last="Okafor")
    client.force_login(outsider)
    response = client.get(
        reverse("v1:safety-document", kwargs={"slug": file.slug, "key": "overview"}),
        {"since": opened},
    )

    assert response.status_code == 404

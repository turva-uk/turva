"""Moving an older safety file onto the site settings a new one is made with.

An older file's site draws `!!! note` as a box, where Turva shows it as raw
text. `update_site_settings` lists what the new settings change, and with
`--commit` commits them, with the hazard log rewritten to match, in one
commit attributed to a person who may edit the file (TH-001, TH-004,
TH-007). Every test runs a real Git repository.
"""

from __future__ import annotations

from io import StringIO

import pytest
from django.core.exceptions import PermissionDenied
from django.core.management import CommandError, call_command

from app.api.tests.test_narrative_readings import draw_callouts
from app.api.tests.test_narrative_saves import file as file
from app.api.tests.test_narrative_saves import owner as owner
from app.api.tests.test_safety_documents import commit_change
from app.api.tests.test_safety_files import make_user
from app.safetyfiles.documents import (
    DEFAULT_SITE,
    MARKED_SITE,
    MAX_SOURCE_BYTES,
    PLAIN_MARKED_SITE,
    site_reading_at,
    site_reading_of,
)
from app.safetyfiles.site_settings import (
    TEMPLATE_SETTINGS,
    SettingsNotChanged,
    new_settings,
    planned_update,
    update_site_settings,
)
from safety_file import git
from safety_file.errors import StaleVersionError
from safety_file.render import draws_callouts, render_hazard_log

pytestmark = pytest.mark.django_db

TEMPLATE = TEMPLATE_SETTINGS.read_text(encoding="utf-8")

#: The settings a file made before 18 December 2026 was given.
OLDER = """site_name: "Fictional - Clinical Safety"

theme:
  variant: classic

# Only these, so the site shows every document exactly as it was written.
markdown_extensions:
  - admonition
  - pymdownx.details
  - pymdownx.superfences
  - tables

nav:
  - Overview: index.md
"""

CALLOUT = '!!! note "Check the dose"\n    Before every fictional clinic.\n'


def run(*args: str) -> str:
    out = StringIO()
    call_command("update_site_settings", *args, stdout=out)

    return out.getvalue()


def an_older_file(file) -> None:
    """Give the file older settings, its hazard log as they wrote it and a callout."""
    draw_callouts(file)
    repository = file.repository()
    commit_change(
        file,
        "docs/hazards/index.md",
        render_hazard_log(
            hazards=repository.hazards(),
            mitigations=repository.mitigations(),
            name=repository.manifest.name,
            callouts=True,
        ),
    )
    overview = (file.repository_path / "docs" / "index.md").read_text(encoding="utf-8")
    commit_change(file, "docs/index.md", f"{overview}\n{CALLOUT}")


# ------------------------------------------------------------------ settings


def test_older_settings_keep_everything_but_their_extensions():
    text = new_settings(OLDER, TEMPLATE)

    assert site_reading_of(text) == PLAIN_MARKED_SITE
    assert text.startswith(
        'site_name: "Fictional - Clinical Safety"\n\ntheme:\n  variant: classic\n'
    )
    assert text.endswith("nav:\n  - Overview: index.md\n")
    assert "admonition" not in text
    assert "exactly as it was written.\n" not in text


def test_settings_with_no_extensions_gain_the_new_ones():
    older = 'site_name: "Fictional"\n'

    assert site_reading_of(older) == DEFAULT_SITE
    assert site_reading_of(new_settings(older, TEMPLATE)) == PLAIN_MARKED_SITE
    assert new_settings(older, TEMPLATE).startswith(older)


def test_new_settings_never_draw_callouts():
    assert not draws_callouts(new_settings(OLDER, TEMPLATE))


def test_an_extension_list_on_one_line_is_replaced():
    older = 'site_name: "Fictional"\nmarkdown_extensions: [admonition, tables]\nnav: []\n'

    text = new_settings(older, TEMPLATE)

    assert site_reading_of(text) == PLAIN_MARKED_SITE
    assert text.endswith("nav: []\n")


def test_extensions_turva_cannot_find_are_refused():
    # Written with quotes, the key is one Turva's line search misses, so
    # adding the new list would leave the old one in the file as well.
    older = 'site_name: "Fictional"\n"markdown_extensions":\n  - admonition\n'

    with pytest.raises(SettingsNotChanged):
        new_settings(older, TEMPLATE)


def test_unreadable_settings_are_refused():
    with pytest.raises(SettingsNotChanged):
        new_settings("site_name: [unclosed\n", TEMPLATE)


# ------------------------------------------------------------------ planning


def test_a_new_file_needs_nothing(file):
    repository = file.repository()

    assert planned_update(repository, repository.head_sha) is None


def test_the_plan_lists_each_part_that_changes(file):
    an_older_file(file)
    repository = file.repository()

    update = planned_update(repository, repository.head_sha)

    assert update is not None
    assert [
        (change.path, change.before, change.after, change.first_line) for change in update.changes
    ] == [("docs/index.md", "raw text", "drawn", '!!! note "Check the dose"')]
    assert update.whole_pages == ()
    assert update.log_changes


def test_the_plan_lists_struck_words_that_become_drawn(file):
    # Zensical's defaults draw ~~words~~ struck through, where Turva's reader
    # of such a site does not, so Turva shows the part as raw text until the
    # new settings let both draw it.
    commit_change(file, "mkdocs.yml", 'site_name: "Fictional"\n')
    overview = (file.repository_path / "docs" / "index.md").read_text(encoding="utf-8")
    commit_change(file, "docs/index.md", f"{overview}\nA ~~struck~~ word.\n")
    repository = file.repository()

    update = planned_update(repository, repository.head_sha)

    assert update is not None
    assert [(change.before, change.after, change.first_line) for change in update.changes] == [
        ("raw text", "drawn", "A ~~struck~~ word.")
    ]


def test_the_plan_writes_nothing(file):
    an_older_file(file)
    repository = file.repository()
    head = repository.head_sha

    planned_update(repository, head)

    assert repository.head_sha == head
    assert repository.is_clean


# ------------------------------------------------------------------ updating


def test_the_update_is_one_commit_by_the_person_named(file, owner):
    an_older_file(file)
    head = file.repository().head_sha

    commit = update_site_settings(file, owner, expected_head=head)

    repository = file.repository()
    assert commit == repository.head_sha
    assert git.run(["rev-parse", f"{commit}^"], cwd=file.repository_path).strip() == head
    assert git.run(["log", "-1", "--format=%an <%ae>"], cwd=file.repository_path).strip() == (
        f"{owner.get_full_name()} <{owner.email}>"
    )
    changed = git.run(["diff", "--name-only", head, commit], cwd=file.repository_path).split()
    assert set(changed) <= {"mkdocs.yml", "docs/hazards/index.md"}
    assert "mkdocs.yml" in changed
    assert site_reading_at(repository, commit) == PLAIN_MARKED_SITE
    assert repository.is_clean


def test_the_hazard_log_is_rewritten_in_the_same_commit(file, owner):
    an_older_file(file)
    repository = file.repository()
    before = repository.committed_text(
        repository.head_sha, "docs/hazards/index.md", max_bytes=MAX_SOURCE_BYTES
    )

    commit = update_site_settings(file, owner, expected_head=repository.head_sha)

    repository = file.repository()
    after = repository.committed_text(commit, "docs/hazards/index.md", max_bytes=MAX_SOURCE_BYTES)
    assert "!!! " in before
    assert "!!! " not in after
    assert after == render_hazard_log(
        hazards=repository.hazards(),
        mitigations=repository.mitigations(),
        name=repository.manifest.name,
        callouts=False,
    )


def test_a_new_file_is_left_alone(file, owner):
    head = file.repository().head_sha

    assert update_site_settings(file, owner, expected_head=head) is None
    assert file.repository().head_sha == head


def test_a_person_who_may_not_edit_cannot_update(file):
    an_older_file(file)
    outsider = make_user("outsider@fictional.example", first="Olly", last="Outsider")
    head = file.repository().head_sha

    with pytest.raises(PermissionDenied):
        update_site_settings(file, outsider, expected_head=head)
    assert file.repository().head_sha == head


def test_an_update_planned_from_an_older_version_is_refused(file, owner):
    an_older_file(file)
    head = file.repository().head_sha
    commit_change(file, "docs/index.md", "# Changed since\n")

    with pytest.raises(StaleVersionError):
        update_site_settings(file, owner, expected_head=head)


# ------------------------------------------------------------------ command


def test_the_command_lists_and_writes_nothing_without_commit(file, owner):
    an_older_file(file)
    head = file.repository().head_sha

    out = run(file.slug, "--author", owner.email)

    assert "-  - admonition" in out
    assert "docs/index.md, part" in out
    assert "raw text becomes drawn" in out
    assert "Nothing was written. Run again with --commit" in out
    assert file.repository().head_sha == head


def test_the_command_commits_with_commit(file, owner):
    an_older_file(file)

    out = run(file.slug, "--author", owner.email, "--commit")

    repository = file.repository()
    assert f"Committed {repository.head_sha}" in out
    assert site_reading_at(repository, repository.head_sha) == PLAIN_MARKED_SITE
    assert run(file.slug, "--author", owner.email).startswith(
        f"{file.slug} is already on the new settings."
    )


def test_the_command_refuses_an_unknown_person(file):
    an_older_file(file)

    with pytest.raises(CommandError, match="no user"):
        run(file.slug, "--author", "nobody@fictional.example", "--commit")


def test_the_command_refuses_a_person_who_may_not_edit(file):
    an_older_file(file)
    make_user("outsider@fictional.example", first="Olly", last="Outsider")
    head = file.repository().head_sha

    with pytest.raises(CommandError, match="Nothing was written"):
        run(file.slug, "--author", "outsider@fictional.example", "--commit")
    assert file.repository().head_sha == head


def test_the_command_refuses_unreadable_settings(file, owner):
    commit_change(file, "mkdocs.yml", "site_name: [unclosed\n")

    with pytest.raises(CommandError, match="cannot read"):
        run(file.slug, "--author", owner.email)


def test_older_marked_settings_read_as_before(file):
    draw_callouts(file)
    repository = file.repository()

    assert site_reading_at(repository, repository.head_sha) == MARKED_SITE

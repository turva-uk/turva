"""Tests for `reindex_safety_files`.

`architecture-principles.md` says the database "must be rebuildable from the
repositories". Until there was a command that did it, and a test that ran it,
that was an assertion rather than a property. These tests are the evidence.
"""

from __future__ import annotations

import shutil
from io import StringIO
from pathlib import Path

import pytest
from django.conf import settings
from django.core.management import CommandError, call_command

from app.accounts.models import User
from app.organisations.testing import (
    ORGANISATION,
    appointed_organisation,
    create_in,
    owner_controlled_file,
)
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.services import (
    SafetyFileDetails,
    author_for,
    template_values,
)
from safety_file import SafetyFileRepository, git

pytestmark = pytest.mark.django_db

DETAILS = SafetyFileDetails(
    name="BP@Home remote blood pressure monitoring",
    standard="DCB0160",
    intended_use="Remote blood pressure monitoring for hypertension review.",
)


@pytest.fixture
def cso(db) -> User:
    user = User.objects.create_user(
        email="a.patel@riverbank.example.nhs.uk",
        password="correct-horse-battery-7",  # nosec B106 - fictional account fixture.
        first_name="Anita",
        last_name="Patel",
    )
    user.is_verified = True
    user.save(update_fields=["is_verified"])
    return user


def reindex(**kwargs) -> str:
    out = StringIO()
    call_command("reindex_safety_files", stdout=out, **kwargs)
    return out.getvalue()


class TestRebuildingTheIndex:
    def test_the_whole_index_can_be_rebuilt_from_disk_alone(self, cso):
        """The architectural claim, tested: delete every row and recover it.

        This is what would happen after losing the database and restoring only
        the repositories, which is the backup strategy the architecture implies.
        """
        original = create_in(DETAILS, cso, appointed_organisation(cso))
        original_id, original_name = original.id, original.name

        SafetyFile.objects.all().delete()
        assert SafetyFile.objects.count() == 0

        reindex(owner=cso.email)

        recovered = SafetyFile.objects.get()
        assert recovered.id == original_id, "identity must survive, not be reinvented"
        assert recovered.name == original_name
        assert recovered.standard == "DCB0160"
        assert recovered.organisation == "Riverbank Health Federation"
        assert recovered.exists_on_disk

    def test_recovers_a_repository_orphaned_by_a_failed_index_write(self, cso, monkeypatch):
        """The exact state `create_safety_file` leaves when the database fails."""
        from app.safetyfiles import models

        monkeypatch.setattr(
            models.SafetyFile, "save", lambda *a, **k: (_ for _ in ()).throw(RuntimeError())
        )
        with pytest.raises(RuntimeError):
            create_in(DETAILS, cso, appointed_organisation(cso))
        monkeypatch.undo()

        assert SafetyFile.objects.count() == 0
        output = reindex(owner=cso.email)

        assert "Adopted" in output
        assert SafetyFile.objects.get().name == DETAILS.name

    def test_a_rebuilt_row_is_usable_immediately(self, client, cso):
        """Not just present in the table - the page has to render from it."""
        safety_file = create_in(DETAILS, cso, appointed_organisation(cso))
        url = safety_file.get_absolute_url()
        SafetyFile.objects.all().delete()
        reindex(owner=cso.email)

        client.force_login(cso)
        assert client.get(url).status_code == 200


class TestSafety:
    def test_dry_run_writes_nothing(self, cso):
        create_in(DETAILS, cso, appointed_organisation(cso))
        SafetyFile.objects.all().delete()

        output = reindex(owner=cso.email, dry_run=True)

        assert "Would adopt" in output
        assert "nothing was written" in output
        assert SafetyFile.objects.count() == 0

    def test_without_an_owner_it_refuses_to_guess(self, cso):
        """Ownership is deployment state and is not in the repository.

        Inventing it would silently hand someone else's safety file to whoever
        happened to run the command.
        """
        create_in(DETAILS, cso, appointed_organisation(cso))
        SafetyFile.objects.all().delete()

        output = reindex()

        assert "Skipped" in output
        assert SafetyFile.objects.count() == 0

    def test_an_unknown_owner_is_an_error_not_a_silent_skip(self, cso):
        with pytest.raises(CommandError, match="No user with email"):
            reindex(owner="nobody@riverbank.example.nhs.uk")

    def test_a_row_whose_repository_is_missing_is_reported_not_deleted(self, cso):
        """Deleting the row would destroy the evidence that the file existed."""
        import shutil

        safety_file = create_in(DETAILS, cso, appointed_organisation(cso))
        shutil.rmtree(safety_file.repository_path)

        output = reindex(owner=cso.email)

        assert "Indexed but not on disk" in output
        assert "restore it rather than deleting the row" in output.replace("\n", " ")
        assert SafetyFile.objects.filter(pk=safety_file.pk).exists()

    def test_a_directory_that_is_not_a_safety_file_is_skipped(self, cso, settings):
        """Someone will put something else in that directory eventually."""
        (settings.SAFETY_FILE_ROOT / "not-a-safety-file").mkdir()
        output = reindex(owner=cso.email)
        assert "Skipped not-a-safety-file" in output

    def test_a_repository_rebuilt_in_place_is_reported_not_crashed_on(self, cso):
        """A new repository at an old directory has a new project id.

        The slug is unique, so the old row blocks adoption of the new project.
        This used to surface as an IntegrityError traceback out of a recovery
        command, which is the worst place for one: the tool you reach for when
        the index is already damaged should explain the problem, not add to it.

        Reported rather than resolved. Deciding an existing row is obsolete and
        deleting it is a destructive act, and not recovery.
        """
        safety_file = create_in(DETAILS, cso, appointed_organisation(cso))
        slug, original_id = safety_file.slug, safety_file.id

        # Rebuild in place: same directory, new identity.
        shutil.rmtree(safety_file.repository_path)
        SafetyFileRepository.create(
            safety_file.repository_path,
            name=DETAILS.name,
            standard=DETAILS.standard,
            template_dir=Path(settings.BASE_DIR) / "safety-file-templates" / "dcb0160-deployment",
            values=template_values(DETAILS, cso, ORGANISATION),
            author=author_for(cso),
        )

        output = reindex(owner=cso.email)

        assert f"Skipped {slug}" in output
        assert "rebuilt in place" in output
        assert SafetyFile.objects.filter(id=original_id).exists(), (
            "the existing row must survive: removing it is the operator's decision"
        )

    def test_an_organisation_with_quotes_and_a_backslash_is_recovered(self, cso):
        """Rebuilding the index reads it back from the quoted `mkdocs.yml` line."""
        create_in(DETAILS, cso, appointed_organisation(cso, 'R&D "North" \\ Unit_1'))
        SafetyFile.objects.all().delete()

        reindex(owner=cso.email)

        assert SafetyFile.objects.get().organisation == 'R&D "North" \\ Unit_1'

    def test_a_file_whose_settings_do_not_load_is_named(self, cso):
        """Once indexed with a blank organisation and no word said."""
        # Without a team, the organisation is read from the settings.
        safety_file = owner_controlled_file(DETAILS, cso)
        settings_file = safety_file.repository_path / "mkdocs.yml"
        settings_file.write_text('site_name: "BP "Home" app"\n', encoding="utf-8")
        git.commit_all(
            safety_file.repository_path, "test: settings that do not load", author=author_for(cso)
        )
        SafetyFile.objects.all().delete()

        output = reindex(owner=cso.email)

        assert f"Organisation not read for {safety_file.slug}" in output
        recovered = SafetyFile.objects.get()
        assert recovered.organisation == ""
        assert recovered.exists_on_disk

    def test_an_empty_copyright_line_is_an_empty_organisation(self, cso):
        """`copyright:` with nothing after it is YAML's null, never the word None."""
        # Without a team, the organisation is read from the settings.
        safety_file = owner_controlled_file(DETAILS, cso)
        settings_file = safety_file.repository_path / "mkdocs.yml"
        settings_file.write_text(
            settings_file.read_text(encoding="utf-8").replace(
                'copyright: "Riverbank Health Federation"', "copyright:"
            ),
            encoding="utf-8",
        )
        git.commit_all(
            safety_file.repository_path, "test: an empty copyright line", author=author_for(cso)
        )
        SafetyFile.objects.all().delete()

        output = reindex(owner=cso.email)

        assert "Organisation not read" not in output
        assert SafetyFile.objects.get().organisation == ""

    def test_a_renamed_system_updates_the_index(self, cso):
        """The manifest is authoritative; the row follows it."""
        safety_file = create_in(DETAILS, cso, appointed_organisation(cso))
        SafetyFile.objects.filter(pk=safety_file.pk).update(name="Stale name")

        output = reindex(owner=cso.email)

        assert "Updated" in output
        safety_file.refresh_from_db()
        assert safety_file.name == DETAILS.name

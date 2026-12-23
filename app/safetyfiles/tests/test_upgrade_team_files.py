"""The upgrade of older team records, and where it may run.

A team record written before ADR 0015 has no `members` list and cannot be
read. `upgrade_team_files` adds the list on a development stack or on
test.turva.org, and refuses everywhere else, production included.
"""

from __future__ import annotations

from io import StringIO
from pathlib import Path

import pytest
import yaml
from django.core.management import CommandError, call_command

from app.accounts.models import User
from app.organisations.testing import appointed_organisation, create_in
from app.safetyfiles.access import visible_to
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.services import SafetyFileDetails, author_for
from safety_file import SafetyFileRepository, git
from safety_file.repository import lacks_members_list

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


@pytest.fixture
def development(settings) -> None:
    settings.DEBUG = True
    settings.SITE_BASE_URL = "http://turva.localhost:5223"


def older(safety_file: SafetyFile, user: User) -> Path:
    """Make the file's committed team record one written before `members`."""
    root = Path(safety_file.repository_path)
    path = root / ".turva" / "team.yaml"
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    del data["members"]
    path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
    git.commit_all(root, "feat(team): record named CSOs", author=author_for(user))

    return root


def head_of(root: Path) -> str:
    return git.run(["rev-parse", "HEAD"], cwd=root).strip()


def upgrade(**options: object) -> str:
    out = StringIO()
    call_command("upgrade_team_files", stdout=out, **options)
    return out.getvalue()


class TestWhereItRuns:
    @pytest.mark.parametrize(
        ("debug", "site"),
        [
            pytest.param(False, "https://turva.example.nhs.uk", id="production"),
            pytest.param(True, "https://turva.example.nhs.uk", id="debug on a real address"),
            pytest.param(False, "http://turva.localhost:5223", id="localhost without debug"),
            pytest.param(False, "https://test.turva.org.example.com", id="a look-alike address"),
            pytest.param(False, "not an address", id="an address that cannot be read"),
        ],
    )
    def test_it_refuses_anywhere_but_development_and_the_test_site(
        self, settings, cso: User, debug: bool, site: str
    ) -> None:
        settings.DEBUG = debug
        settings.SITE_BASE_URL = site
        root = older(create_in(DETAILS, cso, appointed_organisation(cso)), cso)
        head = head_of(root)

        with pytest.raises(CommandError, match="development stack or on test.turva.org"):
            upgrade(author=cso.email, apply=True)

        assert head_of(root) == head
        assert lacks_members_list(root)

    def test_it_runs_on_the_test_site(self, settings, cso: User) -> None:
        settings.DEBUG = False
        settings.SITE_BASE_URL = "https://test.turva.org"
        root = older(create_in(DETAILS, cso, appointed_organisation(cso)), cso)

        out = upgrade(author=cso.email, apply=True)

        assert "1 of 1 older team record(s) upgraded (test)." in out
        assert not lacks_members_list(root)


@pytest.mark.usefixtures("development")
class TestTheUpgrade:
    def test_without_apply_it_lists_them_and_changes_nothing(self, cso: User) -> None:
        safety_file = create_in(DETAILS, cso, appointed_organisation(cso))
        root = older(safety_file, cso)
        head = head_of(root)

        out = upgrade(author=cso.email)

        assert f"Would upgrade {root.name}" in out
        assert "Nothing was changed: add --apply" in out
        assert head_of(root) == head

    def test_it_upgrades_attributed_to_the_author_and_the_file_opens_again(self, cso: User) -> None:
        safety_file = create_in(DETAILS, cso, appointed_organisation(cso))
        root = older(safety_file, cso)
        assert not visible_to(cso).filter(pk=safety_file.pk).exists()

        out = upgrade(author=cso.email, apply=True)

        assert f"Upgraded {root.name}:" in out
        assert SafetyFileRepository(root).team() is not None
        last = git.run(["log", "-1", "--format=%an <%ae>"], cwd=root).strip()
        assert last == "Anita Patel <a.patel@riverbank.example.nhs.uk>"
        assert visible_to(cso).filter(pk=safety_file.pk).exists()

    def test_a_file_with_uncommitted_changes_is_skipped_and_left_alone(self, cso: User) -> None:
        root = older(create_in(DETAILS, cso, appointed_organisation(cso)), cso)
        path = root / ".turva" / "team.yaml"
        path.write_text(path.read_text() + "# an unattributed edit\n", encoding="utf-8")
        head = head_of(root)

        out = upgrade(author=cso.email, apply=True)

        assert f"Skipped {root.name}: This safety file has uncommitted changes" in out
        assert head_of(root) == head
        assert path.read_text().endswith("# an unattributed edit\n")

    def test_a_current_file_is_not_touched(self, cso: User) -> None:
        root = Path(create_in(DETAILS, cso, appointed_organisation(cso)).repository_path)
        head = head_of(root)

        out = upgrade(author=cso.email, apply=True)

        assert "No older team records found (development)." in out
        assert head_of(root) == head

    def test_an_unknown_or_inactive_author_is_refused(self, cso: User) -> None:
        root = older(create_in(DETAILS, cso, appointed_organisation(cso)), cso)
        cso.is_active = False
        cso.save(update_fields=["is_active"])

        for email in ("nobody@riverbank.example.nhs.uk", cso.email):
            with pytest.raises(CommandError, match="No active account"):
                upgrade(author=email, apply=True)

        assert lacks_members_list(root)

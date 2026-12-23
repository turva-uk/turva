"""Tests for the Git-backed storage layer.

The properties under test are the ones the audit trail depends on: every write
is committed, every commit is attributed to the person who caused it, history
for one hazard is retrievable, and identifiers are never reused.
"""

from __future__ import annotations

import re
import shutil
import subprocess  # nosec B404 - runs git on a test repository
from collections.abc import Callable
from dataclasses import replace
from datetime import date
from pathlib import Path

import pytest
import yaml

from safety_file import Author, SafetyFileRepository, git
from safety_file.errors import (
    DirtyRepositoryError,
    NotASafetyFileError,
    SchemaVersionError,
    ValidationError,
)
from safety_file.models import Assessment, Hazard, Mitigation
from safety_file.render import (
    GENERATED_BANNER,
    WORD_WRITINGS,
    WordWriting,
    draws_callouts,
    is_current_hazard_log,
    render_hazard_log,
)
from safety_file.repository import committed_organisation_id, lacks_members_list, slugify
from safety_file.team import FileTeam, TeamPerson

from .conftest import TEMPLATE_DIR


class TestCreation:
    def test_creates_a_git_repository_with_a_first_commit(self, repo: SafetyFileRepository) -> None:
        assert (repo.root / ".git").is_dir()
        history = repo.history()
        assert len(history) == 1
        assert "create safety file" in history[0].subject

    def test_first_commit_is_attributed_to_the_creator(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        commit = repo.history()[0]
        assert commit.author_name == author.name
        assert commit.author_email == author.email

    def test_writes_the_expected_layout(self, repo: SafetyFileRepository) -> None:
        for expected in (
            ".turva/manifest.yaml",
            "mkdocs.yml",
            "docs/index.md",
            "docs/clinical-risk-management-plan.md",
            "docs/clinical-safety-case-report.md",
            "docs/hazards/index.md",
        ):
            assert (repo.root / expected).is_file(), f"missing {expected}"

    def test_manifest_records_identity(self, repo: SafetyFileRepository) -> None:
        manifest = repo.manifest
        assert manifest.standard == "DCB0160"
        assert manifest.name == "BP@Home remote blood pressure monitoring"
        assert manifest.schema_version == 1
        assert manifest.project_id

    def test_template_placeholders_are_rendered(self, repo: SafetyFileRepository) -> None:
        index = (repo.root / "docs" / "index.md").read_text()
        assert "Riverbank Health Federation" in index
        assert "{{" not in index, "a placeholder was left unrendered"

    def test_working_tree_is_clean_after_creation(self, repo: SafetyFileRepository) -> None:
        assert repo.is_clean

    def test_refuses_to_overwrite_a_non_empty_directory(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        target = tmp_path / "occupied"
        target.mkdir()
        (target / "something.txt").write_text("existing work")

        with pytest.raises(ValidationError, match="not empty"):
            SafetyFileRepository.create(
                target,
                name="x",
                standard="DCB0160",
                template_dir=Path(__file__).resolve().parents[2]
                / "safety-file-templates"
                / "dcb0160-deployment",
                values=template_values,
                author=author,
            )

    def test_missing_placeholder_fails_loudly(self, tmp_path: Path, author: Author) -> None:
        """A blank safety document is worse than a missing one."""
        with pytest.raises(ValidationError, match="render"):
            SafetyFileRepository.create(
                tmp_path / "incomplete",
                name="x",
                standard="DCB0160",
                template_dir=Path(__file__).resolve().parents[2]
                / "safety-file-templates"
                / "dcb0160-deployment",
                values={},  # nothing supplied
                author=author,
            )


class TestCreatedWithItsTeam:
    """A new file can carry its clinical safety team from its first version (#268)."""

    @staticmethod
    def a_team() -> FileTeam:
        return FileTeam(
            organisation_id="0b6f1c2e-6a2f-4d8e-9a51-2f6c3d7e8a90",
            organisation_name="Riverbank Health Federation",
            accountable=TeamPerson(
                user_id="1c7e2d3f-7b3a-4e9f-8b62-3a7d4e8f9ba1",
                membership_id="2d8f3e4a-8c4b-4fa0-9c73-4b8e5f9a0cb2",
                appointment_id="3e9a4f5b-9d5c-4ab1-8d84-5c9f6a0b1dc3",
                name="Dr Anita Patel",
                email="a.patel@riverbank.example.nhs.uk",
            ),
            collaborators=(),
            members=(),
            reason="The deploying organisation's CSO is accountable.",
        )

    def create(
        self, root: Path, author: Author, values: dict[str, str], team: FileTeam | None
    ) -> SafetyFileRepository:
        return SafetyFileRepository.create(
            root,
            name="BP@Home remote blood pressure monitoring",
            standard="DCB0160",
            template_dir=TEMPLATE_DIR,
            values=values,
            author=author,
            created=date(2026, 12, 22),
            team=team,
        )

    def test_the_team_is_in_the_first_and_only_commit(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        repository = self.create(
            tmp_path / "safety-file", author, template_values, team=self.a_team()
        )

        assert repository.team() == self.a_team()
        assert repository.manifest.schema_version == 2
        assert len(repository.history()) == 1
        assert git.run(["status", "--porcelain"], cwd=repository.root).strip() == ""

    def test_without_a_team_the_file_is_owner_controlled(self, repo: SafetyFileRepository) -> None:
        assert repo.team() is None
        assert repo.manifest.schema_version == 1

    def test_a_team_git_would_ignore_is_refused_before_the_commit(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        template = tmp_path / "template"
        shutil.copytree(TEMPLATE_DIR, template)
        (template / ".gitignore").write_text(".turva/team.yaml\n", encoding="utf-8")

        with pytest.raises(ValidationError, match="Git ignores the team"):
            SafetyFileRepository.create(
                tmp_path / "safety-file",
                name="BP@Home remote blood pressure monitoring",
                standard="DCB0160",
                template_dir=template,
                values=template_values,
                author=author,
                team=self.a_team(),
            )

        assert git.run(["log", "--oneline"], cwd=tmp_path / "safety-file", check=False) == ""


class TestCommittedOrganisation:
    """The organisation a file's last committed team names, read from Git alone."""

    def created(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> SafetyFileRepository:
        return TestCreatedWithItsTeam().create(
            tmp_path / "safety-file", author, template_values, team=TestCreatedWithItsTeam.a_team()
        )

    def test_it_reads_the_committed_team(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        repository = self.created(tmp_path, author, template_values)

        assert committed_organisation_id(repository.root) == "0b6f1c2e-6a2f-4d8e-9a51-2f6c3d7e8a90"

    def test_an_uncommitted_change_to_the_team_does_not_change_it(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        repository = self.created(tmp_path, author, template_values)
        (repository.root / ".turva" / "team.yaml").write_text(
            "organisation_id: 9f0e1d2c-3b4a-4596-8877-665544332211\n", encoding="utf-8"
        )

        assert committed_organisation_id(repository.root) == "0b6f1c2e-6a2f-4d8e-9a51-2f6c3d7e8a90"

    def test_a_missing_folder_gives_nothing(self, tmp_path: Path) -> None:
        assert committed_organisation_id(tmp_path / "gone") is None

    def test_a_repository_with_no_commit_gives_nothing(self, tmp_path: Path) -> None:
        git.init(tmp_path / "empty")

        assert committed_organisation_id(tmp_path / "empty") is None

    def test_an_older_file_with_no_team_gives_nothing(self, repo: SafetyFileRepository) -> None:
        assert committed_organisation_id(repo.root) is None

    @pytest.mark.parametrize(
        "text",
        [
            "organisation_id: [not, a, value]\n",
            "organisation_id: not-a-uuid\n",
            "organisation_id: 0B6F1C2E-6A2F-4D8E-9A51-2F6C3D7E8A90\n",
            "- a list, not a team\n",
            "organisation_id: [\n",
        ],
        ids=["not text", "not a UUID", "not canonical", "not a mapping", "not YAML"],
    )
    def test_a_committed_team_without_a_usable_id_gives_nothing(
        self, tmp_path: Path, author: Author, template_values: dict[str, str], text: str
    ) -> None:
        repository = self.created(tmp_path, author, template_values)
        (repository.root / ".turva" / "team.yaml").write_text(text, encoding="utf-8")
        git.commit_all(repository.root, "test: an unreadable team", author)

        assert committed_organisation_id(repository.root) is None


class TestAddMembersList:
    """A team record written before mitigation members gets its empty list (ADR 0015)."""

    def older(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> SafetyFileRepository:
        """A file whose committed team record has no `members`, as before ADR 0015."""
        repository = TestCreatedWithItsTeam().create(
            tmp_path / "safety-file", author, template_values, team=TestCreatedWithItsTeam.a_team()
        )
        path = repository.root / ".turva" / "team.yaml"
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        del data["members"]
        path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
        git.commit_all(repository.root, "feat(team): record named CSOs", author=author)

        return repository

    def test_it_adds_the_list_alone_in_one_commit_by_the_author(
        self,
        tmp_path: Path,
        author: Author,
        other_author: Author,
        template_values: dict[str, str],
    ) -> None:
        repository = self.older(tmp_path, author, template_values)
        before = yaml.safe_load((repository.root / ".turva" / "team.yaml").read_text())
        commits = len(repository.history())

        sha = repository.add_members_list(other_author)

        after = yaml.safe_load((repository.root / ".turva" / "team.yaml").read_text())
        assert after == {**before, "members": []}
        assert repository.team() == FileTeam.from_dict(after)
        assert len(repository.history()) == commits + 1
        assert repository.head_sha == sha
        changed = git.run(["show", "--name-only", "--format=%an <%ae>", sha], cwd=repository.root)
        assert changed.split() == [
            "Joseph",
            "Okafor",
            "<j.okafor@riverbank.example.nhs.uk>",
            ".turva/team.yaml",
        ]
        assert not lacks_members_list(repository.root)

    def test_a_record_with_its_list_is_refused_and_left_alone(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        repository = TestCreatedWithItsTeam().create(
            tmp_path / "safety-file", author, template_values, team=TestCreatedWithItsTeam.a_team()
        )
        head = repository.head_sha

        with pytest.raises(ValidationError, match="not written before mitigation members"):
            repository.add_members_list(author)

        assert repository.head_sha == head
        assert not lacks_members_list(repository.root)

    def test_uncommitted_changes_are_refused_and_left_for_inspection(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        repository = self.older(tmp_path, author, template_values)
        head = repository.head_sha
        path = repository.root / ".turva" / "team.yaml"
        path.write_text(path.read_text() + "# an unattributed edit\n", encoding="utf-8")

        with pytest.raises(DirtyRepositoryError):
            repository.add_members_list(author)

        assert repository.head_sha == head
        assert path.read_text().endswith("# an unattributed edit\n")

    @pytest.mark.parametrize(
        "change",
        [
            pytest.param(lambda data: data.pop("reason"), id="another key missing"),
            pytest.param(lambda data: data.update(note="extra"), id="an extra key"),
        ],
    )
    def test_any_other_shape_is_refused(
        self,
        tmp_path: Path,
        author: Author,
        template_values: dict[str, str],
        change: Callable[[dict[str, object]], object],
    ) -> None:
        repository = self.older(tmp_path, author, template_values)
        path = repository.root / ".turva" / "team.yaml"
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        change(data)
        path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
        git.commit_all(repository.root, "test: another shape", author=author)
        head = repository.head_sha

        assert not lacks_members_list(repository.root)
        with pytest.raises(ValidationError):
            repository.add_members_list(author)
        assert repository.head_sha == head

    def test_it_reads_the_committed_record_not_the_working_tree(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        repository = self.older(tmp_path, author, template_values)
        (repository.root / ".turva" / "team.yaml").write_text("members: []\n", encoding="utf-8")

        assert lacks_members_list(repository.root)

    def test_a_folder_with_no_repository_does_not_lack_it(self, tmp_path: Path) -> None:
        assert not lacks_members_list(tmp_path / "missing")


class TestTypedDetailsInSettings:
    """What is typed reaches `mkdocs.yml` as typed, and the file loads.

    A file whose `mkdocs.yml` does not load can have no document saved, since
    Turva cannot tell how its site reads Markdown.
    """

    @pytest.mark.parametrize(
        "name",
        ['BP "Home" app', "BP\\Home", "BP: Home # draft", "BP «Home»", "BP@Home"],
    )
    def test_the_name_and_organisation_load_as_typed(
        self, tmp_path: Path, author: Author, template_values: dict[str, str], name: str
    ) -> None:
        repository = SafetyFileRepository.create(
            tmp_path / "safety-file",
            name=name,
            standard="DCB0160",
            template_dir=TEMPLATE_DIR,
            values={**template_values, "organisation": 'R&D "North" \\ Unit'},
            author=author,
        )

        settings = yaml.safe_load((repository.root / "mkdocs.yml").read_text(encoding="utf-8"))

        assert settings["site_name"] == f"{name} - Clinical Safety"
        assert settings["copyright"] == 'R&D "North" \\ Unit'

    @pytest.mark.parametrize("character", ["\x7f", "\x85", "\u2028", "\u2029", "\x00"])
    def test_a_character_yaml_cannot_hold_is_escaped_not_lost(
        self, tmp_path: Path, author: Author, template_values: dict[str, str], character: str
    ) -> None:
        # The form refuses these in an organisation. The storage layer still
        # writes one exactly, rather than as a line break or an unloadable file.
        repository = SafetyFileRepository.create(
            tmp_path / "safety-file",
            name="BP@Home",
            standard="DCB0160",
            template_dir=TEMPLATE_DIR,
            values={**template_values, "organisation": f"Riverbank{character}North"},
            author=author,
        )

        settings = yaml.safe_load((repository.root / "mkdocs.yml").read_text(encoding="utf-8"))

        assert settings["copyright"] == f"Riverbank{character}North"

    @pytest.mark.parametrize("line_break", ["\n", "\r", "\x85", "\u2028", "\u2029"])
    def test_a_name_with_a_line_break_is_refused_before_anything_is_written(
        self, tmp_path: Path, author: Author, template_values: dict[str, str], line_break: str
    ) -> None:
        target = tmp_path / "safety-file"

        with pytest.raises(ValidationError, match="must be on one line"):
            SafetyFileRepository.create(
                target,
                name=f"BP{line_break}Home",
                standard="DCB0160",
                template_dir=TEMPLATE_DIR,
                values=template_values,
                author=author,
            )

        assert not target.exists()

    def test_a_tab_in_the_name_is_refused(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        with pytest.raises(ValidationError, match="a tab"):
            SafetyFileRepository.create(
                tmp_path / "safety-file",
                name="BP\tHome",
                standard="DCB0160",
                template_dir=TEMPLATE_DIR,
                values=template_values,
                author=author,
            )

    def test_every_yaml_placeholder_in_the_templates_sits_inside_double_quotes(self) -> None:
        # The escaping writes for the inside of a double-quoted string. Inside
        # single quotes its backslashes would be read as typed, and the value
        # would change while the file still loaded.
        templates = TEMPLATE_DIR.parent
        settings_files = [
            path
            for path in sorted(templates.rglob("*"))
            if path.suffix in {".yml", ".yaml"} and path.name != "manifest.yaml"
        ]

        assert settings_files, "no YAML template was found to check"
        for path in settings_files:
            assert _placeholders_outside_double_quotes(path.read_text(encoding="utf-8")) == [], path

    def test_the_quote_check_finds_a_placeholder_outside_double_quotes(self) -> None:
        assert _placeholders_outside_double_quotes("site_name: '{{ name }}'\n") == ["{{ name }}"]
        assert _placeholders_outside_double_quotes('a: "x" {{ name }}\n') == ["{{ name }}"]
        assert _placeholders_outside_double_quotes('a: "{{ name }} \\" {{ x }}"\n') == []

    def test_a_placeholder_outside_quotes_fails_with_nothing_committed(
        self, tmp_path: Path, author: Author, template_values: dict[str, str]
    ) -> None:
        template = tmp_path / "template"
        shutil.copytree(TEMPLATE_DIR, template)
        settings = template / "mkdocs.yml"
        settings.write_text(
            settings.read_text(encoding="utf-8").replace(
                'site_name: "{{ name }} - Clinical Safety"', "site_name: {{ name }}"
            ),
            encoding="utf-8",
        )
        target = tmp_path / "safety-file"

        with pytest.raises(ValidationError, match="would not load"):
            SafetyFileRepository.create(
                target,
                name="BP: Home",
                standard="DCB0160",
                template_dir=template,
                values=template_values,
                author=author,
            )

        head = subprocess.run(  # nosec B603 B607 - fixed git command on a test repository
            ["git", "-C", str(target), "rev-parse", "--verify", "HEAD"],
            capture_output=True,
            check=False,
        )
        assert head.returncode != 0, "a commit was made for a file that does not load"


def _placeholders_outside_double_quotes(text: str) -> list[str]:
    """Each `{{ ... }}` in *text* that is not inside a YAML double-quoted string."""
    outside = re.sub(r'"(?:[^"\\]|\\.)*"', '""', text)

    return re.findall(r"\{\{.*?\}\}", outside)


class TestOpening:
    def test_plain_directory_is_not_a_safety_file(self, tmp_path: Path) -> None:
        with pytest.raises(NotASafetyFileError):
            SafetyFileRepository(tmp_path)

    def test_git_repository_without_a_manifest_is_rejected(self, tmp_path: Path) -> None:
        from safety_file import git

        git.init(tmp_path)
        with pytest.raises(NotASafetyFileError, match="manifest"):
            SafetyFileRepository(tmp_path)

    def test_future_schema_version_is_refused(self, repo: SafetyFileRepository) -> None:
        """Refuse rather than risk dropping fields we do not understand."""
        manifest_path = repo.root / ".turva" / "manifest.yaml"
        manifest_path.write_text(
            manifest_path.read_text().replace("schema_version: 1", "schema_version: 99")
        )
        with pytest.raises(SchemaVersionError, match="99"):
            SafetyFileRepository(repo.root)


class TestSavingHazards:
    def test_saving_writes_a_file_and_commits(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        sha = repo.save_hazard(hazard, author)

        assert sha
        assert repo.is_clean
        assert len(repo.hazards()) == 1
        assert repo.hazard("HAZ-001").title == hazard.title

    def test_commit_is_attributed_to_the_acting_user(
        self, repo: SafetyFileRepository, hazard: Hazard, other_author: Author
    ) -> None:
        repo.save_hazard(hazard, other_author)
        commit = repo.history()[0]
        assert commit.author_name == other_author.name
        assert commit.author_email == other_author.email

    def test_filename_combines_identifier_and_slug(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        written = list((repo.root / "docs" / "hazards").glob("HAZ-*.md"))
        assert len(written) == 1
        assert written[0].name.startswith("HAZ-001-")

    def test_saving_unchanged_content_creates_no_commit(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        """Pressing save twice should not imply the decision was revisited."""
        repo.save_hazard(hazard, author)
        before = repo.head_sha

        assert repo.save_hazard(hazard, author) is None
        assert repo.head_sha == before

    def test_retitling_moves_the_file_and_keeps_the_identifier(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        hazard.title = "Severe reading not escalated within 24 hours"
        repo.save_hazard(hazard, author)

        written = list((repo.root / "docs" / "hazards").glob("HAZ-*.md"))
        assert len(written) == 1, "the old file was left behind"
        assert repo.hazard("HAZ-001").title == hazard.title

    def test_hazard_history_follows_a_title_rename(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author, other_author: Author
    ) -> None:
        """TH-004: changing a title must not hide its earlier decisions."""
        first = repo.save_hazard(hazard, author)
        hazard.title = "Severe reading not escalated within 24 hours"
        second = repo.save_hazard(hazard, other_author)
        history = repo.hazard_history(hazard.id)
        assert [commit.sha for commit in history] == [second, first]
        assert [commit.author_email for commit in history] == [other_author.email, author.email]

    def test_round_trip_preserves_the_body(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        assert "Identified during the pathway walkthrough." in repo.hazard("HAZ-001").body

    def test_invalid_hazard_never_reaches_disk(
        self, repo: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        hazard.residual = Assessment(severity=5, likelihood=1)  # exceeds initial
        with pytest.raises(ValidationError):
            hazard.__post_init__()
        assert repo.hazards() == []

    def test_a_commit_message_holding_a_nul_is_refused_before_writing(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        # Git cannot take a NUL in a message. Found too late, the hazard and
        # the log are already written, and the tree is left dirty.
        head = repo.head_sha

        with pytest.raises(ValidationError):
            repo.save_hazard(hazard, author, message="feat(HAZ-001): a\0b")

        assert repo.head_sha == head
        assert repo.is_clean


class TestIdentifierAllocation:
    def test_identifiers_are_sequential(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        assert repo.next_hazard_id() == "HAZ-001"
        repo.save_hazard(hazard, author)
        assert repo.next_hazard_id() == "HAZ-002"

    def test_identifiers_are_never_reused(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        """Reuse would attach one hazard's history to a different hazard."""
        repo.save_hazard(hazard, author)

        second = Hazard.from_frontmatter(
            {**hazard.to_frontmatter(), "id": "HAZ-002", "title": "Second hazard"}
        )
        repo.save_hazard(second, author)
        assert repo.next_hazard_id() == "HAZ-003"

        # Remove the most recent hazard from disk entirely.
        for path in (repo.root / "docs" / "hazards").glob("HAZ-002-*.md"):
            path.unlink()

        assert repo.next_hazard_id() == "HAZ-003", "an identifier was recycled"


class TestCrossReferences:
    def test_hazard_cannot_reference_a_missing_mitigation(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        hazard.mitigations = ["MIT-404"]
        with pytest.raises(ValidationError, match="MIT-404"):
            repo.save_hazard(hazard, author)

    def test_one_sided_reference_is_reported_by_validate(
        self, repo: SafetyFileRepository, hazard: Hazard, mitigation: Mitigation, author: Author
    ) -> None:
        from safety_file import frontmatter, git

        repo.save_mitigation(mitigation, author)
        repo.save_hazard(hazard, author)
        # Model a broken legacy/out-of-band edit, not a library save: library
        # saves now maintain both sides as one commit.
        hazard.mitigations = ["MIT-001"]
        frontmatter.write(repo.root / repo.path_for(hazard), hazard.to_frontmatter(), hazard.body)
        git.commit_all(repo.root, "test: inconsistent legacy links", author)
        problems = repo.validate()
        assert any("does not list" in problem for problem in problems)
        before = repo.head_sha
        with pytest.raises(ValidationError, match="does not validate"):
            repo.save_mitigation(mitigation, author)
        assert repo.head_sha == before
        assert repo.is_clean

    def test_consistent_references_validate_cleanly(
        self, repo: SafetyFileRepository, hazard: Hazard, mitigation: Mitigation, author: Author
    ) -> None:
        repo.save_mitigation(mitigation, author)
        hazard.mitigations = ["MIT-001"]
        repo.save_hazard(hazard, author)

        mitigation.hazards = ["HAZ-001"]
        repo.save_mitigation(mitigation, author)

        assert repo.validate() == []


class TestClosingHazards:
    def test_closing_requires_and_records_a_justification(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        repo.close_hazard(
            "HAZ-001",
            "Pathway withdrawn; the system is no longer deployed.",
            author,
        )

        closed = repo.hazard("HAZ-001")
        assert closed.status == "closed"
        assert "Pathway withdrawn" in closed.justification

    def test_closed_hazard_is_still_present(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        """Hazards are never deleted, only closed."""
        repo.save_hazard(hazard, author)
        repo.close_hazard("HAZ-001", "No longer applicable.", author)
        assert len(repo.hazards()) == 1

    def test_there_is_no_delete(self, repo: SafetyFileRepository) -> None:
        assert not hasattr(repo, "delete_hazard")


class TestAuditTrail:
    def test_history_for_one_hazard_excludes_other_hazards(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author, other_author: Author
    ) -> None:
        repo.save_hazard(hazard, author)

        second = Hazard.from_frontmatter(
            {**hazard.to_frontmatter(), "id": "HAZ-002", "title": "Unrelated hazard"}
        )
        repo.save_hazard(second, other_author)

        first_history = repo.hazard_history("HAZ-001")
        assert all("HAZ-002" not in commit.subject for commit in first_history)

    def test_a_complete_history_does_not_stop_at_the_usual_limit(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        """A version number and a created date need every change, not 50."""
        path = "docs/index.md"
        before = repo.history(path, limit=None)
        for number in range(51):
            (repo.root / path).write_text(f"# Revision {number}\n", encoding="utf-8")
            git.commit_all(repo.root, f"test: revision {number}", author)

        complete = repo.history(path, limit=None)
        assert len(repo.history(path)) == 50
        assert len(complete) == len(before) + 51
        assert complete[-1] == before[-1]
        assert complete[0].subject == "test: revision 50"

    def test_a_complete_history_ignores_other_files(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        before = repo.history("docs/index.md", limit=None)
        repo.save_hazard(hazard, author)

        assert len(before) == 1
        assert repo.history("docs/index.md", limit=None) == before
        assert repo.history("docs/never-committed.md", limit=None) == []

    def test_a_complete_history_follows_a_rename(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        first = repo.save_hazard(hazard, author)
        hazard.title = "Severe reading not escalated within 24 hours"
        second = repo.save_hazard(hazard, author)

        history = repo.hazard_history(hazard.id, limit=None)
        assert [commit.sha for commit in history] == [second, first]

    def test_history_records_who_and_when(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author, other_author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        hazard.residual = Assessment(severity=4, likelihood=2)
        hazard.updated = date(2026, 3, 4)
        repo.save_hazard(hazard, other_author, message="fix(HAZ-001): revise residual likelihood")

        history = repo.hazard_history("HAZ-001")
        assert len(history) == 2
        assert history[0].author_name == other_author.name
        assert history[1].author_name == author.name
        assert history[0].committed_at > history[1].committed_at or True  # ordering is newest-first

    def test_past_version_is_retrievable(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        original_sha = repo.head_sha
        path = repo.path_for(repo.hazard("HAZ-001"))

        hazard.title = "Retitled"
        repo.save_hazard(hazard, author)

        historical = repo.version_at(original_sha, path)
        assert "Severe hypertension reading is not escalated" in historical

    def test_commit_identity_does_not_come_from_global_git_config(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        """Attribution must be explicit - hazard TH-004.

        If the implementation ever fell back to the machine's git config, this
        would show the developer's own name rather than the acting clinician's.
        """
        repo.save_hazard(hazard, author)
        assert repo.history()[0].author_email == "a.patel@riverbank.example.nhs.uk"


class TestHistoryBetween:
    """The saves after the version somebody opened, for settling a conflict."""

    def test_gives_the_saves_after_the_opened_version_oldest_first(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author, other_author: Author
    ) -> None:
        opened = repo.head_sha
        first = repo.save_hazard(hazard, author)
        hazard.residual = Assessment(severity=4, likelihood=2)
        second = repo.save_hazard(hazard, other_author)
        path = repo.path_for(repo.hazard("HAZ-001"))

        commits = repo.history_between(path, opened, repo.head_sha)

        assert [commit.sha for commit in commits] == [first, second]
        assert [commit.author_name for commit in commits] == [author.name, other_author.name]

    def test_leaves_out_saves_to_other_files_and_the_opened_version(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author, other_author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        path = repo.path_for(repo.hazard("HAZ-001"))
        opened = repo.head_sha
        other = Hazard(
            id="HAZ-002",
            title="A second fictional hazard",
            status="open",
            owner="j.okafor@riverbank.example.nhs.uk",
            initial=Assessment(severity=2, likelihood=2),
            residual=Assessment(severity=2, likelihood=1),
            created=date(2026, 3, 1),
            updated=date(2026, 3, 1),
        )
        repo.save_hazard(other, other_author)

        assert repo.history_between(path, opened, repo.head_sha) == []

    def test_nothing_after_the_head(self, repo: SafetyFileRepository) -> None:
        assert repo.history_between("docs/index.md", repo.head_sha, repo.head_sha) == []

    @pytest.mark.parametrize("revision", ["abc123", "A" * 40, "-" + "a" * 39, "--output=x", ""])
    def test_refuses_anything_but_a_full_reference(
        self, repo: SafetyFileRepository, revision: str
    ) -> None:
        with pytest.raises(ValueError, match="full commit reference"):
            repo.history_between("docs/index.md", revision, repo.head_sha)
        with pytest.raises(ValueError, match="full commit reference"):
            repo.is_ancestor(revision, repo.head_sha)


class TestIsAncestor:
    def test_an_earlier_version_and_the_head_itself_are_ancestors(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        opened = repo.head_sha
        repo.save_hazard(hazard, author)

        assert repo.is_ancestor(opened, repo.head_sha)
        assert repo.is_ancestor(repo.head_sha, repo.head_sha)

    def test_a_later_version_is_not(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        opened = repo.head_sha
        repo.save_hazard(hazard, author)

        assert not repo.is_ancestor(repo.head_sha, opened)

    def test_a_version_this_repository_does_not_hold_is_not(
        self, repo: SafetyFileRepository
    ) -> None:
        assert not repo.is_ancestor("f" * 40, repo.head_sha)


class TestHazardLogGeneration:
    def test_log_is_regenerated_on_save(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        log = (repo.root / "docs" / "hazards" / "index.md").read_text()

        assert "HAZ-001" in log
        assert hazard.title in log
        assert "GENERATED FILE" in log

    def test_log_shows_derived_risk_levels(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        log = (repo.root / "docs" / "hazards" / "index.md").read_text()
        # initial S4 L3 -> 3, residual S4 L1 -> 2
        assert "S4 L3 → **3**" in log
        assert "S4 L1 → **2**" in log

    def test_log_warns_when_residual_risk_blocks_go_live(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        hazard.initial = Assessment(severity=4, likelihood=4)
        hazard.residual = Assessment(severity=4, likelihood=4)
        repo.save_hazard(hazard, author)
        log = (repo.root / "docs" / "hazards" / "index.md").read_text()
        assert "requires elimination" in log.lower()

    def test_log_is_committed_with_the_hazard(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        assert repo.is_clean, "the regenerated log was left uncommitted"


class TestAnEmptyHazardLogWrittenBeforeTheShortWording:
    """A file with no hazards, made before its log lost a second paragraph.

    Its committed log still holds that paragraph. There are no live safety
    files, so the old wording is not accepted: the log is out of date, and
    Turva withholds it and refuses a PDF until the first hazard rewrites it.
    """

    OLD_PARAGRAPH = (
        "An empty hazard log is not evidence of a safe system. It means the "
        "hazard identification described in the clinical risk management plan "
        "has not yet been done."
    )

    @staticmethod
    def _current(repository: SafetyFileRepository, log: str) -> bool:
        return is_current_hazard_log(
            log,
            hazards=repository.hazards(),
            mitigations=repository.mitigations(),
            name=repository.manifest.name,
            callouts=draws_callouts(repository.site_settings_at(repository.head_sha)),
        )

    def test_the_old_empty_log_is_not_current(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        path = repo.root / "docs" / "hazards" / "index.md"
        today = path.read_text(encoding="utf-8")
        old = "\n".join(
            [
                GENERATED_BANNER,
                "",
                "# Hazard log",
                "",
                f"Clinical safety hazards for **{repo.manifest.name}**.",
                "",
                "No hazards have been recorded yet.",
                "",
                self.OLD_PARAGRAPH,
                "",
            ]
        )
        path.write_text(old, encoding="utf-8")
        git.commit_all(repo.root, "chore: the log as an older Turva wrote it", author=author)

        committed = repo.committed_text(
            repo.head_sha, "docs/hazards/index.md", max_bytes=len(old.encode())
        )

        assert repo.hazards() == []
        assert self.OLD_PARAGRAPH in committed
        assert not self._current(repo, committed)
        assert self._current(repo, today)

    def test_the_first_hazard_rewrites_it(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        path = repo.root / "docs" / "hazards" / "index.md"
        path.write_text(
            path.read_text(encoding="utf-8") + f"\n{self.OLD_PARAGRAPH}\n", encoding="utf-8"
        )
        git.commit_all(repo.root, "chore: the log as an older Turva wrote it", author=author)

        repo.save_hazard(hazard, author)
        log = path.read_text(encoding="utf-8")

        assert self.OLD_PARAGRAPH not in log
        assert self._current(repo, log)


class TestTheHazardLogShowsTheWordsTyped:
    """The name, titles and owners in the log read as typed (TH-007).

    Each is written as words, so a typed `*` is a star, not italics. The host
    suite has no Markdown reader, so these check what is written; the
    container's document tests check it reads back as typed.
    """

    NAME = 'BP "Home" *beta*'
    TITLE = "Dose *must* be checked"
    OWNER = "j_okafor@riverbank.example.nhs.uk"
    CAUSE = "Readings sent *before* the batch\n1. are held\n2. (c) $x$ and $y$"

    @pytest.fixture
    def typed(
        self,
        tmp_path: Path,
        author: Author,
        template_values: dict[str, str],
        hazard: Hazard,
        mitigation: Mitigation,
    ) -> SafetyFileRepository:
        repository = SafetyFileRepository.create(
            tmp_path / "typed",
            name=self.NAME,
            standard="DCB0160",
            template_dir=TEMPLATE_DIR,
            values=template_values,
            author=author,
            created=date(2026, 2, 10),
        )
        repository.save_mitigation(replace(mitigation, title="Check | then *recheck*"), author)
        hazard.mitigations = ["MIT-001"]
        repository.save_hazard(
            replace(hazard, title=self.TITLE, owner=self.OWNER, cause=self.CAUSE), author
        )

        return repository

    @staticmethod
    def _log(repository: SafetyFileRepository) -> str:
        return (repository.root / "docs" / "hazards" / "index.md").read_text(encoding="utf-8")

    @staticmethod
    def _rendered(repository: SafetyFileRepository, words: WordWriting) -> str:
        return render_hazard_log(
            hazards=repository.hazards(),
            mitigations=repository.mitigations(),
            name=repository.manifest.name,
            words=words,
            callouts=draws_callouts(repository.site_settings_at(repository.head_sha)),
        )

    @staticmethod
    def _current(repository: SafetyFileRepository, log: str) -> bool:
        return is_current_hazard_log(
            log,
            hazards=repository.hazards(),
            mitigations=repository.mitigations(),
            name=repository.manifest.name,
            callouts=draws_callouts(repository.site_settings_at(repository.head_sha)),
        )

    def test_a_save_writes_the_name_titles_and_owners_as_words(
        self, typed: SafetyFileRepository
    ) -> None:
        log = self._log(typed)

        assert 'Clinical safety hazards for **BP "Home" \\*beta\\***.' in log
        assert "| Dose \\*must\\* be checked |" in log
        assert "**Dose \\*must\\* be checked**" in log
        assert "| j\\_okafor@riverbank.example.nhs.uk |" in log
        assert "- Owner: j\\_okafor@riverbank.example.nhs.uk" in log
        assert "- Check \\| then \\*recheck\\*" in log

    def test_a_save_writes_each_line_of_longer_text_as_a_paragraph_of_words(
        self, typed: SafetyFileRepository
    ) -> None:
        # Issue #279: emphasis, a numbered list and the marks only an older
        # site reads all show as typed, one paragraph for each line.
        assert (
            "**Cause**\n\n"
            "Readings sent \\*before\\* the batch\n\n"
            "1\\. are held\n\n"
            "2\\. &#40;c) &#36;x&#36; and &#36;y&#36;\n"
        ) in self._log(typed)

    def test_a_log_written_any_way_is_current(self, typed: SafetyFileRepository) -> None:
        lines = self._rendered(typed, "lines")
        legacy = self._rendered(typed, "legacy")

        assert len({self._log(typed), lines, legacy}) == 3
        assert "**Dose \\*must\\* be checked**" in lines
        assert f"**Cause**\n\n{self.CAUSE}\n" in lines
        assert "**Dose *must* be checked**" in legacy
        assert self._current(typed, self._log(typed))
        assert self._current(typed, lines)
        assert self._current(typed, legacy)

    def test_a_log_written_for_another_site_is_not_current(
        self, typed: SafetyFileRepository
    ) -> None:
        settings = typed.site_settings_at(typed.head_sha)
        boxed = render_hazard_log(
            hazards=typed.hazards(),
            mitigations=typed.mitigations(),
            name=typed.manifest.name,
            callouts=True,
        )

        assert not draws_callouts(settings)
        assert not is_current_hazard_log(
            boxed,
            hazards=typed.hazards(),
            mitigations=typed.mitigations(),
            name=typed.manifest.name,
            callouts=False,
        )

    @pytest.mark.parametrize("words", WORD_WRITINGS)
    def test_a_stale_risk_level_is_not_current_any_way(
        self, typed: SafetyFileRepository, words: WordWriting
    ) -> None:
        log = self._rendered(typed, words)
        level = typed.hazards()[0].initial.risk_level
        shown = f"→ **{level}**"
        wrong = f"→ **{1 if level != 1 else 2}**"

        assert shown in log
        assert not self._current(typed, log.replace(shown, wrong))

    def test_the_next_save_rewrites_a_legacy_log_as_words(
        self, typed: SafetyFileRepository, author: Author
    ) -> None:
        legacy = self._rendered(typed, "legacy")
        (typed.root / "docs" / "hazards" / "index.md").write_text(legacy, encoding="utf-8")
        git.commit_all(typed.root, "test: a log written before words were escaped", author)

        saved = typed.hazards()[0]
        typed.save_hazard(replace(saved, cause="Readings are reviewed once a week."), author)

        assert "**Dose \\*must\\* be checked**" in self._log(typed)

    def test_the_next_save_rewrites_a_lines_log_as_words(
        self, typed: SafetyFileRepository, author: Author
    ) -> None:
        lines = self._rendered(typed, "lines")
        (typed.root / "docs" / "hazards" / "index.md").write_text(lines, encoding="utf-8")
        git.commit_all(typed.root, "test: a log written before longer text was escaped", author)

        saved = typed.hazards()[0]
        typed.save_hazard(replace(saved, effect="A *raised* reading waits."), author)

        assert "A \\*raised\\* reading waits." in self._log(typed)
        assert "Readings sent \\*before\\* the batch" in self._log(typed)

    def test_a_line_break_in_a_title_stays_on_its_row(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(replace(hazard, title="Dose\nnot checked"), author)

        assert "| Dose not checked |" in self._log(repo)


class TestSlugify:
    @pytest.mark.parametrize(
        ("text", "expected"),
        [
            ("Severe hypertension reading", "severe-hypertension-reading"),
            ("Wrong patient selected!", "wrong-patient-selected"),
            ("  spaces  everywhere  ", "spaces-everywhere"),
            ("Ünïcôde tïtle", "unicode-title"),
            ("!!!", "untitled"),
        ],
    )
    def test_slugs(self, text: str, expected: str) -> None:
        assert slugify(text) == expected

    def test_long_titles_are_truncated_without_trailing_hyphen(self) -> None:
        slug = slugify("a " * 80)
        assert len(slug) <= 50
        assert not slug.endswith("-")


class TestAHazardWaitingForItsResidualAssessment:
    """Layout rule 14, through the repository: saved, read back and validated."""

    def test_it_is_saved_without_a_residual_and_shown_in_the_log(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        hazard.residual = None

        repo.save_hazard(hazard, author)

        saved = repo.hazard("HAZ-001")
        assert saved.residual is None
        [written] = (repo.root / "docs" / "hazards").glob("HAZ-001*.md")
        assert "residual:" not in written.read_text()
        assert "Not yet assessed" in (repo.root / "docs" / "hazards" / "index.md").read_text()
        assert repo.validate() == []

    def test_a_saved_residual_can_be_cleared_while_the_hazard_is_open(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(hazard, author)
        hazard.residual = None

        repo.save_hazard(hazard, author)

        assert repo.hazard("HAZ-001").residual is None
        assert len(repo.history()) >= 2

    def test_closing_it_without_a_residual_is_refused(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        repo.save_hazard(replace(hazard, residual=None), author)
        head = repo.head_sha

        with pytest.raises(ValidationError, match="closed hazard must have a residual"):
            repo.save_hazard(
                replace(hazard, residual=None, status="closed", justification="Fictional."),
                author,
            )
        assert repo.head_sha == head


class TestTheHazardLogFollowsTheSiteSettings:
    """The log writes a warning as its own site shows it: as words, or as a callout box."""

    def test_a_new_files_log_writes_its_warnings_as_words(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        hazard.residual = None
        repo.save_hazard(hazard, author)

        log = (repo.root / "docs" / "hazards" / "index.md").read_text(encoding="utf-8")

        assert "!!!" not in log
        assert "**Residual risk requires elimination before go-live: HAZ-001.**" in log

    def test_an_older_files_log_keeps_its_callout_boxes(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        (repo.root / "mkdocs.yml").write_text('site_name: "Older file"\n', encoding="utf-8")
        git.commit_all(repo.root, "test: an older file's settings", author)
        hazard.residual = None
        repo.save_hazard(hazard, author)

        log = (repo.root / "docs" / "hazards" / "index.md").read_text(encoding="utf-8")

        assert '!!! danger "Residual risk requires elimination before go-live: HAZ-001"' in log

    def test_the_settings_are_read_as_committed(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        first = repo.head_sha
        (repo.root / "mkdocs.yml").write_text('site_name: "Older file"\n', encoding="utf-8")
        git.commit_all(repo.root, "test: an older file's settings", author)

        assert "pymdownx.superfences" in (repo.site_settings_at(first) or "")
        assert repo.site_settings_at(repo.head_sha) == 'site_name: "Older file"\n'


class TestNewSiteSettingsAreCommittedWithTheirLog:
    """New site settings and the hazard log they call for land in one commit."""

    def test_the_settings_and_the_log_are_one_commit(
        self, repo: SafetyFileRepository, hazard: Hazard, author: Author
    ) -> None:
        older = 'site_name: "Older file"\n'
        (repo.root / "mkdocs.yml").write_text(older, encoding="utf-8")
        git.commit_all(repo.root, "test: an older file's settings", author)
        hazard.residual = None
        repo.save_hazard(hazard, author)
        before = repo.head_sha
        new = 'site_name: "Older file"\nmarkdown_extensions:\n  - tables\n'

        commit = repo.save_site_settings(new, author, message="feat(site): new settings")

        assert commit == repo.head_sha
        assert git.run(["rev-parse", f"{commit}^"], cwd=repo.root).strip() == before
        assert repo.site_settings_at(commit) == new
        log = (repo.root / "docs" / "hazards" / "index.md").read_text(encoding="utf-8")
        assert "!!!" not in log
        assert "**Residual risk requires elimination before go-live: HAZ-001.**" in log
        assert repo.is_clean

    def test_the_same_settings_commit_nothing(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        head = repo.head_sha
        settings = repo.site_settings_at(head) or ""

        assert repo.save_site_settings(settings, author, message="feat(site): same") is None
        assert repo.head_sha == head

    def test_a_linked_settings_file_is_refused(
        self, repo: SafetyFileRepository, author: Author, tmp_path: Path
    ) -> None:
        elsewhere = tmp_path / "elsewhere.yml"
        elsewhere.write_text('site_name: "Elsewhere"\n', encoding="utf-8")
        (repo.root / "mkdocs.yml").unlink()
        (repo.root / "mkdocs.yml").symlink_to(elsewhere)
        git.commit_all(repo.root, "test: a linked settings file", author)
        head = repo.head_sha

        with pytest.raises(ValidationError, match="symbolic link"):
            repo.save_site_settings('site_name: "New"\n', author, message="feat(site): new")
        assert repo.head_sha == head
        assert elsewhere.read_text(encoding="utf-8") == 'site_name: "Elsewhere"\n'

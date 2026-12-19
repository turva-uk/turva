"""ADR 0011: a safety file's NDA setting, recorded in Git and changed with a reason."""

from __future__ import annotations

from uuid import uuid4

import pytest

from safety_file import Author, SafetyFileRepository, git
from safety_file.confidentiality import Confidentiality
from safety_file.errors import StaleVersionError, ValidationError
from safety_file.team import FileTeam, TeamPerson


def team() -> FileTeam:
    return FileTeam(
        organisation_id=str(uuid4()),
        organisation_name="Fictional Riverbank Federation",
        accountable=TeamPerson(
            user_id=str(uuid4()),
            membership_id=str(uuid4()),
            appointment_id=str(uuid4()),
            name="Fictional Anita Patel",
            email="anita@riverbank.example.nhs.uk",
        ),
        collaborators=(),
        members=(),
        reason="Explicit fictional adoption.",
    )


@pytest.fixture
def teamed(repo: SafetyFileRepository, author: Author) -> SafetyFileRepository:
    repo.save_team(team(), author)
    return repo


class TestTheSetting:
    def test_a_file_that_has_never_set_it_is_not_under_an_nda(
        self, teamed: SafetyFileRepository
    ) -> None:
        assert teamed.confidentiality() is None
        assert not teamed.under_nda

    def test_turning_it_on_is_one_attributed_commit(
        self, teamed: SafetyFileRepository, author: Author
    ) -> None:
        before = teamed.head_sha

        teamed.set_confidentiality(under_nda=True, reason="", author=author)

        assert teamed.under_nda
        changed = git.run(["diff", "--name-only", before, "HEAD"], cwd=teamed.root).split()
        assert changed == [".turva/confidentiality.yaml"]
        assert teamed.history()[0].author_email == author.email
        assert teamed.history()[0].subject == (
            "feat(confidentiality): mark this safety file as under an NDA"
        )
        assert teamed.validate() == []

    def test_turning_it_off_needs_a_reason_and_records_it(
        self, teamed: SafetyFileRepository, author: Author, other_author: Author
    ) -> None:
        teamed.set_confidentiality(under_nda=True, reason="", author=author)
        head = teamed.head_sha

        with pytest.raises(ValidationError, match="Say why"):
            teamed.set_confidentiality(under_nda=False, reason="  ", author=other_author)
        assert teamed.head_sha == head

        teamed.set_confidentiality(
            under_nda=False, reason="The supplier agreed to publication.", author=other_author
        )
        assert teamed.confidentiality() == Confidentiality(
            under_nda=False, reason="The supplier agreed to publication."
        )
        assert teamed.history()[0].author_email == other_author.email

    def test_setting_what_it_already_is_writes_nothing(
        self, teamed: SafetyFileRepository, author: Author
    ) -> None:
        with pytest.raises(ValidationError, match="not under an NDA"):
            teamed.set_confidentiality(under_nda=False, reason="No reason.", author=author)
        teamed.set_confidentiality(under_nda=True, reason="", author=author)
        head = teamed.head_sha
        with pytest.raises(ValidationError, match="already under an NDA"):
            teamed.set_confidentiality(under_nda=True, reason="", author=author)
        assert teamed.head_sha == head

    def test_a_file_with_no_team_cannot_hold_one(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        head = repo.head_sha
        with pytest.raises(ValidationError, match="file team"):
            repo.set_confidentiality(under_nda=True, reason="", author=author)
        assert repo.head_sha == head

    def test_the_opened_version_is_checked(
        self, teamed: SafetyFileRepository, author: Author
    ) -> None:
        opened = teamed.head_sha
        teamed.set_confidentiality(under_nda=True, reason="", author=author)
        with pytest.raises(StaleVersionError), teamed.edit(expected_head=opened):
            teamed.set_confidentiality(under_nda=False, reason="Agreed.", author=author)


class TestValidation:
    @pytest.mark.parametrize(
        "text",
        [
            "under_nda: yes please\nreason: ''\n",
            "under_nda: false\nreason: ''\n",
            "under_nda: true\n",
            "under_nda: true\nreason: ''\nshared_with: everyone\n",
            "under_nda: [unclosed\n",
        ],
    )
    def test_a_damaged_setting_is_reported(
        self, teamed: SafetyFileRepository, author: Author, text: str
    ) -> None:
        (teamed.root / ".turva/confidentiality.yaml").write_text(text, encoding="utf-8")
        git.commit_all(teamed.root, "an NDA setting edited outside Turva", author=author)

        assert teamed.validate() != []
        with pytest.raises(ValidationError):
            teamed.confidentiality()

    def test_a_version_one_file_cannot_hold_one(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        (repo.root / ".turva/confidentiality.yaml").write_text(
            "under_nda: true\nreason: ''\n", encoding="utf-8"
        )
        git.commit_all(repo.root, "an NDA setting added outside Turva", author=author)

        assert "A version-1 file cannot record an NDA setting" in repo.validate()

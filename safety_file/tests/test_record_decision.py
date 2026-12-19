"""TH-010: the CSO's decision on each supplier item, appended and attributed.

Needs `python-docx`, from `safety_file/requirements.in`, to read the fictional
Word fixture. Its reading holds C-001 and C-002, which Turva read, and U-001,
a row with merged cells that it could not.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import date
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest

from safety_file import Author, SafetyFileRepository, git
from safety_file.errors import StaleVersionError, UnknownSupplierItemError, ValidationError
from safety_file.models import Assessment, Hazard, Mitigation, SupplierReference
from safety_file.repository import ReviewDecision
from safety_file.sources import Extraction
from safety_file.sources.originals import sha256_of
from safety_file.sources.scanning import check_upload
from safety_file.sources.word import read_word
from safety_file.team import FileTeam, TeamPerson

from .scanners import CLEAN

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "supplier"
WORD = (FIXTURES / "example-dcb0129.docx").read_bytes()
REVIEWS = "sources/SRC-001/reviews/EXT-001.yaml"


@pytest.fixture
def unread(repo: SafetyFileRepository, author: Author, tmp_path: Path) -> SafetyFileRepository:
    """A safety file with one supplier document, not yet read."""
    person = TeamPerson(
        user_id=str(uuid4()),
        membership_id=str(uuid4()),
        appointment_id=str(uuid4()),
        name="Fictional Anita Patel",
        email="anita@riverbank.example.nhs.uk",
    )
    repo.save_team(
        FileTeam(
            organisation_id=str(uuid4()),
            organisation_name="Fictional Riverbank Federation",
            accountable=person,
            collaborators=(),
            members=(),
            reason="Fictional adoption.",
        ),
        author,
    )
    repo.enable_supplier_sources(author)
    repo.add_source(
        check_upload(WORD, scanner=CLEAN),
        author=author,
        title="ExampleRecord clinical safety case report",
        supplier="Example Supplier Ltd (fictional)",
        supplier_reference="EXR-CSCR-0042",
        supplier_version="3.1",
        supplier_date=date(2026, 5, 1),
        supplied_filename="EXR CSCR v3.1 FINAL.docx",
    )
    return repo


@pytest.fixture
def read(unread: SafetyFileRepository, author: Author) -> SafetyFileRepository:
    """The same file, its document read once."""
    unread.add_extraction(reading(), author=author)
    return unread


def reading() -> Extraction:
    return read_word(
        WORD, source_id="SRC-001", source_sha256=sha256_of(WORD), extraction_id="EXT-999"
    )


def in_cso_words(hazard: Hazard) -> Hazard:
    """The hazard the CSO writes from C-001: their own title and their own scores."""
    return replace(
        hazard,
        id="HAZ-999",
        title="Another patient's record is shown",
        initial=Assessment(severity=5, likelihood=2),
        residual=Assessment(severity=5, likelihood=1),
    )


def decide(
    repo: SafetyFileRepository, author: Author, item: str, decision: str, **options: Any
) -> ReviewDecision:
    return repo.record_decision(
        "SRC-001",
        "EXT-001",
        item,
        decision,  # type: ignore[arg-type]
        author=author,
        opened_version=repo.head_sha,
        **options,
    )


def changed_by_last_commit(repo: SafetyFileRepository) -> list[str]:
    return git.run(["diff", "--name-only", "HEAD~1", "HEAD"], cwd=repo.root).split()


class TestPromoting:
    def test_the_hazard_and_the_decision_are_one_attributed_commit(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        recorded = decide(read, author, "C-001", "promoted", new_hazard=in_cso_words(hazard))

        assert recorded.hazard is not None
        assert recorded.hazard.id == "HAZ-001"
        assert recorded.entry.hazards == ["HAZ-001"]
        assert recorded.entry.to_dict()["hazards"] == ["HAZ-001"]
        assert sorted(changed_by_last_commit(read)) == [
            "docs/hazards/HAZ-001-another-patient-s-record-is-shown.md",
            "docs/hazards/index.md",
            REVIEWS,
        ]
        assert read.history()[0].author_email == author.email
        assert read.validate() == []

    def test_the_hazard_keeps_the_cso_s_words_and_scores_and_names_its_source(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        decide(read, author, "C-001", "promoted", new_hazard=in_cso_words(hazard))
        saved = read.hazard("HAZ-001")

        assert saved.title == "Another patient's record is shown"
        assert (saved.initial.severity, saved.initial.likelihood) == (5, 2)
        assert [(r.ref, r.supplier_id) for r in saved.source] == [
            (
                "SRC-001/EXT-001/C-001",
                read.extraction("SRC-001", "EXT-001").candidates[0].supplier_id,
            )
        ]

    def test_a_promotion_without_the_cso_s_hazard_is_refused(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        head = read.head_sha
        with pytest.raises(ValidationError, match="CSO's own words"):
            decide(read, author, "C-001", "promoted")
        assert read.head_sha == head

    def test_a_new_hazard_cannot_bring_its_own_supplier_reference(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        forged = replace(
            in_cso_words(hazard), source=[SupplierReference(ref="SRC-001/EXT-001/C-002")]
        )
        with pytest.raises(ValidationError, match="set by Turva"):
            decide(read, author, "C-001", "promoted", new_hazard=forged)

    def test_an_unreadable_item_becomes_the_hazard_the_cso_wrote(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        # Layout rule 15: Turva took nothing from U-001. Every word of the
        # hazard is the CSO's, and U-001 is only cited as its evidence.
        recorded = decide(read, author, "U-001", "promoted", new_hazard=in_cso_words(hazard))
        saved = read.hazard("HAZ-001")

        assert recorded.entry.hazards == ["HAZ-001"]
        assert saved.title == "Another patient's record is shown"
        assert saved.cause == hazard.cause
        assert [(r.ref, r.supplier_id) for r in saved.source] == [("SRC-001/EXT-001/U-001", "")]
        assert read.validate() == []

    def test_one_item_can_become_several_hazards(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        # A supplier's row sometimes holds two hazards. The later entry names
        # every hazard made from the item, so it is the whole decision.
        decide(read, author, "U-001", "promoted", new_hazard=in_cso_words(hazard))
        second = replace(in_cso_words(hazard), title="Alerts are not shown")
        recorded = decide(read, author, "U-001", "promoted", new_hazard=second)

        assert recorded.entry.hazards == ["HAZ-001", "HAZ-002"]
        assert [h.id for h in read.hazards()] == ["HAZ-001", "HAZ-002"]
        for each in ("HAZ-001", "HAZ-002"):
            assert [r.ref for r in read.hazard(each).source] == ["SRC-001/EXT-001/U-001"]
        assert read.validate() == []

    def test_a_candidate_can_become_several_hazards_too(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        decide(read, author, "C-001", "promoted", new_hazard=in_cso_words(hazard))
        recorded = decide(read, author, "C-001", "promoted", new_hazard=in_cso_words(hazard))

        assert recorded.entry.hazards == ["HAZ-001", "HAZ-002"]
        assert read.validate() == []

    def test_revoking_takes_the_item_off_every_hazard_made_from_it(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        decide(read, author, "U-001", "promoted", new_hazard=in_cso_words(hazard))
        decide(read, author, "U-001", "promoted", new_hazard=in_cso_words(hazard))
        decide(read, author, "U-001", "revoked", reason="Read again by hand.")

        assert [h.id for h in read.hazards()] == ["HAZ-001", "HAZ-002"]
        assert all(h.source == [] for h in read.hazards())
        assert read.validate() == []


class TestLinkingAndExcluding:
    @pytest.fixture
    def with_hazard(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> SafetyFileRepository:
        read.save_hazard(hazard, author)
        return read

    def test_a_link_adds_the_item_to_the_hazard_in_the_same_commit(
        self, with_hazard: SafetyFileRepository, author: Author
    ) -> None:
        decide(with_hazard, author, "C-002", "linked", hazard_id="HAZ-001")

        assert [r.ref for r in with_hazard.hazard("HAZ-001").source] == ["SRC-001/EXT-001/C-002"]
        assert REVIEWS in changed_by_last_commit(with_hazard)
        assert with_hazard.validate() == []

    def test_an_exclusion_needs_a_reason_and_touches_no_hazard(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        with pytest.raises(ValidationError, match="needs a reason"):
            decide(read, author, "C-002", "excluded")

        decide(read, author, "C-002", "excluded", reason="Not enabled in this deployment.")
        assert changed_by_last_commit(read) == [REVIEWS]

    def test_a_link_can_name_several_hazards(
        self, with_hazard: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        with_hazard.save_hazard(replace(hazard, id="HAZ-002", title="Alerts are not shown"), author)
        recorded = decide(with_hazard, author, "U-001", "linked", hazards=["HAZ-001", "HAZ-002"])

        assert recorded.entry.hazards == ["HAZ-001", "HAZ-002"]
        for each in ("HAZ-001", "HAZ-002"):
            assert [r.ref for r in with_hazard.hazard(each).source] == ["SRC-001/EXT-001/U-001"]
        assert with_hazard.validate() == []

    def test_a_link_names_each_hazard_once(
        self, with_hazard: SafetyFileRepository, author: Author
    ) -> None:
        with pytest.raises(ValidationError, match="each hazard once"):
            decide(with_hazard, author, "U-001", "linked", hazards=["HAZ-001", "HAZ-001"])

    def test_an_unreadable_item_can_be_left_out_with_a_reason(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        with pytest.raises(ValidationError, match="needs a reason"):
            decide(read, author, "U-001", "excluded")

        decide(read, author, "U-001", "excluded", reason="Heading material, not a hazard.")
        assert changed_by_last_commit(read) == [REVIEWS]

    def test_an_acknowledgement_is_no_longer_recorded(
        self, with_hazard: SafetyFileRepository, author: Author
    ) -> None:
        head = with_hazard.head_sha
        with pytest.raises(ValidationError, match="no longer recorded"):
            decide(
                with_hazard,
                author,
                "U-001",
                "acknowledged",
                reason="Checked.",
                hazards=["HAZ-001"],
            )
        assert with_hazard.head_sha == head

    def test_only_a_promotion_can_follow_a_promotion(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        decide(read, author, "C-001", "promoted", new_hazard=in_cso_words(hazard))

        with pytest.raises(ValidationError, match="Revoke that decision first"):
            decide(read, author, "C-001", "excluded", reason="Changed my mind.")

    def test_a_link_to_a_hazard_that_does_not_exist_is_refused(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        head = read.head_sha
        with pytest.raises(ValidationError):
            decide(read, author, "C-001", "linked", hazard_id="HAZ-404")
        assert read.head_sha == head


class TestRevoking:
    def test_revoking_takes_the_item_off_the_hazard_and_never_deletes_it(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        decide(read, author, "C-001", "promoted", new_hazard=in_cso_words(hazard))
        decide(read, author, "C-001", "revoked", reason="Promoted from the wrong row.")

        kept = read.hazard("HAZ-001")
        assert kept.source == []
        assert kept.title == "Another patient's record is shown"
        assert read.review_status("SRC-001").outstanding[0] == "C-001"
        assert read.validate() == []

    def test_a_revoked_item_can_be_decided_again(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        decide(read, author, "C-002", "excluded", reason="Not enabled here.")
        decide(read, author, "C-002", "revoked", reason="It is enabled after all.")
        decide(read, author, "C-002", "excluded", reason="Disabled again by the board.")

        assert [entry.decision for entry in read.reviews("SRC-001", "EXT-001")] == [
            "excluded",
            "revoked",
            "excluded",
        ]
        assert read.validate() == []

    def test_only_a_standing_decision_can_be_revoked(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        with pytest.raises(ValidationError, match="no decision to revoke"):
            decide(read, author, "C-001", "revoked", reason="Changed my mind.")


class TestRefusals:
    def test_a_decided_item_is_revoked_before_it_is_decided_again(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        decide(read, author, "C-002", "excluded", reason="Not enabled here.")
        with pytest.raises(ValidationError, match="already excluded. Revoke"):
            decide(read, author, "C-002", "excluded", reason="Twice.")

    def test_rejected_case_6_a_decision_on_an_older_version_is_refused(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        opened = read.head_sha
        decide(read, author, "C-002", "excluded", reason="Not enabled here.")
        head = read.head_sha

        with pytest.raises(StaleVersionError):
            read.record_decision(
                "SRC-001",
                "EXT-001",
                "C-001",
                "excluded",
                author=author,
                opened_version=opened,
                reason="Opened before the other decision.",
            )
        assert read.head_sha == head

    def test_only_the_latest_reading_is_decided(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        read.add_extraction(reading(), author=author)
        with pytest.raises(ValidationError, match="not SRC-001's latest extraction, EXT-002"):
            decide(read, author, "C-002", "excluded", reason="Not enabled here.")

    def test_a_withdrawn_source_s_items_are_not_decided_but_can_be_revoked(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        decide(read, author, "C-002", "excluded", reason="Not enabled here.")
        read.withdraw_source("SRC-001", reason="Uploaded in error.", author=author)

        with pytest.raises(ValidationError, match="withdrawn"):
            decide(read, author, "C-001", "excluded", reason="Not enabled here.")
        decide(read, author, "C-002", "revoked", reason="The source was withdrawn.")

    @pytest.mark.parametrize(("extraction", "item"), [("EXT-009", "C-001"), ("EXT-001", "C-099")])
    def test_an_unknown_reading_or_item_is_not_found(
        self, read: SafetyFileRepository, author: Author, extraction: str, item: str
    ) -> None:
        with pytest.raises(UnknownSupplierItemError):
            read.record_decision(
                "SRC-001",
                extraction,
                item,
                "excluded",
                author=author,
                opened_version=read.head_sha,
                reason="Checked.",
            )


class TestReviewStatus:
    def test_review_is_complete_only_when_every_item_is_decided(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        assert read.review_status("SRC-001").outstanding == ["C-001", "C-002", "U-001"]
        assert not read.review_status("SRC-001").complete

        decide(read, author, "C-001", "promoted", new_hazard=in_cso_words(hazard))
        decide(read, author, "C-002", "excluded", reason="Not enabled here.")
        decide(read, author, "U-001", "excluded", reason="Heading material, not a hazard.")

        status = read.review_status("SRC-001")
        assert status.complete
        assert status.extraction == "EXT-001"

    def test_a_source_not_yet_read_is_not_complete(self, unread: SafetyFileRepository) -> None:
        status = unread.review_status("SRC-001")
        assert status.extraction is None
        assert not status.complete

    def test_reading_again_reopens_review_for_the_new_reading(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        decide(read, author, "C-001", "excluded", reason="Not enabled here.")
        decide(read, author, "C-002", "excluded", reason="Not enabled here.")
        decide(read, author, "U-001", "excluded", reason="Heading material, not a hazard.")
        read.add_extraction(reading(), author=author)

        status = read.review_status("SRC-001")
        assert status.extraction == "EXT-002"
        assert status.outstanding == ["C-001", "C-002", "U-001"]


class TestAppendOnly:
    def test_an_earlier_decision_edited_by_hand_stops_every_later_one(
        self, read: SafetyFileRepository, author: Author
    ) -> None:
        decide(read, author, "C-002", "excluded", reason="Not enabled here.")
        path = read.root / REVIEWS
        path.write_text(
            path.read_text(encoding="utf-8").replace("Not enabled here.", "Enabled after all."),
            encoding="utf-8",
        )
        git.commit_all(read.root, "edit an earlier decision", author=author)
        head = read.head_sha

        assert any("reviews only append" in problem for problem in read.validate())
        with pytest.raises(ValidationError, match="does not validate"):
            decide(read, author, "C-001", "excluded", reason="Not enabled here.")
        assert read.head_sha == head


class TestPhase10ReviewFindings:
    """Found in the Phase 10 review."""

    def test_a_hazard_named_with_another_decision_is_refused_not_ignored(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        read.save_hazard(hazard, author)
        with pytest.raises(ValidationError, match="Only a link names"):
            decide(read, author, "C-002", "excluded", reason="Covered.", hazard_id="HAZ-001")

    def test_a_promoted_hazard_cannot_bring_a_one_sided_mitigation_link(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard, mitigation: Mitigation
    ) -> None:
        read.save_mitigation(replace(mitigation, hazards=[]), author)
        head = read.head_sha

        with pytest.raises(ValidationError, match="mitigations"):
            decide(
                read,
                author,
                "C-001",
                "promoted",
                new_hazard=replace(in_cso_words(hazard), mitigations=["MIT-001"]),
            )
        assert read.head_sha == head

    def test_linking_rewrites_a_hazard_whose_file_is_not_named_from_its_title(
        self, read: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        read.save_hazard(hazard, author)
        [original] = (read.root / "docs" / "hazards").glob("HAZ-001-*.md")
        renamed = original.with_name("HAZ-001-named-before-a-retitle.md")
        git.run(["mv", str(original), str(renamed)], cwd=read.root)
        git.commit_all(read.root, "rename by hand", author=author)

        decide(read, author, "C-002", "linked", hazard_id="HAZ-001")

        assert len(list((read.root / "docs" / "hazards").glob("HAZ-001-*.md"))) == 1
        assert read.validate() == []

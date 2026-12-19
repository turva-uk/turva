"""TH-010: supplier sources, extractions and decisions, and layout rules 9 to 13.

Every repository here is fictional and built in a temporary directory. No
supplier document is ever written: the layout keeps only its checksum.
"""

from __future__ import annotations

import hashlib
from dataclasses import replace
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
import yaml

from safety_file import Author, SafetyFileRepository, frontmatter, git
from safety_file.errors import ValidationError
from safety_file.models import Hazard, Manifest, SupplierReference
from safety_file.sources import (
    Candidate,
    Extraction,
    ReviewEntry,
    Source,
    Unreadable,
    effective_decisions,
    parse_reviews,
)
from safety_file.team import FileTeam, TeamPerson

#: A fictional original, committed beside its record as ADR 0011 sets out.
ORIGINAL = b"PK fictional supplier document"
SHA = hashlib.sha256(ORIGINAL).hexdigest()
OTHER_SHA = "0" * 64
OPENED = "6f1e0c9b2a8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def source_data(**changes: Any) -> dict[str, Any]:
    data: dict[str, Any] = {
        "id": "SRC-001",
        "kind": "supplier-dcb0129",
        "status": "active",
        "title": "ExampleRecord clinical safety case report",
        "supplier": "Example Supplier Ltd (fictional)",
        "supplier_reference": "EXR-CSCR-0042",
        "supplier_version": "3.1",
        "supplier_date": "2026-05-01",
        "original": {
            "media_type": DOCX,
            "size_bytes": len(ORIGINAL),
            "sha256": SHA,
            "supplied_filename": "EXR CSCR v3.1 FINAL.docx",
        },
        "supersedes": None,
    }
    data.update(changes)
    return data


def candidate(number: int, row: int) -> dict[str, Any]:
    return {
        "id": f"C-{number:03d}",
        "location": {"table": 4, "row": row},
        "cells": [f"H-0{number}", "Wrong patient record displayed", "4", "2"],
        "supplier_id": f"H-0{number}",
        "title": "Wrong patient record displayed",
        "cause": "",
        "effect": "",
        "harm": "",
        "controls": "",
        "supplier_assessment": {"severity": 4, "likelihood": 2},
        "problems": [],
    }


def extraction_data(**changes: Any) -> dict[str, Any]:
    data: dict[str, Any] = {
        "id": "EXT-001",
        "source": "SRC-001",
        "source_sha256": SHA,
        "extractor": {"name": "turva-docx-table", "version": 1},
        "table": {"locator": {"table": 4}, "headers": ["Ref", "Hazard", "Severity", "Likelihood"]},
        "column_map": {"supplier_id": 0, "title": 1, "severity": 2, "likelihood": 3},
        "counts": {"rows_seen": 3, "candidates": 2, "unreadable": 1},
        "candidates": [candidate(1, 1), candidate(2, 2)],
        "unreadable": [
            {
                "id": "U-001",
                "location": {"table": 4, "row": 3},
                "reason": "merged_cells",
                "excerpt": "H-03 / H-04 (see appendix)",
            }
        ],
    }
    data.update(changes)
    return data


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
def v3(repo: SafetyFileRepository, author: Author) -> SafetyFileRepository:
    repo.save_team(team(), author)
    repo.enable_supplier_sources(author)
    return repo


def write(repo: SafetyFileRepository, path: str, data: Any, author: Author, message: str) -> None:
    target = repo.root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
    git.commit_all(repo.root, message, author=author)


@pytest.fixture
def sourced(v3: SafetyFileRepository, author: Author, hazard: Hazard) -> SafetyFileRepository:
    """A version-3 file with one source, one run, and C-001 promoted to HAZ-001."""
    (v3.root / "sources/SRC-001").mkdir(parents=True)
    (v3.root / "sources/SRC-001/original.docx").write_bytes(ORIGINAL)
    write(v3, "sources/SRC-001/source.yaml", source_data(), author, "feat: add SRC-001")
    write(
        v3, "sources/SRC-001/extractions/EXT-001.yaml", extraction_data(), author, "feat: EXT-001"
    )
    linked = replace(
        hazard, source=[SupplierReference(ref="SRC-001/EXT-001/C-001", supplier_id="H-01")]
    )
    v3.save_hazard(linked, author)
    write(
        v3,
        "sources/SRC-001/reviews/EXT-001.yaml",
        [{"item": "C-001", "decision": "promoted", "hazard": "HAZ-001", "opened_version": OPENED}],
        author,
        "feat: promote C-001",
    )
    return v3


# ------------------------------------------------------------------ the manifest


class TestSchemaVersion:
    def test_turva_understands_version_three(self) -> None:
        assert Manifest.CURRENT_SCHEMA_VERSION == 3

    def test_upgrade_from_two_is_one_attributable_commit(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.save_team(team(), author)
        before = len(repo.history())
        repo.enable_supplier_sources(author)
        assert repo.manifest.schema_version == 3
        assert repo.supports_sources
        assert len(repo.history()) == before + 1
        assert repo.history()[0].author_email == author.email
        assert repo.is_clean

    def test_a_version_one_file_must_adopt_a_team_first(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        with pytest.raises(ValidationError, match="file team"):
            repo.enable_supplier_sources(author)
        assert repo.manifest.schema_version == 1

    def test_the_upgrade_is_never_repeated(self, v3: SafetyFileRepository, author: Author) -> None:
        with pytest.raises(ValidationError, match="already"):
            v3.enable_supplier_sources(author)

    def test_saving_a_team_never_lowers_the_version(
        self, v3: SafetyFileRepository, author: Author
    ) -> None:
        team = v3.team()
        assert team is not None
        v3.save_team(replace(team, reason="A fictional change of team."), author)
        assert v3.manifest.schema_version == 3

    def test_creation_never_upgrades_automatically(self, repo: SafetyFileRepository) -> None:
        assert repo.manifest.schema_version == 1
        assert not repo.supports_sources


class TestBelowVersionThree:
    def test_a_stray_sources_directory_is_refused(
        self, repo: SafetyFileRepository, author: Author
    ) -> None:
        repo.save_team(team(), author)
        write(repo, "sources/SRC-001/source.yaml", source_data(), author, "stray")
        with pytest.raises(ValidationError, match="does not allow supplier sources"):
            repo.sources()
        assert any("sources/" in problem for problem in repo.validate())

    def test_a_stray_hazard_source_field_is_refused(
        self, repo: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        repo.save_hazard(hazard, author)
        path = next((repo.root / "docs" / "hazards").glob("HAZ-001-*.md"))
        text = path.read_text(encoding="utf-8")
        path.write_text(
            text.replace("---\n", "---\nsource:\n- ref: SRC-001/EXT-001/C-001\n", 1),
            encoding="utf-8",
        )
        with pytest.raises(ValidationError, match="does not allow supplier sources"):
            repo.hazards()


# ---------------------------------------------------------------------- reading


class TestReading:
    def test_a_sound_file_validates(self, sourced: SafetyFileRepository) -> None:
        assert sourced.validate() == []

    def test_sources_extractions_and_reviews_read_back(self, sourced: SafetyFileRepository) -> None:
        [source] = sourced.sources()
        assert source.id == "SRC-001"
        assert source.original.sha256 == SHA
        [run] = sourced.extractions("SRC-001")
        assert [item.id for item in run.candidates] == ["C-001", "C-002"]
        [entry] = sourced.reviews("SRC-001", "EXT-001")
        assert entry.decision == "promoted" and entry.hazard == "HAZ-001"
        assert sourced.hazard("HAZ-001").source[0].supplier_id == "H-01"

    def test_a_hazard_source_round_trips_through_frontmatter(self, hazard: Hazard) -> None:
        linked = replace(hazard, source=[SupplierReference(ref="SRC-001/EXT-001/U-002")])
        again = Hazard.from_frontmatter(linked.to_frontmatter(), linked.body)
        assert again.source == linked.source

    def test_a_record_round_trips(self) -> None:
        assert Source.from_dict(source_data()).to_dict()["original"]["sha256"] == SHA
        assert Extraction.from_dict(extraction_data()).to_dict() == extraction_data()


# ------------------------------------------------------------------ the models


class TestModels:
    @pytest.mark.parametrize(
        "changes",
        [
            {"id": "SRC-1"},
            {"kind": "supplier-dcb0160"},
            {"status": "archived"},
            # The upload no longer asks why, so a reason is an unknown field.
            {"reason": "For the release being deployed."},
            {"unexpected": "field"},
            {"status": "withdrawn"},
            {"status": "superseded"},
        ],
    )
    def test_an_invalid_source_is_refused(self, changes: dict[str, Any]) -> None:
        with pytest.raises(ValidationError):
            Source.from_dict(source_data(**changes))

    @pytest.mark.parametrize(
        "original",
        [
            {"path": "original.docx"},
            {"sha256": SHA.upper()},
            {"sha256": SHA[:-1]},
            {"size_bytes": 0},
            {"media_type": "application/msword"},
        ],
    )
    def test_an_invalid_original_is_refused(self, original: dict[str, Any]) -> None:
        data = source_data()
        data["original"] = {**data["original"], **original}
        with pytest.raises(ValidationError):
            Source.from_dict(data)

    def test_withdrawal_and_supersession_carry_their_reason_or_reference(self) -> None:
        assert Source.from_dict(
            source_data(status="withdrawn", withdrawn_reason="Uploaded in error.")
        )
        assert Source.from_dict(source_data(status="superseded", superseded_by="SRC-002"))

    def test_a_supplier_score_is_kept_only_as_an_integer_one_to_five(self) -> None:
        data = candidate(1, 1)
        for bad in ("4", 6, 0, True, 2.0):
            data["supplier_assessment"] = {"severity": bad, "likelihood": None}
            with pytest.raises(ValidationError):
                Candidate.from_dict(data)

    def test_an_unreadable_row_must_name_its_row(self) -> None:
        with pytest.raises(ValidationError, match="row"):
            Unreadable(id="U-001", location={"table": 4}, reason="merged_cells")
        assert Unreadable(id="U-001", location={"page": 1}, reason="no_text_layer")


class TestCompleteness:
    def test_rejected_case_8_a_silently_omitted_row_is_refused(self) -> None:
        with pytest.raises(ValidationError, match="rows_seen"):
            Extraction.from_dict(
                extraction_data(
                    counts={"rows_seen": 3, "candidates": 2, "unreadable": 0}, unreadable=[]
                )
            )

    def test_a_row_counted_twice_is_refused(self) -> None:
        data = extraction_data()
        data["unreadable"][0]["location"]["row"] = 2
        with pytest.raises(ValidationError, match="more than once"):
            Extraction.from_dict(data)

    def test_a_row_outside_the_table_is_refused(self) -> None:
        data = extraction_data()
        data["unreadable"][0]["location"]["row"] = 4
        with pytest.raises(ValidationError, match="outside"):
            Extraction.from_dict(data)

    def test_recorded_counts_must_match_the_items(self) -> None:
        with pytest.raises(ValidationError, match="counts"):
            Extraction.from_dict(
                extraction_data(counts={"rows_seen": 3, "candidates": 3, "unreadable": 0})
            )

    def test_a_document_with_no_table_is_one_unreadable_item(self) -> None:
        run = Extraction.from_dict(
            extraction_data(
                counts={"rows_seen": 1, "candidates": 0, "unreadable": 1},
                candidates=[],
                unreadable=[{"id": "U-001", "location": {"page": 1}, "reason": "no_text_layer"}],
            )
        )
        assert run.rows_seen == 1

    def test_an_item_without_a_row_cannot_sit_beside_candidates(self) -> None:
        data = extraction_data()
        data["unreadable"][0] = {"id": "U-001", "location": {"page": 1}, "reason": "outside_table"}
        with pytest.raises(ValidationError):
            Extraction.from_dict(data)


class TestDecisions:
    def test_rule_13_exclusion_acknowledgement_and_revocation_need_a_reason(self) -> None:
        for item, decision in (
            ("C-002", "excluded"),
            ("U-001", "acknowledged"),
            ("C-001", "revoked"),
        ):
            with pytest.raises(ValidationError, match="reason"):
                ReviewEntry(item=item, decision=decision, opened_version=OPENED)

    def test_rule_15_either_kind_of_item_is_promoted_linked_or_left_out(self) -> None:
        for item in ("C-001", "U-001"):
            ReviewEntry(item=item, decision="promoted", hazards=["HAZ-001"], opened_version=OPENED)
            ReviewEntry(
                item=item, decision="linked", hazards=["HAZ-001", "HAZ-002"], opened_version=OPENED
            )
            ReviewEntry(item=item, decision="excluded", reason="x", opened_version=OPENED)

    def test_an_acknowledgement_already_written_is_still_only_for_an_unreadable_item(
        self,
    ) -> None:
        ReviewEntry(item="U-001", decision="acknowledged", reason="x", opened_version=OPENED)
        with pytest.raises(ValidationError):
            ReviewEntry(item="C-001", decision="acknowledged", reason="x", opened_version=OPENED)

    def test_a_promotion_or_a_link_names_its_hazards_once(self) -> None:
        with pytest.raises(ValidationError, match="names its hazards once"):
            ReviewEntry(item="C-001", decision="promoted", opened_version=OPENED)
        with pytest.raises(ValidationError, match="names its hazards once"):
            ReviewEntry(
                item="C-001",
                decision="linked",
                hazard="HAZ-001",
                hazards=["HAZ-002"],
                opened_version=OPENED,
            )
        with pytest.raises(ValidationError, match="names a hazard twice"):
            ReviewEntry(
                item="C-001",
                decision="linked",
                hazards=["HAZ-001", "HAZ-001"],
                opened_version=OPENED,
            )

    def test_an_entry_naming_one_hazard_reads_back_unchanged(self) -> None:
        # Written before rule 15, when a promotion named one `hazard`.
        data = {
            "item": "C-001",
            "decision": "promoted",
            "hazard": "HAZ-001",
            "opened_version": OPENED,
        }
        entry = ReviewEntry.from_dict(data)

        assert entry.named_hazards == ["HAZ-001"]
        assert entry.to_dict() == data

    def test_an_entry_naming_hazards_reads_back_unchanged(self) -> None:
        data = {
            "item": "U-001",
            "decision": "promoted",
            "hazards": ["HAZ-001", "HAZ-002"],
            "opened_version": OPENED,
        }
        entry = ReviewEntry.from_dict(data)

        assert entry.named_hazards == ["HAZ-001", "HAZ-002"]
        assert entry.to_dict() == data

    def test_opened_version_is_a_full_commit(self) -> None:
        with pytest.raises(ValidationError, match="opened_version"):
            ReviewEntry(
                item="C-001", decision="promoted", hazard="HAZ-001", opened_version="6f1e0c9"
            )

    def test_a_revocation_leaves_the_item_outstanding(self) -> None:
        entries = parse_reviews(
            [
                {
                    "item": "C-001",
                    "decision": "promoted",
                    "hazard": "HAZ-001",
                    "opened_version": OPENED,
                },
                {
                    "item": "C-001",
                    "decision": "revoked",
                    "reason": "Wrong row.",
                    "opened_version": OPENED,
                },
            ]
        )
        assert effective_decisions(entries) == {}


# ------------------------------------------------------------ rules 9 to 13


def problems_after(repo: SafetyFileRepository, path: str, data: Any, author: Author) -> list[str]:
    write(repo, path, data, author, "fix: an edit outside Turva")
    return repo.validate()


class TestValidation:
    def test_rule_9_an_original_in_the_repository_is_refused(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        (sourced.root / "sources/SRC-001/original.docx").write_bytes(b"PK fictional")
        git.commit_all(sourced.root, "add original", author=author)
        assert any("original.docx" in problem for problem in sourced.validate())

    def test_rejected_case_7_a_changed_checksum_is_refused(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        data = source_data()
        data["original"]["sha256"] = OTHER_SHA
        problems = problems_after(sourced, "sources/SRC-001/source.yaml", data, author)
        assert any("recorded original has changed" in problem for problem in problems)
        # The run was read from the first bytes, so it no longer matches either.
        assert any("different bytes" in problem for problem in problems)

    def test_a_status_change_keeps_the_checksum_and_validates(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        data = source_data(status="withdrawn", withdrawn_reason="Uploaded in error.")
        assert problems_after(sourced, "sources/SRC-001/source.yaml", data, author) == []

    def test_rule_10_a_run_of_other_bytes_is_refused(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        problems = problems_after(
            sourced,
            "sources/SRC-001/extractions/EXT-002.yaml",
            extraction_data(id="EXT-002", source_sha256=OTHER_SHA),
            author,
        )
        assert any("EXT-002 was read from different bytes" in problem for problem in problems)

    def test_rule_11_an_extraction_is_never_modified(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        data = extraction_data()
        data["candidates"][0]["title"] = "A quietly reworded title"
        problems = problems_after(sourced, "sources/SRC-001/extractions/EXT-001.yaml", data, author)
        assert any("never changed" in problem for problem in problems)

    def test_rule_11_an_uncommitted_edit_to_an_extraction_is_refused(
        self, sourced: SafetyFileRepository
    ) -> None:
        path = sourced.root / "sources/SRC-001/extractions/EXT-001.yaml"
        path.write_text(path.read_text(encoding="utf-8") + "\n", encoding="utf-8")
        assert any("never changed" in problem for problem in sourced.validate())

    def test_rule_11_an_earlier_decision_is_never_edited(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        problems = problems_after(
            sourced,
            "sources/SRC-001/reviews/EXT-001.yaml",
            [
                {
                    "item": "C-001",
                    "decision": "linked",
                    "hazard": "HAZ-001",
                    "opened_version": OPENED,
                }
            ],
            author,
        )
        assert any("reviews only append" in problem for problem in problems)

    def test_rule_11_appending_a_decision_is_allowed(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        entries = yaml.safe_load(
            (sourced.root / "sources/SRC-001/reviews/EXT-001.yaml").read_text(encoding="utf-8")
        )
        entries.append(
            {
                "item": "C-002",
                "decision": "excluded",
                "reason": "Not used here.",
                "opened_version": OPENED,
            }
        )
        assert (
            problems_after(sourced, "sources/SRC-001/reviews/EXT-001.yaml", entries, author) == []
        )

    def test_rule_12_a_reference_to_an_unknown_item_is_refused(
        self, sourced: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        other = replace(
            hazard,
            id="HAZ-002",
            title="A second fictional hazard",
            source=[SupplierReference(ref="SRC-001/EXT-001/C-009")],
        )
        sourced.save_hazard(other, author)
        assert "HAZ-002 references unknown SRC-001/EXT-001/C-009" in sourced.validate()

    def test_rule_12_a_reference_without_its_decision_is_refused(
        self, sourced: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        other = replace(
            hazard,
            id="HAZ-002",
            title="A second fictional hazard",
            source=[SupplierReference(ref="SRC-001/EXT-001/C-002")],
        )
        sourced.save_hazard(other, author)
        assert any("no standing decision" in problem for problem in sourced.validate())

    def test_rule_12_a_decision_naming_a_hazard_that_does_not_reference_it_is_refused(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        hazard = sourced.hazard("HAZ-001")
        sourced.save_hazard(replace(hazard, source=[]), author)
        assert any("does not reference it" in problem for problem in sourced.validate())

    def test_rule_12_a_revoked_decision_no_longer_supports_the_reference(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        entries = yaml.safe_load(
            (sourced.root / "sources/SRC-001/reviews/EXT-001.yaml").read_text(encoding="utf-8")
        )
        entries.append(
            {
                "item": "C-001",
                "decision": "revoked",
                "reason": "Wrong row.",
                "opened_version": OPENED,
            }
        )
        problems = problems_after(sourced, "sources/SRC-001/reviews/EXT-001.yaml", entries, author)
        assert any("no standing decision" in problem for problem in problems)

    def test_rule_12_an_acknowledgement_already_written_may_name_hand_transcribed_hazards(
        self, sourced: SafetyFileRepository, author: Author, hazard: Hazard
    ) -> None:
        other = replace(
            hazard,
            id="HAZ-002",
            title="A hand-transcribed fictional hazard",
            source=[SupplierReference(ref="SRC-001/EXT-001/U-001")],
        )
        sourced.save_hazard(other, author)
        entries = yaml.safe_load(
            (sourced.root / "sources/SRC-001/reviews/EXT-001.yaml").read_text(encoding="utf-8")
        )
        entries.append(
            {
                "item": "U-001",
                "decision": "acknowledged",
                "reason": "Merged row transcribed by hand.",
                "hazards": ["HAZ-002"],
                "opened_version": OPENED,
            }
        )
        assert (
            problems_after(sourced, "sources/SRC-001/reviews/EXT-001.yaml", entries, author) == []
        )

    def test_a_decision_on_an_item_the_run_does_not_hold_is_refused(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        entries = yaml.safe_load(
            (sourced.root / "sources/SRC-001/reviews/EXT-001.yaml").read_text(encoding="utf-8")
        )
        entries.append(
            {"item": "C-007", "decision": "excluded", "reason": "x", "opened_version": OPENED}
        )
        problems = problems_after(sourced, "sources/SRC-001/reviews/EXT-001.yaml", entries, author)
        assert any("C-007, which this run does not hold" in problem for problem in problems)

    def test_rule_13_an_unreasoned_withdrawal_cannot_be_read(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        problems = problems_after(
            sourced, "sources/SRC-001/source.yaml", source_data(status="withdrawn"), author
        )
        assert any("withdrawn_reason" in problem for problem in problems)

    def test_a_directory_recording_another_identity_is_refused(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        problems = problems_after(sourced, "sources/SRC-002/source.yaml", source_data(), author)
        assert any("records the id SRC-001" in problem for problem in problems)


def test_no_supplier_document_path_is_part_of_the_layout() -> None:
    """ADR 0009: the layout names no place for the document itself."""
    assert "path" not in Source.from_dict(source_data()).to_dict()["original"]
    assert not Path(__file__).with_name("original.docx").exists()


# ------------------------------------------------ found in the Phase 1 review


def unlink_hazard(repo: SafetyFileRepository) -> None:
    """Drop HAZ-001's source link on disk, to be committed with another edit."""
    hazard = repo.hazard("HAZ-001")
    path = repo.root / repo.path_for(hazard)
    frontmatter.write(path, replace(hazard, source=[]).to_frontmatter(), hazard.body)


class TestReviewFindings:
    def test_a_deleted_extraction_is_refused(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        (sourced.root / "sources/SRC-001/extractions/EXT-001.yaml").unlink()
        (sourced.root / "sources/SRC-001/reviews/EXT-001.yaml").unlink()
        unlink_hazard(sourced)
        git.commit_all(sourced.root, "remove a run", author=author)
        problems = sourced.validate()
        assert any("EXT-001.yaml has been removed" in problem for problem in problems)

    def test_a_deleted_source_is_refused(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        for path in sorted((sourced.root / "sources/SRC-001").rglob("*"), reverse=True):
            path.unlink() if path.is_file() else path.rmdir()
        (sourced.root / "sources/SRC-001").rmdir()
        unlink_hazard(sourced)
        git.commit_all(sourced.root, "remove a source", author=author)
        assert any("source.yaml has been removed" in problem for problem in sourced.validate())

    @pytest.mark.parametrize(
        "path",
        [
            "sources/original.docx",
            "sources/notes/original.pdf",
            "sources/SRC-001/extractions/original.docx",
            "sources/SRC-001/reviews/original.pdf",
        ],
    )
    def test_an_original_anywhere_under_sources_is_refused(
        self, sourced: SafetyFileRepository, author: Author, path: str
    ) -> None:
        target = sourced.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(b"PK fictional")
        git.commit_all(sourced.root, "add original", author=author)
        assert any(Path(path).name in problem for problem in sourced.validate())

    def test_decisions_about_a_run_that_does_not_exist_are_refused(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        problems = problems_after(
            sourced,
            "sources/SRC-001/reviews/EXT-009.yaml",
            [{"item": "C-001", "decision": "excluded", "reason": "x", "opened_version": OPENED}],
            author,
        )
        assert any("EXT-009.yaml" in problem for problem in problems)

    def test_an_empty_run_is_not_a_success(self) -> None:
        with pytest.raises(ValidationError, match="at least one"):
            Extraction.from_dict(
                extraction_data(
                    counts={"rows_seen": 0, "candidates": 0, "unreadable": 0},
                    candidates=[],
                    unreadable=[],
                )
            )

    def test_a_supersession_must_name_a_source_that_exists(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        data = source_data(status="superseded", superseded_by="SRC-007")
        problems = problems_after(sourced, "sources/SRC-001/source.yaml", data, author)
        assert any("SRC-007" in problem for problem in problems)

    def test_a_supplier_version_is_kept_as_written(self) -> None:
        with pytest.raises(ValidationError, match="supplier_version"):
            Source.from_dict(source_data(supplier_version=3.10))

    def test_unreadable_review_history_is_reported_not_raised(
        self, sourced: SafetyFileRepository, author: Author
    ) -> None:
        path = sourced.root / "sources/SRC-001/reviews/EXT-001.yaml"
        path.write_text("- item: [unclosed\n", encoding="utf-8")
        git.commit_all(sourced.root, "break the review file", author=author)
        assert any("EXT-001" in problem for problem in sourced.validate())

    def test_a_version_three_file_with_no_sources_yet_validates(
        self, v3: SafetyFileRepository
    ) -> None:
        assert v3.validate() == []

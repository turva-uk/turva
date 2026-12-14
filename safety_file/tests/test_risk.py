"""Tests for the derived risk matrix.

This is the module `specifications/architecture-principles.md` requires to have
complete coverage, and hazard TH-008 in SAFETY.md is the reason: a miscalculated
risk level presents a serious risk as acceptable.
"""

from __future__ import annotations

import itertools
import re
from typing import Any

import pytest

from safety_file.errors import InvalidRiskScore
from safety_file.risk import (
    LIKELIHOOD_LABELS,
    MAX_SCORE,
    MIN_SCORE,
    RISK_LEVEL_LABELS,
    SEVERITY_LABELS,
    derive_risk_level,
    requires_elimination,
    risk_level_label,
)

from .conftest import TEMPLATE_DIR

#: The matrix a Clinical Safety Officer decided to keep on 14 December 2026
#: (GitHub #65, TH-008 in SAFETY.md). Rows are likelihood 1-5, columns are
#: severity 1-5. Written out here, never read from `safety_file/risk.py`, so
#: an edit to the code's table cannot also edit the test's.
DECIDED_MATRIX: tuple[tuple[int, ...], ...] = (
    (1, 1, 2, 2, 3),
    (1, 2, 3, 3, 4),
    (2, 3, 3, 4, 5),
    (2, 3, 4, 4, 5),
    (3, 4, 4, 5, 5),
)

#: NHS Digital's example matrix, typed from Table 9 of the DCB0160
#: implementation guidance, version 4.2, 2 May 2018, PDF page 35, SHA-256
#: 4e2cff49e717e9344d7922fce4b47faaa47f80691663f84bab6733f6ac28462b. Rows are
#: likelihood 1-5 (Very low to Very high), columns severity 1-5 (Minor to
#: Catastrophic): the PDF prints Very high at the top.
NHS_TABLE_9: tuple[tuple[int, ...], ...] = (
    (1, 1, 2, 2, 3),
    (1, 2, 2, 3, 4),
    (2, 2, 3, 3, 4),
    (2, 3, 3, 4, 5),
    (3, 4, 4, 5, 5),
)

#: The (likelihood, severity) cells where Turva is one level stricter than
#: Table 9, by the decision of 14 December 2026.
STRICTER_THAN_TABLE_9: frozenset[tuple[int, int]] = frozenset(
    {(2, 3), (3, 2), (3, 4), (3, 5), (4, 3)}
)

ALL_CELLS = list(itertools.product(range(1, 6), repeat=2))


class TestDecidedMatrix:
    """Every cell of the matrix a Clinical Safety Officer decided to keep.

    If a change to the matrix breaks one of these, that change needs a
    Clinical Safety Officer's decision, recorded under TH-008, not a test
    update.
    """

    @pytest.mark.parametrize(("likelihood", "severity"), ALL_CELLS)
    def test_cell_is_the_decided_level(self, likelihood: int, severity: int) -> None:
        expected = DECIDED_MATRIX[likelihood - 1][severity - 1]

        assert derive_risk_level(severity=severity, likelihood=likelihood) == expected


class TestAgainstNhsTable9:
    """Turva's matrix against NHS Digital's published example, cell by cell.

    The example is an independent source, so this catches an edit to the
    decided table as well as to the code: Turva matches Table 9 everywhere
    except the five cells the decision names, where it is exactly one level
    higher, never lower.
    """

    @pytest.mark.parametrize(("likelihood", "severity"), ALL_CELLS)
    def test_cell_matches_table_9_or_is_one_level_stricter(
        self, likelihood: int, severity: int
    ) -> None:
        published = NHS_TABLE_9[likelihood - 1][severity - 1]
        turva = derive_risk_level(severity=severity, likelihood=likelihood)

        if (likelihood, severity) in STRICTER_THAN_TABLE_9:
            assert turva == published + 1, f"L{likelihood}/S{severity}"
        else:
            assert turva == published, f"L{likelihood}/S{severity}"

    def test_five_cells_differ(self) -> None:
        assert len(STRICTER_THAN_TABLE_9) == 5


class TestTemplateMatrix:
    """The matrix printed in a new safety file's risk management plan.

    The plan says risk levels are derived "using the matrix in this plan", so
    the table it prints must be the one the code uses, cell by cell.
    """

    def test_template_table_is_the_matrix_turva_uses(self) -> None:
        plan = (TEMPLATE_DIR / "docs" / "clinical-risk-management-plan.md").read_text(
            encoding="utf-8"
        )
        section = plan.split("### Risk matrix", 1)[1].split("\n#", 1)[0]
        rows = [
            [cell.strip() for cell in line.strip().strip("|").split("|")]
            for line in section.splitlines()
            if line.startswith("|")
        ]
        header, body = rows[0], rows[2:]
        severity_by_label = {label: score for score, label in SEVERITY_LABELS.items()}
        likelihood_by_label = {label: score for score, label in LIKELIHOOD_LABELS.items()}
        severities = [severity_by_label[label] for label in header[1:]]

        seen: set[tuple[int, int]] = set()
        for row in body:
            likelihood = likelihood_by_label[row[0]]
            for severity, cell in zip(severities, row[1:], strict=True):
                assert re.fullmatch(r"[1-5]", cell), f"L{likelihood}/S{severity}: {cell!r}"
                assert int(cell) == derive_risk_level(severity=severity, likelihood=likelihood), (
                    f"L{likelihood}/S{severity}"
                )
                seen.add((likelihood, severity))

        assert seen == set(ALL_CELLS)


class TestWorkedExamples:
    """Turva's own two worked examples, from the archived VMPT specification.

    They are Turva's, not NHS Digital's: the first is one of the five cells
    where Turva is stricter than Table 9.
    """

    def test_major_severity_medium_likelihood_requires_elimination(self) -> None:
        # vmpt.md: "Severity: 4 ... Likelihood: 3 ... Risk Level: 4
        # (Mandatory risk elimination)"
        assert derive_risk_level(severity=4, likelihood=3) == 4

    def test_major_severity_very_low_likelihood_is_acceptable_with_justification(self) -> None:
        # vmpt.md: "Severity: 4 (Major - unchanged) ... Likelihood: 1
        # (Very low - controlled by design) ... Risk Level: 2"
        assert derive_risk_level(severity=4, likelihood=1) == 2


class TestMatrixShape:
    def test_every_valid_combination_yields_a_level_in_range(self) -> None:
        for severity, likelihood in itertools.product(range(1, 6), repeat=2):
            level = derive_risk_level(severity=severity, likelihood=likelihood)
            assert 1 <= level <= 5, f"S{severity} L{likelihood} gave {level}"

    def test_severity_outweighs_likelihood(self) -> None:
        """The matrix is deliberately asymmetric: severity dominates.

        Swapping severity and likelihood does *not* give the same answer. Where
        they differ, the combination with the higher severity is rated at least
        as risky as the one with the higher likelihood - for example S5 L3
        derives 5 while S3 L5 derives 4.

        This is a clinical judgement, not an accident: a hazard that could kill
        several people occasionally warrants more attention than one that
        inconveniences someone every time. An earlier version of this test
        asserted symmetry, which was an assumption about the matrix rather than
        a property of it, and it was wrong.
        """
        for severity, likelihood in itertools.product(range(1, 6), repeat=2):
            if severity <= likelihood:
                continue
            severity_dominant = derive_risk_level(severity=severity, likelihood=likelihood)
            likelihood_dominant = derive_risk_level(severity=likelihood, likelihood=severity)
            assert severity_dominant >= likelihood_dominant, (
                f"S{severity} L{likelihood} derived {severity_dominant}, but "
                f"S{likelihood} L{severity} derived {likelihood_dominant}; "
                "severity should never count for less than likelihood"
            )

    def test_risk_is_monotonic_in_severity(self) -> None:
        """Holding likelihood fixed, more severe is never less risky."""
        for likelihood in range(1, 6):
            levels = [
                derive_risk_level(severity=severity, likelihood=likelihood)
                for severity in range(1, 6)
            ]
            assert levels == sorted(levels), f"L{likelihood}: {levels}"

    def test_risk_is_monotonic_in_likelihood(self) -> None:
        """Holding severity fixed, more likely is never less risky."""
        for severity in range(1, 6):
            levels = [
                derive_risk_level(severity=severity, likelihood=likelihood)
                for likelihood in range(1, 6)
            ]
            assert levels == sorted(levels), f"S{severity}: {levels}"

    def test_corners(self) -> None:
        assert derive_risk_level(severity=1, likelihood=1) == 1
        assert derive_risk_level(severity=5, likelihood=5) == 5

    def test_catastrophic_harm_is_never_merely_acceptable(self) -> None:
        """Severity 5 never derives risk level 1, at any likelihood.

        A clinical judgement worth protecting: multiple deaths should never be
        presented as requiring no further action, however unlikely.
        """
        for likelihood in range(1, 6):
            assert derive_risk_level(severity=5, likelihood=likelihood) > 1


class TestValidation:
    @pytest.mark.parametrize("bad", [0, 6, -1, 100])
    def test_out_of_range_scores_are_rejected(self, bad: int) -> None:
        with pytest.raises(InvalidRiskScore):
            derive_risk_level(severity=bad, likelihood=3)
        with pytest.raises(InvalidRiskScore):
            derive_risk_level(severity=3, likelihood=bad)

    @pytest.mark.parametrize("bad", ["4", 4.0, None, [4], {"severity": 4}])
    def test_non_integer_scores_are_rejected_not_coerced(self, bad: Any) -> None:
        """A severity of "4" is a data-quality problem, not a 4.

        Coercing it would hide whatever upstream bug produced a string, and the
        same leniency would accept 4.9 as 4.
        """
        # Any deliberately crosses the integer API to test runtime rejection.
        with pytest.raises(InvalidRiskScore):
            derive_risk_level(severity=bad, likelihood=3)

    def test_booleans_are_rejected_despite_being_ints(self) -> None:
        """True == 1 in Python, so bool needs an explicit guard."""
        with pytest.raises(InvalidRiskScore):
            derive_risk_level(severity=True, likelihood=3)

    def test_error_message_names_the_offending_field(self) -> None:
        with pytest.raises(InvalidRiskScore, match="likelihood"):
            derive_risk_level(severity=3, likelihood=9)

    def test_scale_bounds_are_what_the_specification_says(self) -> None:
        assert (MIN_SCORE, MAX_SCORE) == (1, 5)


class TestLabels:
    def test_every_level_has_a_label(self) -> None:
        for level in range(1, 6):
            assert risk_level_label(level)
        assert set(RISK_LEVEL_LABELS) == {1, 2, 3, 4, 5}

    def test_unknown_level_is_rejected(self) -> None:
        with pytest.raises(InvalidRiskScore):
            risk_level_label(7)


class TestGoLiveGate:
    @pytest.mark.parametrize(
        ("level", "blocks"),
        [(1, False), (2, False), (3, False), (4, True), (5, True)],
    )
    def test_levels_four_and_five_block_go_live(self, level: int, blocks: bool) -> None:
        assert requires_elimination(level) is blocks

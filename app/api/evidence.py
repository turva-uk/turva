"""Member evidence: a member submits it, and a CSO on the team verifies or returns it (ADR 0018).

Each route makes its own authorisation decision. A route that refuses
someone who cannot see the file answers 404, so it never says the file
exists; someone who can read the file but may not act gets 403.
"""

from __future__ import annotations

from typing import Literal

from django.core.exceptions import PermissionDenied
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response

from app.api.member_lists import submissions_of
from app.api.serializers import StrictWriteSerializer
from app.api.views import RepositoryView
from app.safetyfiles.access import can_give_mitigation, can_read, member_mitigations
from app.safetyfiles.evidence import return_evidence, submit_evidence, verify_evidence
from app.safetyfiles.models import SafetyFile
from safety_file.errors import ValidationError

HEAD = r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$"


class SubmitSerializer(StrictWriteSerializer):
    # Shown as typed, so nothing is trimmed here; the record refuses a
    # statement or a reference that is only spaces.
    statement = serializers.CharField(max_length=20000, trim_whitespace=False)
    references = serializers.ListField(
        child=serializers.CharField(max_length=1000, trim_whitespace=False),
        allow_empty=True,
    )
    expected_head = serializers.RegexField(HEAD)


class VerifySerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(HEAD)


class ReturnSerializer(StrictWriteSerializer):
    reason = serializers.CharField(max_length=2000)
    expected_head = serializers.RegexField(HEAD)


def _refused(exc: ValidationError) -> Response:
    return Response({"non_field_errors": [str(exc)]}, status=400)


class MitigationEvidenceView(RepositoryView):
    """A member submits evidence for a mitigation delegated to them.

    The service checks the delegation inside the file's locks, and answers
    as not found to anyone without a live one, an administrator or a CSO
    included.
    """

    def post(self, request: Request, slug: str, mitigation_id: str) -> Response:
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        repository = safety_file.repository()
        # Before the body is read, so a refusal never differs from a file
        # that does not exist. The service checks again inside the locks.
        with repository.snapshot():
            if mitigation_id not in member_mitigations(
                repository.team(), repository.delegations(), request.user
            ):
                raise Http404

        serializer = SubmitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data

        try:
            sent, record, head = submit_evidence(
                safety_file,
                request.user,
                mitigation_id=mitigation_id,
                statement=values["statement"],
                references=list(values["references"]),
                expected_head=values["expected_head"],
            )
        except ValidationError as exc:
            return _refused(exc)

        with repository.snapshot():
            team, delegations = repository.team(), repository.delegations()

        return Response(
            {
                "id": sent.id,
                "submissions": submissions_of(
                    team, delegations, record, mitigation_id, can_decide=False
                ),
                "head_sha": head,
            },
            status=201,
        )


class EvidenceDecisionView(RepositoryView):
    """A CSO on the file's team verifies or returns one waiting submission."""

    outcome: Literal["verify", "return"] = "verify"

    def post(self, request: Request, slug: str, mitigation_id: str, submission_id) -> Response:
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        repository = safety_file.repository()
        with repository.snapshot():
            team = repository.team()
            if team is None or not can_give_mitigation(team, request.user):
                if can_read(safety_file, request.user, repository):
                    raise PermissionDenied(
                        "Only a CSO named on this file's clinical safety team may verify or return evidence."
                    )
                raise Http404

        serializer = (VerifySerializer if self.outcome == "verify" else ReturnSerializer)(
            data=request.data
        )
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data

        try:
            if self.outcome == "verify":
                _, record, head = verify_evidence(
                    safety_file,
                    request.user,
                    mitigation_id=mitigation_id,
                    submission_id=str(submission_id),
                    expected_head=values["expected_head"],
                )
            else:
                _, record, head = return_evidence(
                    safety_file,
                    request.user,
                    mitigation_id=mitigation_id,
                    submission_id=str(submission_id),
                    reason=values["reason"],
                    expected_head=values["expected_head"],
                )
        except ValidationError as exc:
            return _refused(exc)

        with repository.snapshot():
            team, delegations = repository.team(), repository.delegations()

        return Response(
            {
                "submissions": submissions_of(
                    team, delegations, record, mitigation_id, can_decide=True
                ),
                "head_sha": head,
            }
        )

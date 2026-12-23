"""The workshop route: `/api/v1/safety-files/{slug}/workshops/` (ADR 0018).

`GET` serves the workshop card on the safety file's page to anyone who may
read the file. `POST` records a workshop, for the accountable CSO only.
"""

from __future__ import annotations

from typing import Any

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response

from app.api.confidentiality import HEAD
from app.api.permissions import visible_file
from app.api.serializers import StrictWriteSerializer
from app.api.views import RepositoryView
from app.safetyfiles.access import can_record_workshop, read_evidence
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.workshops import record_workshop
from safety_file.errors import ValidationError
from safety_file.workshops import Workshop, Workshops


class WorkshopSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(HEAD)
    held_on = serializers.DateField()
    next_due_by = serializers.DateField(allow_null=True, required=False, default=None)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["held_on"] > timezone.localdate():
            raise serializers.ValidationError(
                {"held_on": ["A workshop can only be recorded once it has been held."]}
            )
        if attrs["next_due_by"] is not None and attrs["next_due_by"] <= attrs["held_on"]:
            raise serializers.ValidationError(
                {"next_due_by": ["The next workshop must be due after the date this one was held."]}
            )

        return attrs


def _workshop(value: Workshop) -> dict[str, Any]:
    """One workshop as the page shows it: the dates, and who recorded it by name."""
    return {
        "held_on": value.held_on.isoformat(),
        "next_due_by": value.next_due_by.isoformat() if value.next_due_by else None,
        "recorded_by_name": value.recorded_by.name,
        "recorded_at": value.recorded_at,
    }


def _record(workshops: Workshops) -> dict[str, Any]:
    latest = workshops.latest

    return {
        "latest": _workshop(latest) if latest else None,
        "workshops": [_workshop(value) for value in workshops.workshops],
    }


class WorkshopsView(RepositoryView):
    def get(self, request: Request, slug: str) -> Response:
        """The workshops recorded, and whether this person may record one."""
        safety_file = get_object_or_404(SafetyFile, slug=slug)

        with read_evidence(safety_file, request.user) as repository:
            body = {
                **_record(repository.workshops()),
                "can_record": can_record_workshop(safety_file, request.user, repository),
                "head_sha": repository.head_sha,
            }

        return Response(body)

    def post(self, request: Request, slug: str) -> Response:
        safety_file = visible_file(request.user, slug)
        serializer = WorkshopSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data

        try:
            workshops, head = record_workshop(
                safety_file,
                request.user,
                held_on=values["held_on"],
                next_due_by=values["next_due_by"],
                expected_head=values["expected_head"],
            )
        except ValidationError as exc:
            return Response({"non_field_errors": [str(exc)]}, status=400)

        return Response({**_record(workshops), "can_record": True, "head_sha": head})

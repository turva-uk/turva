"""The NDA setting route: `/api/v1/safety-files/{slug}/confidentiality/` (ADR 0011).

`GET` serves the safety file settings page; `POST` changes the setting.
"""

from __future__ import annotations

from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response

from app.api.permissions import visible_file
from app.api.serializers import StrictWriteSerializer
from app.api.views import RepositoryView
from app.safetyfiles.access import (
    can_manage_team,
    can_read,
    can_set_confidentiality,
)
from app.safetyfiles.confidentiality import set_confidentiality
from app.safetyfiles.models import SafetyFile
from safety_file.errors import ValidationError

HEAD = r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$"


class ConfidentialitySerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(HEAD)
    under_nda = serializers.BooleanField()
    #: Why the setting is turned off. Not needed to turn it on.
    reason = serializers.CharField(max_length=2000, allow_blank=True, required=False, default="")


class ConfidentialityView(RepositoryView):
    def get(self, request: Request, slug: str) -> Response:
        """Whether the file is under an NDA, and whether this person may change it."""
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        repository = safety_file.repository()

        with repository.snapshot():
            # As the file team page: whoever may read the file, or manage its
            # team, may see the setting. Only a named CSO may change it.
            may_see = can_read(safety_file, request.user, repository) or can_manage_team(
                safety_file, request.user, repository
            )
            if not may_see:
                raise Http404
            settings = {
                "file_name": safety_file.name,
                "slug": safety_file.slug,
                # Only a file with a team may be marked (ADR 0011).
                "has_team": repository.team() is not None,
                "under_nda": repository.under_nda,
                # A CSO named on the team, never an administrator.
                "can_set_nda": can_set_confidentiality(safety_file, request.user, repository),
                "head_sha": repository.head_sha,
            }

        return Response(settings)

    def post(self, request: Request, slug: str) -> Response:
        safety_file = visible_file(request.user, slug)
        serializer = ConfidentialitySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data

        try:
            under_nda, head = set_confidentiality(
                safety_file,
                request.user,
                under_nda=values["under_nda"],
                reason=values["reason"],
                expected_head=values["expected_head"],
            )
        except ValidationError as exc:
            return Response({"non_field_errors": [str(exc)]}, status=400)

        return Response({"under_nda": under_nda, "head_sha": head})

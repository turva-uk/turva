"""The NDA setting route: `POST /api/v1/safety-files/{slug}/confidentiality/` (ADR 0011)."""

from __future__ import annotations

from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response

from app.api.serializers import StrictWriteSerializer
from app.api.views import RepositoryView
from app.safetyfiles.access import visible_to
from app.safetyfiles.confidentiality import set_confidentiality
from safety_file.errors import ValidationError

HEAD = r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$"


class ConfidentialitySerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(HEAD)
    under_nda = serializers.BooleanField()
    #: Why the setting is turned off. Not needed to turn it on.
    reason = serializers.CharField(max_length=2000, allow_blank=True, required=False, default="")


class ConfidentialityView(RepositoryView):
    def post(self, request: Request, slug: str) -> Response:
        safety_file = get_object_or_404(visible_to(request.user), slug=slug)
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

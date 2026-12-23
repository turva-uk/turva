"""The workshop routes, under `/api/v1/safety-files/{slug}/workshops/` (ADR 0019).

`GET` serves the workshop card and the Workshops page to anyone who may
read the file. `POST` records a workshop, with its minutes if given, for
the accountable CSO only.
`{number}/minutes/` reads one workshop's minutes for anyone who may read
the file, and saves them for anyone who may edit it.
"""

from __future__ import annotations

from datetime import date
from typing import Any

from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response

from app.api.confidentiality import HEAD
from app.api.permissions import visible_file
from app.api.serializers import (
    SafetyDocumentWriteSerializer,
    StrictWriteSerializer,
    narrative_parts,
)
from app.api.views import RepositoryView
from app.safetyfiles.access import can_edit, can_record_workshop, read_evidence
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.workshops import (
    attendee_names,
    editing_minutes,
    minutes_reading,
    new_minutes_editing,
    record_workshop,
    save_workshop_minutes,
)
from safety_file.errors import ValidationError
from safety_file.repository import SafetyFileRepository
from safety_file.workshops import (
    ATTENDEE_LIMIT,
    ATTENDEES_LIMIT,
    REASON_OTHER_LIMIT,
    REASONS,
    TITLE_LIMIT,
    Workshop,
    Workshops,
)


class WorkshopSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(HEAD)
    held_on = serializers.DateField()
    next_due_by = serializers.DateField(allow_null=True, required=False, default=None)
    title = serializers.CharField(
        max_length=TITLE_LIMIT, allow_null=True, required=False, default=None
    )
    reason = serializers.ChoiceField(choices=REASONS, allow_null=True, required=False, default=None)
    reason_other = serializers.CharField(
        max_length=REASON_OTHER_LIMIT, allow_null=True, required=False, default=None
    )
    attendees = serializers.ListField(
        child=serializers.CharField(max_length=ATTENDEE_LIMIT),
        max_length=ATTENDEES_LIMIT,
        required=False,
        default=list,
    )
    # The minutes, part by part, as a document's save sends them. Left out
    # or empty, none are written.
    minutes = narrative_parts()

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["reason"] == "other" and not attrs["reason_other"]:
            raise serializers.ValidationError(
                {"reason_other": ["Say what the reason was, or choose another."]}
            )
        if attrs["reason"] != "other" and attrs["reason_other"] is not None:
            raise serializers.ValidationError(
                {"reason_other": ["Give the reason in words only when the reason is Other."]}
            )
        if len(set(attrs["attendees"])) != len(attrs["attendees"]):
            raise serializers.ValidationError({"attendees": ["Name each attendee once."]})
        if attrs["held_on"] > timezone.localdate():
            raise serializers.ValidationError(
                {"held_on": ["A workshop can only be recorded once it has been held."]}
            )
        if attrs["next_due_by"] is not None and attrs["next_due_by"] <= attrs["held_on"]:
            raise serializers.ValidationError(
                {"next_due_by": ["The next workshop must be due after the date this one was held."]}
            )
        # A next workshop is due at most 2 years after this one, so a mistyped
        # year, such as 2062 for 2026, cannot stop the reminders for decades.
        # The API and the form check it, but not the storage layer, so an
        # entry already committed with a longer gap stays readable. Years
        # count by the calendar: from 29 February, the latest is 28 February.
        held_on: date = attrs["held_on"]
        try:
            latest_due_by = held_on.replace(year=held_on.year + 2)
        except ValueError:
            latest_due_by = held_on.replace(year=held_on.year + 2, day=28)
        if attrs["next_due_by"] is not None and attrs["next_due_by"] > latest_due_by:
            raise serializers.ValidationError(
                {
                    "next_due_by": [
                        "The next workshop must be due within 2 years of the date this one was held."
                    ]
                }
            )

        return attrs


def _workshop(value: Workshop, number: int, has_minutes: bool) -> dict[str, Any]:
    """One workshop as the pages show it: its number, details, and who recorded it by name."""
    return {
        "number": number,
        "held_on": value.held_on.isoformat(),
        "next_due_by": value.next_due_by.isoformat() if value.next_due_by else None,
        "title": value.title,
        "reason": value.reason,
        "reason_other": value.reason_other,
        "attendees": list(value.attendees),
        "has_minutes": has_minutes,
        "recorded_by_name": value.recorded_by.name,
        "recorded_at": value.recorded_at,
    }


def _record(workshops: Workshops, repository: SafetyFileRepository) -> dict[str, Any]:
    shown = [
        _workshop(value, number, repository.workshop_minutes(number) is not None)
        for number, value in enumerate(workshops.workshops, start=1)
    ]

    return {"latest": shown[-1] if shown else None, "workshops": shown}


class WorkshopsView(RepositoryView):
    def get(self, request: Request, slug: str) -> Response:
        """The workshops recorded, and whether this person may record one."""
        safety_file = get_object_or_404(SafetyFile, slug=slug)

        with read_evidence(safety_file, request.user) as repository:
            may_record = can_record_workshop(safety_file, request.user, repository)
            body = {
                **_record(repository.workshops(), repository),
                "can_record": may_record,
                # Members' names go only to the person who records, for the
                # attendee field: a reader is never shown who is a member.
                "attendee_names": attendee_names(repository) if may_record else [],
                # The parts a new workshop's minutes open on, for the record
                # page's editor, only to the person who records.
                "new_minutes": new_minutes_editing(repository) if may_record else None,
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
                title=values["title"],
                reason=values["reason"],
                reason_other=values["reason_other"],
                attendees=tuple(values["attendees"]),
                minutes=values.get("minutes", ()),
            )
        except ValidationError as exc:
            return Response({"non_field_errors": [str(exc)]}, status=400)

        with read_evidence(safety_file, request.user) as repository:
            body = {
                **_record(workshops, repository),
                "can_record": True,
                "attendee_names": attendee_names(repository),
                "new_minutes": new_minutes_editing(repository),
                "head_sha": head,
            }

        return Response(body)


class WorkshopMinutesView(RepositoryView):
    def get(self, request: Request, slug: str, number: int) -> Response:
        """One workshop and its minutes, and whether this person may write them."""
        safety_file = visible_file(request.user, slug)

        return Response(_minutes_response(safety_file, request, number))

    def put(self, request: Request, slug: str, number: int) -> Response:
        """Save one workshop's minutes, part by part, against the version the person opened."""
        safety_file = visible_file(request.user, slug)
        serializer = SafetyDocumentWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with read_evidence(safety_file, request.user) as repository:
            if not 1 <= number <= len(repository.workshops().workshops):
                raise Http404

        try:
            save_workshop_minutes(
                safety_file,
                request.user,
                number=number,
                entries=serializer.validated_data["entries"],
                expected_head=serializer.validated_data["expected_head"],
            )
        except ValidationError as exc:
            return Response({"non_field_errors": [str(exc)]}, status=400)

        return Response(_minutes_response(safety_file, request, number))


def _minutes_response(safety_file: SafetyFile, request: Request, number: int) -> dict[str, Any]:
    """The workshop numbered `number`, its minutes, and the version they were read at.

    The minutes come as the page draws them, `reading`, for anyone who may
    read the file, or None when none are written; and, only for an editor,
    as the parts the editor opens, `editing`, since a part holds the source.

    Raises:
        Http404: No workshop has that number, or the person may not read the file.
    """
    with read_evidence(safety_file, request.user) as repository:
        workshops = repository.workshops().workshops
        if not 1 <= number <= len(workshops):
            raise Http404
        reading = minutes_reading(repository, number)
        editor = can_edit(safety_file, request.user, repository)

        return {
            # The file's name, for the page's trail in the side bar.
            "safety_file": {"name": safety_file.name, "slug": safety_file.slug},
            "workshop": _workshop(workshops[number - 1], number, reading is not None),
            "reading": reading,
            "editing": editing_minutes(repository, number) if editor else None,
            "can_edit": editor,
            "head_sha": repository.head_sha,
        }

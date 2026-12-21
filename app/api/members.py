"""Mitigation members: delegating, removing access and a member's own read (ADRs 0015 and 0016).

A member reaches a mitigation only through `member_mitigations`, never
through the whole-file checks, so each route here makes its own decision.
A route that refuses someone who cannot see the file answers 404, so it
never says the file exists.
"""

from __future__ import annotations

from django.core.exceptions import PermissionDenied
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response

from app.api.member_lists import delegations_of, working_on
from app.api.serializers import MitigationSerializer, StrictWriteSerializer
from app.api.views import RepositoryView
from app.organisations.models import Membership
from app.safetyfiles.access import (
    can_give_mitigation,
    can_read,
    can_take_back_mitigation,
    current_actor,
    member_mitigations,
)
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.teams import give_mitigation, take_back_mitigation
from safety_file.errors import SafetyFileError, ValidationError

HEAD = r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$"


class GiveSerializer(StrictWriteSerializer):
    membership_id = serializers.UUIDField()
    reason = serializers.CharField(max_length=2000)
    expected_head = serializers.RegexField(HEAD)


class TakeBackSerializer(StrictWriteSerializer):
    reason = serializers.CharField(max_length=2000)
    expected_head = serializers.RegexField(HEAD)


def _refused(exc: ValidationError) -> Response:
    return Response({"non_field_errors": [str(exc)]}, status=400)


class MitigationMembersView(RepositoryView):
    """Give one mitigation to a member. Only a CSO named on the file's team."""

    def post(self, request: Request, slug: str, mitigation_id: str) -> Response:
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        repository = safety_file.repository()
        with repository.snapshot():
            team = repository.team()
            if team is None or not can_give_mitigation(team, request.user):
                if team is not None and can_take_back_mitigation(team, request.user):
                    raise PermissionDenied(
                        "Only a CSO named on this file's clinical safety team may give a mitigation."
                    )
                raise Http404

        serializer = GiveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        try:
            team, delegations, head = give_mitigation(
                safety_file,
                request.user,
                membership_id=str(values["membership_id"]),
                mitigation_id=mitigation_id,
                ask=values["reason"],
                expected_head=values["expected_head"],
            )
        except ValidationError as exc:
            return _refused(exc)

        return Response(
            {
                "members": working_on(team, delegations, mitigation_id),
                "delegations": delegations_of(team, delegations, mitigation_id),
                "head_sha": head,
            }
        )


class MitigationMemberView(RepositoryView):
    """Take one mitigation back from a member. A CSO on the team, or an administrator.

    The answer holds no part of the mitigation, since an administrator who
    takes one back has no right to read it.
    """

    def post(self, request: Request, slug: str, mitigation_id: str, membership_id) -> Response:
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        repository = safety_file.repository()
        with repository.snapshot():
            team = repository.team()
            if team is None or not can_take_back_mitigation(team, request.user):
                if can_read(safety_file, request.user, repository):
                    raise PermissionDenied(
                        "Only a CSO named on this file's clinical safety team, or an administrator of its organisation, may take a mitigation back."
                    )
                raise Http404

        serializer = TakeBackSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        try:
            _, _, head = take_back_mitigation(
                safety_file,
                request.user,
                membership_id=str(membership_id),
                mitigation_id=mitigation_id,
                reason=values["reason"],
                expected_head=values["expected_head"],
            )
        except ValidationError as exc:
            return _refused(exc)

        return Response({"head_sha": head})


class MemberMitigationView(RepositoryView):
    """A member's read of one mitigation they were given, and nothing else.

    No hazards, no history and no other record: the file's name and slug
    for the page's trail, the mitigation and the version read.
    """

    def get(self, request: Request, slug: str, mitigation_id: str) -> Response:
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        repository = safety_file.repository()
        with repository.snapshot():
            if mitigation_id not in member_mitigations(
                repository.team(), repository.delegations(), request.user
            ):
                raise Http404
            mitigation = next(
                (value for value in repository.mitigations() if value.id == mitigation_id), None
            )
            if mitigation is None:
                raise Http404

            return Response(
                {
                    "safety_file": {"name": safety_file.name, "slug": safety_file.slug},
                    "mitigation": MitigationSerializer(mitigation).data,
                    "head_sha": repository.head_sha,
                }
            )


class MitigationsGivenToMeView(RepositoryView):
    """Every mitigation the signed-in person has been given, for the inbox."""

    def get(self, request: Request) -> Response:
        current = current_actor(request.user)
        if current is None:
            return Response({"mitigations": []})
        organisations = Membership.objects.filter(user=current, active=True).values(
            "organisation_id"
        )
        given = []

        # The index only narrows which files to open (ADR 0016). Each file
        # still decides: a stale row grants nothing, and a missing one only
        # leaves the delegation out until the index is rebuilt.
        candidates = SafetyFile.objects.filter(
            team_managed=True,
            organisation_unit_id__in=organisations,
            indexed_delegations__user_id=current.pk,
            indexed_delegations__active=True,
        ).distinct()

        for safety_file in candidates.order_by("name"):
            try:
                repository = safety_file.repository()
                with repository.snapshot():
                    held = member_mitigations(repository.team(), repository.delegations(), current)
                    given.extend(
                        {
                            "slug": safety_file.slug,
                            "file_name": safety_file.name,
                            "mitigation_id": mitigation.id,
                            "title": mitigation.title,
                            "status": mitigation.status,
                        }
                        for mitigation in repository.mitigations()
                        if mitigation.id in held
                    )
            except SafetyFileError, OSError:
                # An unreadable file cannot establish a grant. An operator
                # inspects it; the inbox lists what it can prove.
                continue

        return Response({"mitigations": given})

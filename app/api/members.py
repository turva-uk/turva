"""Mitigation members: delegating, removing access and a member's own read (ADRs 0015 and 0016).

A member reaches a mitigation only through `member_mitigations`, never
through the whole-file checks, so each route here makes its own decision.
A route that refuses someone who cannot see the file answers 404, so it
never says the file exists.
"""

from __future__ import annotations

from dataclasses import asdict

from django.core.exceptions import PermissionDenied
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response

from app.api.member_lists import delegations_of, submissions_of
from app.api.serializers import MitigationSerializer, StrictWriteSerializer
from app.api.views import RepositoryView
from app.safetyfiles.access import (
    can_give_mitigation,
    can_read,
    can_take_back_mitigation,
    member_mitigations,
)
from app.safetyfiles.inbox import mark_seen, mitigations_given_to, own_active_delegations
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.teams import give_mitigation, take_back_mitigation
from safety_file.errors import ValidationError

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
    for the page's trail, the mitigation, what the member was asked to do
    and the version read. The ask is the member's own active delegation's,
    read after the same check, so nobody else's ask and nothing from a
    removed delegation is ever sent.
    """

    def get(self, request: Request, slug: str, mitigation_id: str) -> Response:
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        repository = safety_file.repository()
        with repository.snapshot():
            delegations = repository.delegations()
            if mitigation_id not in member_mitigations(
                repository.team(), delegations, request.user
            ):
                raise Http404
            own = own_active_delegations(delegations, str(request.user.pk)).get(mitigation_id)
            mitigation = next(
                (value for value in repository.mitigations() if value.id == mitigation_id), None
            )
            if mitigation is None:
                raise Http404

            return Response(
                {
                    "safety_file": {"name": safety_file.name, "slug": safety_file.slug},
                    "mitigation": MitigationSerializer(mitigation).data,
                    "ask": own.ask if own is not None else "",
                    # Every submission on this mitigation, from each member
                    # working on it (ADR 0018), and nothing else of the file.
                    "submissions": submissions_of(
                        repository.team(),
                        delegations,
                        repository.evidence(),
                        mitigation_id,
                        can_decide=False,
                    ),
                    "head_sha": repository.head_sha,
                }
            )


class MemberMitigationSeenView(RepositoryView):
    """The member has opened their mitigation, so its delegation is no longer new.

    The same decision as the member's read: anyone else, including a
    member whose access was removed, is answered 404, so it never says the
    file exists. A POST rather than a side effect of the read, so CSRF
    protects it and reading a page never changes anything.
    """

    def post(self, request: Request, slug: str, mitigation_id: str) -> Response:
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        if not mark_seen(safety_file, request.user, mitigation_id):
            raise Http404

        return Response(status=204)


class MitigationsGivenToMeView(RepositoryView):
    """Every mitigation the signed-in person has been given, for the inbox, new ones first."""

    def get(self, request: Request) -> Response:
        return Response(
            {"mitigations": [asdict(item) for item in mitigations_given_to(request.user)]}
        )

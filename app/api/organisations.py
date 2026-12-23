"""Organisation administration has its own surface, never an evidence back door."""

from datetime import datetime

from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied as Refused
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from app.api.member_lists import is_current
from app.api.permissions import IsVerified, PrivateAPIView
from app.api.serializers import StrictWriteSerializer
from app.api.views import RepositoryView, csrf_protected
from app.organisations.models import Invitation, Membership, Organisation
from app.organisations.services import (
    OrganisationConflict,
    accept_invitation,
    accept_waiting_invitation,
    add_organisation,
    administrator,
    can_rename,
    checked_organisation_name,
    current_operator,
    invite_administrator,
    invite_member,
    is_operator,
    preview_invitation,
    rename_organisation,
    rename_refusal,
    revoke_invitation,
    update_membership,
    update_standards,
    waiting_invitations,
    withdraw_administrator_invitation,
)
from app.safetyfiles.access import can_manage_team, can_read, can_take_back_mitigation
from app.safetyfiles.models import STANDARD_CHOICES, SafetyFile
from app.safetyfiles.teams import save_file_team
from safety_file.errors import SafetyFileError, ValidationError


def member_data(member):
    user = member.user
    return {
        "id": str(member.pk),
        "user_id": str(user.pk),
        "email": user.email,
        "name": user.get_full_name() or user.email,
        "active": member.active,
        "is_administrator": member.is_administrator,
        "is_cso": member.cso_appointment is not None,
        "eligible_cso": member.eligible_cso,
        "appointment_id": str(member.cso_appointment) if member.cso_appointment else None,
        "profile_declared": user.is_cso,
        "revision": member.revision,
    }


def invitation_data(invitation):
    return {
        "id": str(invitation.pk),
        "email": invitation.email,
        "created_at": invitation.created_at,
        "expires_at": invitation.expires_at,
        "accepted_at": invitation.accepted_at,
        "revoked_at": invitation.revoked_at,
    }


class OrganisationView(PrivateAPIView):
    permission_classes = [IsVerified]

    def handle_exception(self, exc):
        if isinstance(exc, OrganisationConflict):
            return Response({"detail": str(exc)}, status=409)
        if isinstance(exc, DjangoValidationError):
            return Response({"non_field_errors": exc.messages}, status=400)
        return super().handle_exception(exc)


def refuse_unless_operator(request) -> None:
    """Refuse anyone but the operator, before anything they sent is read.

    Raises:
        rest_framework.exceptions.PermissionDenied: They are not the operator.
    """
    try:
        current_operator(request.user)
    except PermissionDenied as exc:
        raise Refused(str(exc)) from exc


def administrator_invitation_data(organisation: Organisation) -> dict[str, object] | None:
    """The latest administrator invitation of an organisation not activated yet.

    Its state is "outstanding" while its link works, "expired" once its seven
    days are up, and "withdrawn" once the operator withdrew it or sent a new
    one.
    """
    invitation = organisation.invitations.filter(as_administrator=True).first()
    if invitation is None:
        return None

    if invitation.revoked_at:
        state = "withdrawn"
    elif invitation.expires_at <= timezone.now():
        state = "expired"
    else:
        state = "outstanding"

    return {
        "id": str(invitation.pk),
        "email": invitation.email,
        "created_at": invitation.created_at,
        "expires_at": invitation.expires_at,
        "state": state,
    }


def not_activated_data(organisation: Organisation) -> dict[str, object]:
    """What the operator sees of an organisation not activated yet, and no more."""
    return {
        "id": str(organisation.pk),
        "name": organisation.name,
        "activated": False,
        "membership": None,
        "administrator_invitation": administrator_invitation_data(organisation),
    }


class OrganisationCreateSerializer(StrictWriteSerializer):
    """An organisation the operator adds, and who to invite as its administrator."""

    name = serializers.CharField(max_length=500, trim_whitespace=False)
    administrator_email = serializers.EmailField()

    def validate_name(self, value: str) -> str:
        # Checked again under the names lock when it is saved.
        try:
            return checked_organisation_name(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages) from exc


class OrganisationListView(OrganisationView):
    def get(self, request):
        members = Membership.objects.filter(user=request.user, active=True).select_related(
            "organisation", "user"
        )
        rows = [
            {
                "id": str(member.organisation_id),
                "name": member.organisation.name,
                "standards": member.organisation.standards,
                "activated": member.organisation.activated,
                "membership": member_data(member),
            }
            for member in members
        ]
        if is_operator(request.user):
            joined = {member.organisation_id for member in members}
            rows += [
                {**not_activated_data(organisation), "standards": organisation.standards}
                for organisation in Organisation.objects.filter(activated_at__isnull=True)
                if organisation.pk not in joined
            ]
            rows.sort(key=lambda row: str(row["name"]).casefold())

        return Response(rows)

    def post(self, request):
        """Add an organisation and invite its first administrator: the operator only."""
        refuse_unless_operator(request)
        serializer = OrganisationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        organisation, sent = add_organisation(
            request.user,
            serializer.validated_data["name"],
            serializer.validated_data["administrator_email"],
        )

        return Response(
            {
                "id": str(organisation.pk),
                "name": organisation.name,
                "administrator_email": serializer.validated_data["administrator_email"].lower(),
                "invitation_sent": sent,
            },
            status=201,
        )


def last_updated(safety_file) -> datetime | None:
    """When the file's Git history last changed, or `None` if it cannot be read.

    Only the time of the latest commit leaves here, never its subject or
    content: an administrator sees a file-title inventory, not its evidence
    (ADR 0006). The index row's own `updated_at` is not used, because saving
    evidence commits to Git without saving the row.
    """
    if not safety_file.exists_on_disk:
        return None

    try:
        latest = safety_file.repository().history(limit=1)
    except SafetyFileError:
        return None

    return latest[0].committed_at if latest else None


def file_data(organisation) -> list[dict[str, object]]:
    """The organisation's adopted files, the most recently updated first."""
    files = [
        {"slug": value.slug, "name": value.name, "last_updated": last_updated(value)}
        for value in organisation.safety_files.all()
    ]

    # Newest first; a file whose history cannot be read goes last, by name.
    return sorted(
        files,
        key=lambda value: (
            value["last_updated"] is None,
            -value["last_updated"].timestamp() if value["last_updated"] else 0,
            value["name"],
        ),
    )


def event_data(organisation, members) -> list[dict[str, object]]:
    """The organisation's latest administration events, with names to show.

    Each event's subject is stored as an email address. `subject_name` is the
    name of this organisation's member with that address, and `None` for
    anybody else, such as an invitation to someone who has not joined: an
    administrator learns no account holder's name by inviting them.
    """
    member_names = {value.user.email.lower(): value.user.get_full_name() for value in members}
    events = organisation.events.select_related("actor")[:100]

    return [
        {
            "action": event.action,
            "subject": event.subject,
            "subject_name": member_names.get(event.subject.lower()) or None,
            "detail": event.detail,
            "created_at": event.created_at,
            "actor__email": event.actor.email,
            "actor_name": event.actor.get_full_name() or None,
        }
        for event in events
    ]


def listed_members(member: Membership, members: list[Membership]) -> list[Membership]:
    """Who one member may see on the organisation's page (TH-005).

    An administrator sees everyone, inactive members too, because they
    manage membership. An eligible CSO sees every active member, because
    they choose whom to give a mitigation to (ADR 0015). Anyone else,
    including a CSO whose appointment needs review, sees only themselves
    and the administrators, so somebody from outside who joins to work on
    one mitigation learns no other member's email address.

    Args:
        member: The signed-in person's active membership.
        members: Every membership of the organisation.

    Returns:
        The memberships that person may see.
    """
    if member.is_administrator:
        return members

    active = [value for value in members if value.active]
    if member.eligible_cso:
        return active

    return [value for value in active if value.pk == member.pk or value.is_administrator]


class OrganisationDetailView(OrganisationView):
    def get(self, request, organisation_id):
        member = (
            Membership.objects.select_related("organisation", "user")
            .filter(organisation_id=organisation_id, user=request.user, active=True)
            .first()
        )
        if member is None:
            # The operator sees an organisation not activated yet, and only
            # until it is: then it is its administrators' alone.
            if is_operator(request.user):
                waiting = Organisation.objects.filter(
                    pk=organisation_id, activated_at__isnull=True
                ).first()
                if waiting is not None:
                    return Response(not_activated_data(waiting))
            raise Http404
        organisation = member.organisation
        members = list(Membership.objects.filter(organisation=organisation).select_related("user"))
        payload = {
            "id": str(organisation.pk),
            "name": organisation.name,
            "standards": organisation.standards,
            "activated": organisation.activated,
            "membership": member_data(member),
            "members": [member_data(value) for value in listed_members(member, members)],
        }
        if member.is_administrator:
            payload["invitations"] = [
                invitation_data(value) for value in organisation.invitations.all()[:100]
            ]
            payload["files"] = file_data(organisation)
            payload["events"] = event_data(organisation, members)
        return Response(payload)


class MembershipWriteSerializer(StrictWriteSerializer):
    expected_revision = serializers.IntegerField(min_value=0)
    active = serializers.BooleanField()
    is_administrator = serializers.BooleanField()
    is_cso = serializers.BooleanField()


class MembershipView(OrganisationView):
    def patch(self, request, organisation_id, member_id):
        organisation = get_object_or_404(Organisation, pk=organisation_id)
        administrator(organisation, request.user)
        get_object_or_404(Membership, pk=member_id, organisation=organisation)
        serializer = MembershipWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        member = update_membership(
            organisation, request.user, member_id, **serializer.validated_data
        )
        return Response(member_data(member))


class StandardsWriteSerializer(StrictWriteSerializer):
    """The standards an administrator chose, and those their form showed."""

    expected_standards = serializers.ListField(
        child=serializers.ChoiceField(choices=STANDARD_CHOICES),
        max_length=len(STANDARD_CHOICES),
    )
    standards = serializers.ListField(
        child=serializers.ChoiceField(choices=STANDARD_CHOICES),
        allow_empty=False,
        max_length=len(STANDARD_CHOICES),
    )

    def validate_standards(self, value: list[str]) -> list[str]:
        if len(set(value)) != len(value):
            raise serializers.ValidationError("Choose each standard once.")

        return value


class StandardsView(OrganisationView):
    """Any member reads the standards with the organisation; only an administrator changes them."""

    def put(self, request, organisation_id):
        organisation = get_object_or_404(Organisation, pk=organisation_id)
        administrator(organisation, request.user)
        serializer = StandardsWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        organisation = update_standards(
            organisation,
            request.user,
            expected=serializer.validated_data["expected_standards"],
            standards=serializer.validated_data["standards"],
        )

        return Response({"standards": organisation.standards})


class InvitationWriteSerializer(StrictWriteSerializer):
    email = serializers.EmailField()


class InvitationView(OrganisationView):
    def post(self, request, organisation_id):
        organisation = get_object_or_404(Organisation, pk=organisation_id)
        serializer = InvitationWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation, sent = invite_member(organisation, request.user, **serializer.validated_data)
        return Response({"invitation": invitation_data(invitation), "email_sent": sent}, status=201)


class OrganisationRenameSerializer(StrictWriteSerializer):
    """A new name for an organisation, and the name the form showed."""

    expected = serializers.CharField(max_length=500, trim_whitespace=False)
    name = serializers.CharField(max_length=500, trim_whitespace=False)


class OrganisationNameView(OrganisationView):
    """Rename an organisation: the operator only, and only before it is activated."""

    def put(self, request, organisation_id):
        organisation = get_object_or_404(Organisation, pk=organisation_id)
        # Refused before anything they sent is read; the service checks again
        # under its locks.
        if not can_rename(organisation, request.user):
            raise Refused(rename_refusal(organisation))
        serializer = OrganisationRenameSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            renamed = rename_organisation(
                organisation,
                request.user,
                expected=serializer.validated_data["expected"],
                name=serializer.validated_data["name"],
            )
        except DjangoValidationError as exc:
            return Response({"name": exc.messages}, status=400)

        return Response({"id": str(renamed.pk), "name": renamed.name})


class AdministratorInvitationView(OrganisationView):
    """The operator sends an administrator invitation again, to any email."""

    def post(self, request, organisation_id):
        refuse_unless_operator(request)
        organisation = get_object_or_404(Organisation, pk=organisation_id)
        serializer = InvitationWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        _, sent = invite_administrator(
            organisation, request.user, serializer.validated_data["email"]
        )

        return Response(
            {
                "administrator_invitation": administrator_invitation_data(organisation),
                "email_sent": sent,
            },
            status=201,
        )


class AdministratorInvitationWithdrawView(OrganisationView):
    """The operator withdraws an organisation's outstanding administrator invitation."""

    def post(self, request, organisation_id):
        refuse_unless_operator(request)
        organisation = get_object_or_404(Organisation, pk=organisation_id)
        withdraw_administrator_invitation(organisation, request.user)

        return Response({"administrator_invitation": administrator_invitation_data(organisation)})


class InvitationRevokeView(OrganisationView):
    def post(self, request, organisation_id, invitation_id):
        organisation = get_object_or_404(Organisation, pk=organisation_id)
        administrator(organisation, request.user)
        get_object_or_404(Invitation, pk=invitation_id, organisation=organisation)
        revoke_invitation(organisation, request.user, invitation_id)
        return Response({"detail": "Invitation revoked. No new membership can be created with it."})


class InvitationAcceptSerializer(StrictWriteSerializer):
    token = serializers.CharField(max_length=200, trim_whitespace=False)


@csrf_protected
class InvitationPreviewView(OrganisationView):
    """Name the organisation an invitation is for, before anyone accepts it.

    Open to a signed-out visitor, since the page asks them to sign in only
    after saying what they were invited to. A POST, so the token travels in
    the body as it does for acceptance, never in a URL or a server log.
    """

    permission_classes = [AllowAny]

    def post(self, request, invitation_id):
        serializer = InvitationAcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        return Response(preview_invitation(invitation_id, **serializer.validated_data))


class InvitationAcceptView(OrganisationView):
    def post(self, request, invitation_id):
        serializer = InvitationAcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        member = accept_invitation(invitation_id, request.user, **serializer.validated_data)
        return Response(
            {"organisation_id": str(member.organisation_id), "membership": member_data(member)}
        )


class WaitingInvitationsView(OrganisationView):
    """The open invitations to the signed-in person's confirmed email address.

    Each person sees only invitations to their own address, so the request
    names nothing to check beyond a verified account. The fields are the ones
    the link's preview gives.
    """

    def get(self, request):
        invitations = waiting_invitations(request.user)

        return Response(
            {
                "invitations": [
                    {
                        "id": str(invitation.pk),
                        "organisation_name": invitation.organisation.name,
                        "inviter_name": invitation.issuer.user.get_full_name()
                        or invitation.issuer.user.email,
                        "expires_at": invitation.expires_at,
                    }
                    for invitation in invitations
                ]
            }
        )


class WaitingInvitationAcceptView(OrganisationView):
    """Accept an open invitation to the person's confirmed email, without its link.

    The confirmed address stands in for the link's secret. An invitation to
    another address, or one no longer open, answers with the same words as a
    wrong secret, so an invitation's id never says whether it exists.
    """

    def post(self, request, invitation_id):
        member = accept_waiting_invitation(invitation_id, request.user)

        return Response(
            {"organisation_id": str(member.organisation_id), "membership": member_data(member)}
        )


class TeamWriteSerializer(StrictWriteSerializer):
    expected_head = serializers.RegexField(r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")
    organisation_id = serializers.UUIDField()
    accountable_id = serializers.UUIDField()
    collaborator_ids = serializers.ListField(child=serializers.UUIDField(), max_length=100)
    expected_appointments = serializers.DictField(child=serializers.UUIDField())
    reason = serializers.CharField(max_length=2000)


class FileTeamView(RepositoryView):
    def get(self, request, slug):
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        repository = safety_file.repository()
        with repository.snapshot():
            may_manage = can_manage_team(safety_file, request.user, repository)
            if not may_manage and not can_read(safety_file, request.user, repository):
                raise Http404
            team = repository.team()
            delegations = repository.delegations()
            choices = []
            if may_manage:
                organisations = Organisation.objects.filter(
                    memberships__user=request.user, memberships__active=True
                )
                if team:
                    organisations = organisations.filter(pk=team.organisation_id)
                for organisation in organisations:
                    members = Membership.objects.filter(
                        organisation=organisation, active=True
                    ).select_related("user")
                    csos = [member_data(member) for member in members if member.eligible_cso]
                    if team or any(value["user_id"] == str(request.user.pk) for value in csos):
                        choices.append(
                            {"id": str(organisation.pk), "name": organisation.name, "csos": csos}
                        )
            return Response(
                {
                    "file_name": safety_file.name,
                    "slug": safety_file.slug,
                    "team": team.to_dict() if team else None,
                    "head_sha": repository.head_sha,
                    "can_manage": may_manage,
                    "choices": choices,
                    # Each mitigation member, the mitigations they hold an
                    # active delegation of, and whether their entry still
                    # matches a live membership and tenure (ADR 0016).
                    "members": [
                        {
                            "membership_id": member.membership_id,
                            "name": member.name,
                            "email": member.email,
                            "mitigations": [
                                value.mitigation_id
                                for value in delegations.active
                                if value.person.user_id == member.user_id
                            ],
                            "current": is_current(team, member),
                        }
                        for member in (team.members if team else ())
                    ],
                    "can_take_back": team is not None
                    and can_take_back_mitigation(team, request.user),
                }
            )

    def put(self, request, slug):
        safety_file = get_object_or_404(SafetyFile, slug=slug)
        repository = safety_file.repository()
        with repository.snapshot():
            if not can_manage_team(safety_file, request.user, repository):
                if not can_read(safety_file, request.user, repository):
                    raise Http404
                raise PermissionDenied(
                    "You may read this file but cannot manage its clinical safety team."
                )
        serializer = TeamWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            team, head = save_file_team(safety_file, request.user, **serializer.validated_data)
        except ValidationError as exc:
            return Response({"non_field_errors": [str(exc)]}, status=400)
        return Response({"team": team.to_dict(), "head_sha": head})

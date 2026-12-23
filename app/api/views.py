"""API views.

**Every write goes through a service function.** Nothing here calls
`SafetyFile.objects.create()` or sets `is_cso` directly, because the rules that
make those operations safe live below this layer and a view that reimplemented
them would eventually disagree with the one that did not. See
[ADR 0003](../../specifications/adr/0003-react-frontend-over-drf.md).
"""

from __future__ import annotations

import logging

from django.conf import settings
from django.contrib.auth import login as django_login
from django.contrib.auth import logout as django_logout
from django.core.exceptions import PermissionDenied
from django.db import DatabaseError
from django.http import FileResponse, Http404
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from app.accounts.forms import ProfileForm, TurvaPasswordResetForm
from app.accounts.models import AlreadyVerified, Regulator, TokenCooldownActive, User
from app.accounts.services import (
    InvalidAccountLink,
    confirm_email_address,
    request_password_reset,
    reset_password,
    send_confirmation,
)
from app.api.member_lists import delegations_of, member_choices, submissions_of
from app.api.permissions import IsVerified, PrivateAPIView, visible_file
from app.api.serializers import (
    AssessmentSerializer,
    CommitSerializer,
    HazardSerializer,
    HazardWriteSerializer,
    LoginSerializer,
    MitigationSerializer,
    MitigationWriteSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    PDFRequestSerializer,
    ProfileUpdateSerializer,
    RegistrationSerializer,
    SafetyDocumentSinceSerializer,
    SafetyDocumentWriteSerializer,
    SafetyFileCreateSerializer,
    SafetyFileSerializer,
    UnavailableSafetyFileSerializer,
    UserSerializer,
    VerificationSerializer,
)
from app.organisations.services import waiting_invitations
from app.safetyfiles.access import (
    ResponsiblePersonRefused,
    can_edit,
    can_give_mitigation,
    can_manage_team,
    creation_organisations,
    name_from_history,
    read_evidence,
    responsible_name,
    responsible_people,
    unavailable_to,
)
from app.safetyfiles.document_changes import DocumentChanges, changes_since
from app.safetyfiles.document_saves import SaveRefused
from app.safetyfiles.documents import (
    BY_KEY,
    DOCUMENTS,
    MAX_SOURCE_BYTES,
    SafetyDocument,
    read_document,
    site_reading_at,
    summarise_document,
)
from app.safetyfiles.editing import editing_parts
from app.safetyfiles.narratives import editing_narrative, narrative_reading
from app.safetyfiles.pdf_contract import PDFExportError
from app.safetyfiles.pdf_export import safety_file_pdf
from app.safetyfiles.record_changes import record_changes_since
from app.safetyfiles.services import (
    GENERATED_DOCUMENTS,
    NOT_APPOINTED,
    SafetyFileDetails,
    create_safety_file,
    save_document,
    save_hazard,
    save_mitigation,
    visible_to,
)
from app.safetyfiles.sources import count_sources
from safety_file import SafetyFileRepository
from safety_file.errors import (
    DirtyRepositoryError,
    DocumentIntegrityError,
    DocumentReadBackError,
    InvalidRiskScore,
    RepositoryBusyError,
    SafetyFileError,
    StaleVersionError,
    ValidationError,
)
from safety_file.git import Commit
from safety_file.models import (
    CONTROL_TYPES,
    HAZARD_STATUSES,
    MITIGATION_STATUSES,
    Assessment,
    Hazard,
    Mitigation,
)
from safety_file.risk import LIKELIHOOD_LABELS, SEVERITY_LABELS

logger = logging.getLogger(__name__)


# -------------------------------------------------------------- authentication


class SessionView(APIView):
    """The current session: who you are, or that you are nobody.

    The single-page application calls this on boot to decide whether to show
    the interface or the login screen, so it must answer for an anonymous
    caller rather than 401 - "you are not signed in" is the useful answer, not
    an error.

    It also sets the CSRF cookie as a side effect of `get_token`, which is what
    lets the client make its first unsafe request. Without this the login POST
    would have no token to send, and the chicken-and-egg would show up as an
    unexplained 403 on the very first interaction.

    Both answers carry `display`, which set of risk colours the deployment
    draws in (`RISK_COLOURS`), so the sign-in page and every page after it
    match. It says only how badges look, so an anonymous caller may see it.
    """

    permission_classes = [AllowAny]

    def get(self, request: Request) -> Response:
        get_token(request)
        display = {"risk_colours": settings.RISK_COLOURS}

        if not request.user.is_authenticated:
            return Response({"authenticated": False, "user": None, "display": display})

        return Response(
            {"authenticated": True, "user": UserSerializer(request.user).data, "display": display}
        )


#: CSRF protection for endpoints that accept unauthenticated POSTs.
#:
#: DRF leaves a hole here that is easy to miss, because the obvious test passes.
#: `APIView.as_view()` sets `csrf_exempt = True`, so Django's
#: `CsrfViewMiddleware` never runs; DRF re-enforces CSRF inside
#: `SessionAuthentication` instead. But that authenticator returns early for an
#: anonymous request - there is no session user to authenticate - so
#: `enforce_csrf` is never reached. Authenticated writes are protected;
#: login, registration and logout are not.
#:
#: Unprotected, login is open to login CSRF: an attacker makes a victim's
#: browser sign in as *the attacker*, and the victim then works inside an
#: account the attacker controls. In Turva that means hazard assessments and
#: profile details entered into someone else's safety file, with the audit
#: trail faithfully recording the attacker as the author. That reaches both
#: TH-004, the audit trail not being trustworthy, and TH-005, unauthorised
#: access to a safety file.
#:
#: Verified by probing a running server, not by reading the code: the login
#: POST succeeded with no token until this was applied.
csrf_protected = method_decorator(csrf_protect, name="dispatch")


@csrf_protected
class LoginView(APIView):
    """Sign in, establishing a session.

    `django_login` cycles the session key, which is what stops a session fixed
    before authentication from being reused afterwards.
    """

    permission_classes = [AllowAny]

    def post(self, request: Request) -> Response:
        serializer = LoginSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)

        user = serializer.validated_data["user"]
        django_login(request, user)

        return Response({"authenticated": True, "user": UserSerializer(user).data})


@csrf_protected
class LogoutView(APIView):
    """Sign out, flushing the session.

    `AllowAny` because signing out an already-signed-out caller should succeed
    quietly rather than fail: the client's intent is "ensure I am signed out",
    and a 403 there is a worse outcome than a no-op.
    """

    permission_classes = [AllowAny]

    def post(self, request: Request) -> Response:
        django_logout(request)
        return Response({"authenticated": False, "user": None})


@csrf_protected
class RegistrationView(APIView):
    """Create an account and sign the new user in.

    Signing them in immediately matches the template flow, where registration
    leads straight to the verification notice rather than back to a login form.
    """

    permission_classes = [AllowAny]

    def post(self, request: Request) -> Response:
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user = serializer.save()
        email_sent = _send_confirmation(user)
        django_login(request, user)

        return Response(
            {
                "authenticated": True,
                "user": UserSerializer(user).data,
                "confirmation_email_sent": email_sent,
            },
            status=status.HTTP_201_CREATED,
        )


def _send_confirmation(user) -> bool:
    """Report expected token/delivery failures without losing the new account.

    The same rule the template flow follows, and for the same reason: a working
    account whose confirmation email bounced is recoverable through resend,
    whereas failing the request would lose a registration that already
    succeeded. The caller reports the outcome so the interface can offer
    resend rather than claim an email is on its way when it is not.
    """
    try:
        send_confirmation(user)
    except AlreadyVerified, TokenCooldownActive:
        return False

    except OSError:
        # Covers SMTP and socket failures, which all derive from OSError.
        logger.exception("Could not send the confirmation email to %s", user.pk)
        return False

    return True


@csrf_protected
class VerificationView(APIView):
    permission_classes = [AllowAny]

    def post(self, request: Request) -> Response:
        serializer = VerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            confirmed = confirm_email_address(**serializer.validated_data)
        except InvalidAccountLink:
            return Response(
                {
                    "detail": "This confirmation link is invalid or has expired. Sign in to request another."
                },
                status=400,
            )

        # Only a first confirmation proves the caller holds the link, so only
        # then does the reply say whether invitations are waiting. Whoever
        # holds it owns the mailbox they were sent to, so it tells them
        # nothing their own email does not.
        waiting = confirmed is not None and bool(waiting_invitations(confirmed))

        return Response(
            {
                "detail": "Email address confirmed. You can now sign in and open your safety files.",
                "invitations_waiting": waiting,
            }
        )


@csrf_protected
class VerificationResendView(APIView):
    def post(self, request: Request) -> Response:
        try:
            send_confirmation(request.user)
        except AlreadyVerified:
            return Response({"detail": "Your email address is already confirmed."})
        except TokenCooldownActive:
            return Response(
                {
                    "detail": "A confirmation email was requested recently. Wait ten minutes before requesting another."
                },
                status=429,
            )
        except OSError:
            logger.exception("Could not resend confirmation email for %s", request.user.pk)
            return Response(
                {
                    "detail": "The confirmation email could not be sent. Please try again in ten minutes."
                },
                status=503,
            )
        return Response(
            {
                "detail": "Confirmation email sent. The link is valid for up to eight hours from its original issue."
            }
        )


@csrf_protected
class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]

    def post(self, request: Request) -> Response:
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        form = TurvaPasswordResetForm(serializer.validated_data)
        if not form.is_valid():
            return Response(dict(form.errors), status=400)
        try:
            request_password_reset(form)
        except OSError:
            # Same response for known/unknown accounts, including send failure.
            # Never disclose whether an address is registered through an error.
            logger.exception("Password reset email delivery failed")
        return Response(
            {
                "detail": "If an active account exists for that address, a password reset email will be sent. If it does not arrive, check your junk folder or contact an administrator."
            },
            status=202,
        )


@csrf_protected
class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]

    def post(self, request: Request) -> Response:
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            errors = reset_password(**serializer.validated_data)
        except InvalidAccountLink:
            return self.invalid_link()
        if errors:
            return Response(errors, status=400)
        # Do not log in automatically or preserve an old session after reset.
        return Response({"detail": "Password changed. Sign in with your new password."})

    @staticmethod
    def invalid_link() -> Response:
        return Response(
            {"detail": "This password reset link is invalid or has expired. Request a new one."},
            status=400,
        )


# ------------------------------------------------------------------- profile


class ProfileView(APIView):
    """Read and update your own profile.

    Authenticated but not `IsVerified`: someone who has not yet confirmed their
    email still needs to correct the name that will be attributed to their
    commits, and blocking them here would be a dead end rather than a
    safeguard.
    """

    def get(self, request: Request) -> Response:
        return Response(UserSerializer(request.user).data)

    def patch(self, request: Request) -> Response:
        serializer = ProfileUpdateSerializer(instance=request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        return Response(UserSerializer(user).data)


class ProfileOptionsView(APIView):
    """The same regulator choices and declaration wording as the Django form."""

    def get(self, request: Request) -> Response:
        return Response(
            {
                "regulators": [
                    {"value": value, "label": str(label)} for value, label in Regulator.choices
                ],
                "cso_criteria": str(ProfileForm.base_fields["confirm_cso_criteria"].help_text),
            }
        )


# -------------------------------------------------------------- safety files


#: Why a new file was refused when the creator's appointment changed after
#: the form opened.
APPOINTMENT_CHANGED = (
    "Your CSO appointment in this organisation changed after this form opened. "
    "Nothing was saved. Reload the page to see your organisations."
)

#: Why a person cannot create a safety file at all.
NO_APPOINTMENT = "Creating a safety file needs a current CSO appointment in an organisation."


class SafetyFileListView(PrivateAPIView):
    """List the safety files you may see, and create new ones."""

    permission_classes = [IsVerified]

    def get(self, request: Request) -> Response:
        safety_files = list(visible_to(request.user).select_related("owner", "organisation_unit"))
        shown = {safety_file.pk for safety_file in safety_files}
        # A file whose team cannot be read is listed, marked unavailable, for
        # current CSOs in the organisation Git confirms, so it does not seem
        # to vanish from the people responsible for it. It cannot be opened.
        unavailable = unavailable_to(request.user, listed=shown)

        return Response(
            [
                *SafetyFileSerializer(safety_files, many=True).data,
                *UnavailableSafetyFileSerializer(unavailable, many=True).data,
            ]
        )

    def post(self, request: Request) -> Response:
        # Only a person with a current CSO appointment may create a safety
        # file, and only in an organisation where they hold one.
        organisations = creation_organisations(request.user)
        if not organisations:
            return Response({"detail": NO_APPOINTMENT}, status=status.HTTP_403_FORBIDDEN)

        serializer = SafetyFileCreateSerializer(
            data=request.data, context={"organisations": organisations}
        )
        serializer.is_valid(raise_exception=True)

        values = dict(serializer.validated_data)
        organisation = values.pop("organisation_id")
        expected_appointment = values.pop("expected_appointment")
        reason = values.pop("reason")
        details = SafetyFileDetails(**values)

        try:
            # The service, not the model. It writes the repository before the
            # index row and leaves the repository intact if the index write
            # fails, and both of those are the difference between a safety file
            # existing and a row claiming one does.
            safety_file = create_safety_file(
                details,
                request.user,
                organisation,
                expected_appointment=expected_appointment,
                reason=reason,
            )
        except StaleVersionError:
            return Response({"detail": APPOINTMENT_CHANGED}, status=status.HTTP_409_CONFLICT)
        except PermissionDenied:
            # The appointment was withdrawn after the check above. The service
            # checks again before writing, so nothing was saved.
            return Response(
                {"organisation_id": [NOT_APPOINTED]}, status=status.HTTP_400_BAD_REQUEST
            )
        except SafetyFileError, OSError:
            # Covers a template that will not render, an unwritable storage
            # root, and a git failure. Logged with a traceback; the client gets
            # something it can show rather than an opaque 500.
            logger.exception("Could not create safety file %r", details.name)
            return Response(
                {
                    "detail": (
                        "Turva could not create the safety file. Nothing was saved. "
                        "This has been logged - please try again, and tell an "
                        "administrator if it keeps happening."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(SafetyFileSerializer(safety_file).data, status=status.HTTP_201_CREATED)


class RepositoryView(PrivateAPIView):
    """Known storage failures never become empty logs or apparently saved drafts."""

    permission_classes = [IsVerified]

    def handle_exception(self, exc):
        if isinstance(exc, PDFExportError):
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        if isinstance(exc, StaleVersionError) or (
            isinstance(exc, DirtyRepositoryError) and self.request.method not in {"GET", "HEAD"}
        ):
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        if isinstance(exc, RepositoryBusyError):
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        if isinstance(exc, DocumentReadBackError):
            # Something was saved, so this never says nothing was.
            logger.error(
                "A document save was committed as %s but reads back differently", exc.commit
            )
            return Response(
                {
                    "detail": (
                        "Turva saved a new version, but what was stored is not exactly what you "
                        "wrote. Do not rely on that version. Keep your draft and ask an "
                        "administrator to inspect the safety file's latest change."
                    ),
                    "commit": exc.commit,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if isinstance(exc, SaveRefused):
            return Response(
                {"detail": str(exc), "entries": list(exc.entries)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        if isinstance(exc, DocumentIntegrityError) and self.request.method not in {"GET", "HEAD"}:
            return Response(
                {
                    "detail": (
                        "Nothing was saved, because Turva could not guarantee the document "
                        f"would stay exactly as written. {exc}"
                    ),
                    "entries": [],
                },
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        if isinstance(exc, (SafetyFileError, OSError, DatabaseError)):
            logger.exception("Could not read or write safety evidence")
            return Response(
                {
                    "detail": (
                        "Turva could not read the safety evidence. No empty or partial record is being shown. Please ask an administrator to check the repository."
                        if self.request.method in {"GET", "HEAD"}
                        else "Turva could not complete the save. Do not assume the changes were saved. Keep your draft and ask an administrator to inspect the repository before trying again."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return super().handle_exception(exc)

    def write_hazard(self, request, safety_file, *, hazard_id=None):
        serializer = HazardWriteSerializer(data=request.data, partial=hazard_id is not None)
        serializer.is_valid(raise_exception=True)
        values = dict(serializer.validated_data)
        expected_head = values.pop("expected_head")
        narrative = values.pop("narrative", None)
        try:
            hazard, head = save_hazard(
                safety_file,
                request.user,
                values,
                expected_head=expected_head,
                hazard_id=hazard_id,
                narrative=narrative,
            )
        except ResponsiblePersonRefused as exc:
            return Response({"owner": [str(exc)]}, status=400)
        except (ValidationError, InvalidRiskScore) as exc:
            return Response({"non_field_errors": [str(exc)]}, status=400)
        return Response(
            {"hazard": HazardSerializer(hazard).data, "head_sha": head},
            status=201 if hazard_id is None else 200,
        )


class HazardListView(RepositoryView):
    def post(self, request: Request, slug: str) -> Response:
        safety_file = visible_file(request.user, slug)
        return self.write_hazard(request, safety_file)


class MitigationOptionsView(APIView):
    permission_classes = [IsVerified]

    def get(self, request: Request) -> Response:
        return Response(
            {"statuses": list(MITIGATION_STATUSES), "control_types": list(CONTROL_TYPES)}
        )


class ResponsiblePeopleView(RepositoryView):
    """Who this file's hazards and mitigations may name as responsible.

    Only somebody who may edit the file gets the list. Anyone else, a
    reader of a public file included, gets a 404, so the route never says
    who holds an account. See `responsible_people` for who is on it.
    """

    def get(self, request: Request, slug: str) -> Response:
        safety_file = visible_file(request.user, slug)

        with read_evidence(safety_file, request.user) as repository:
            if not can_edit(safety_file, request.user, repository):
                raise Http404
            people = responsible_people(safety_file, repository)

            return Response(
                {
                    "people": [{"name": person.name, "email": person.email} for person in people],
                    "head_sha": repository.head_sha,
                }
            )


class MitigationListView(RepositoryView):
    def post(self, request: Request, slug: str) -> Response:
        safety_file = visible_file(request.user, slug)
        return _write_mitigation(request, safety_file)


def _write_mitigation(request, safety_file, mitigation_id=None):
    serializer = MitigationWriteSerializer(data=request.data, partial=mitigation_id is not None)
    serializer.is_valid(raise_exception=True)
    values = dict(serializer.validated_data)
    expected_head = values.pop("expected_head")
    narrative = values.pop("narrative", None)
    try:
        mitigation, head = save_mitigation(
            safety_file,
            request.user,
            values,
            expected_head=expected_head,
            mitigation_id=mitigation_id,
            narrative=narrative,
        )
    except ResponsiblePersonRefused as exc:
        return Response({"owner": [str(exc)]}, status=400)
    except ValidationError as exc:
        return Response({"non_field_errors": [str(exc)]}, status=400)
    return Response(
        {"mitigation": MitigationSerializer(mitigation).data, "head_sha": head},
        status=201 if mitigation_id is None else 200,
    )


class MitigationDetailView(RepositoryView):
    """Read mitigation evidence, hazard choices and its rename-following history."""

    def get(self, request: Request, slug: str, mitigation_id: str) -> Response:
        """Read the mitigation, and with `?since=`, who changed what after that version."""
        safety_file = visible_file(request.user, slug)
        since = opened_version(request)
        with read_evidence(safety_file, request.user) as repository:
            mitigation = next((m for m in repository.mitigations() if m.id == mitigation_id), None)
            if mitigation is None:
                raise Http404

            history = repository.mitigation_history(mitigation_id)
            owner_name = responsible_name(
                safety_file, mitigation.owner, repository
            ) or name_from_history(mitigation.owner, history)
            editor = can_edit(safety_file, request.user, repository)
            changed = record_changed_since(repository, mitigation, since, editor, request.user)
            if isinstance(changed, Response):
                return changed
            team = repository.team()
            delegations = repository.delegations()
            may_give = team is not None and can_give_mitigation(team, request.user)

            return Response(
                {
                    "safety_file": SafetyFileSerializer(safety_file).data,
                    "can_edit": editor,
                    "can_give": may_give,
                    # Every delegation of it, removed ones included (ADR 0016).
                    "delegations": delegations_of(team, delegations, mitigation_id),
                    "member_choices": member_choices(team, delegations, mitigation_id)
                    if may_give
                    else [],
                    # Members' evidence on it, with the CSO's decisions (ADR 0018).
                    "submissions": submissions_of(
                        team,
                        delegations,
                        repository.evidence(),
                        mitigation_id,
                        can_decide=may_give,
                    ),
                    "mitigation": MitigationSerializer(mitigation).data,
                    "changed_since": changed,
                    # The narrative as the page draws it, by the reader its save is proven with.
                    "narrative_reading": narrative_reading(repository, mitigation),
                    # A part holds the narrative's source, so only an editor gets them.
                    "narrative": editing_narrative(repository, mitigation) if editor else None,
                    "owner_name": owner_name,
                    "hazards": HazardSerializer(repository.hazards(), many=True).data,
                    "history": CommitSerializer(history, many=True).data,
                    "problems": repository.validate(),
                    "head_sha": repository.head_sha,
                }
            )

    def patch(self, request: Request, slug: str, mitigation_id: str) -> Response:
        safety_file = visible_file(request.user, slug)
        with read_evidence(safety_file, request.user) as repository:
            if not any(m.id == mitigation_id for m in repository.mitigations()):
                raise Http404
        return _write_mitigation(request, safety_file, mitigation_id)


class SafetyFilePDFView(RepositoryView):
    """A private download of the explicitly opened version, with no evidence writes."""

    def get(self, request: Request, slug: str) -> FileResponse:
        safety_file = visible_file(request.user, slug)
        serializer = PDFRequestSerializer(data=request.query_params.dict())
        serializer.is_valid(raise_exception=True)
        download = safety_file_pdf(safety_file.repository(), **serializer.validated_data)
        # Rendering releases the source snapshot. Recheck current access even
        # after a cache hit or a revocation while the worker was running.
        with read_evidence(safety_file, request.user):
            stream = download.path.open("rb")
        response = FileResponse(
            stream,
            as_attachment=True,
            filename=f"{safety_file.slug}-{download.source_commit[:8]}.pdf",
            content_type="application/pdf",
        )
        response["Cache-Control"] = "private, no-store"
        response["X-Turva-Source-Commit"] = download.source_commit
        response["X-Turva-PDF-Cache"] = "hit" if download.cached else "miss"
        return response


class HazardOptionsView(APIView):
    permission_classes = [IsVerified]

    def get(self, request: Request) -> Response:
        return Response(
            {
                "severity": [
                    {"value": str(score), "label": f"{score} - {label}"}
                    for score, label in SEVERITY_LABELS.items()
                ],
                "likelihood": [
                    {"value": str(score), "label": f"{score} - {label}"}
                    for score, label in LIKELIHOOD_LABELS.items()
                ],
                "statuses": list(HAZARD_STATUSES),
            }
        )


class AssessmentPreviewView(APIView):
    permission_classes = [IsVerified]

    def get(self, request: Request) -> Response:
        scores = {}
        for field in ("severity", "likelihood"):
            raw = request.query_params.get(field)
            if raw not in {"1", "2", "3", "4", "5"}:
                return Response({field: ["Select an integer score from 1 to 5."]}, status=400)
            scores[field] = int(raw)
        return Response(AssessmentSerializer(Assessment(**scores)).data)


def document_summary(repository: SafetyFileRepository, document: SafetyDocument) -> dict:
    """One row of a file's documents, as the API sends it."""
    summary = summarise_document(repository, document)
    last = summary["last_changed"]

    return summary | {"last_changed": CommitSerializer(last).data if last else None}


class SafetyFileDetailView(RepositoryView):
    """One safety file, read from its repository rather than from the index.

    The hazards, mitigations and history come from Git, not from the database.
    That is deliberate and worth the extra filesystem work: the response cannot
    carry a stale or invented figure, and if the index and the repository ever
    disagree, this tells the truth.
    """

    permission_classes = [IsVerified]

    def get(self, request: Request, slug: str) -> Response:
        # 404 rather than 403 for a file you may not see: a 403 confirms that
        # it exists.
        safety_file = visible_file(request.user, slug)

        payload = {
            "safety_file": SafetyFileSerializer(safety_file).data,
            "can_edit": False,
        }

        if not safety_file.exists_on_disk:
            # The index knows about a repository that is not there. Surfaced
            # rather than 500-ing, because the likely causes - a restore that
            # missed the volume, a half-failed creation - need a person, and
            # the message should say which.
            payload |= {
                "repository_missing": True,
                "repository_path": str(safety_file.repository_path),
            }
            return Response(payload)

        with read_evidence(safety_file, request.user) as repository:
            hazards = repository.hazards()
            payload |= {
                "can_edit": can_edit(safety_file, request.user, repository),
                "can_manage_team": can_manage_team(safety_file, request.user, repository),
                "team": repository.team().to_dict() if repository.team() else None,
                "repository_missing": False,
                "documents": [document_summary(repository, d) for d in DOCUMENTS],
                "hazards": HazardSerializer(hazards, many=True).data,
                "mitigations": MitigationSerializer(repository.mitigations(), many=True).data,
                "blocking": [
                    hazard.id
                    for hazard in hazards
                    if hazard.status == "open" and hazard.requires_elimination
                ],
                # Open hazards whose residual risk is not yet assessed. Each
                # blocks go-live and sign-off (layout rule 14).
                "unassessed_residual": [
                    hazard.id
                    for hazard in hazards
                    if hazard.status == "open" and hazard.residual_unassessed
                ],
                "history": CommitSerializer(repository.history(limit=10), many=True).data,
                # The page offers the upload itself while there is nothing
                # to list. None when a record cannot be read, never 0.
                "source_count": count_sources(repository),
                "problems": repository.validate(),
                "head_sha": repository.head_sha,
            }
        return Response(payload)


class HazardDetailView(RepositoryView):
    """Read one hazard, its linked evidence and its own attributable history."""

    def get(self, request: Request, slug: str, hazard_id: str) -> Response:
        """Read the hazard, and with `?since=`, who changed what after that version."""
        safety_file = visible_file(request.user, slug)
        since = opened_version(request)
        with read_evidence(safety_file, request.user) as repository:
            hazard = next((h for h in repository.hazards() if h.id == hazard_id), None)
            if hazard is None:
                raise Http404
            linked = [m for m in repository.mitigations() if m.id in hazard.mitigations]
            editor = can_edit(safety_file, request.user, repository)
            changed = record_changed_since(repository, hazard, since, editor, request.user)
            if isinstance(changed, Response):
                return changed

            return Response(
                {
                    "safety_file": SafetyFileSerializer(safety_file).data,
                    "can_edit": editor,
                    "hazard": HazardSerializer(hazard).data,
                    "changed_since": changed,
                    # The narrative as the page draws it, by the reader its save is proven with.
                    "narrative_reading": narrative_reading(repository, hazard),
                    # A part holds the narrative's source, so only an editor gets them.
                    "narrative": editing_narrative(repository, hazard) if editor else None,
                    "owner_name": responsible_name(safety_file, hazard.owner, repository),
                    "mitigations": MitigationSerializer(linked, many=True).data,
                    "history": CommitSerializer(
                        repository.hazard_history(hazard_id), many=True
                    ).data,
                    "problems": repository.validate(),
                    "head_sha": repository.head_sha,
                }
            )

    def patch(self, request: Request, slug: str, hazard_id: str) -> Response:
        safety_file = visible_file(request.user, slug)
        with read_evidence(safety_file, request.user) as repository:
            if not any(h.id == hazard_id for h in repository.hazards()):
                raise Http404
        return self.write_hazard(request, safety_file, hazard_id=hazard_id)


class SafetyDocumentView(RepositoryView):
    """One controlled safety document, read at the snapshot's HEAD, and saved.

    The document is chosen by a fixed key from the controlled scope, never by
    a path, so nothing else in the repository is reachable through this view.
    Authority is rechecked under the same snapshot the document is read from,
    and again under the lock a save takes.
    """

    def get(self, request: Request, slug: str, key: str) -> Response:
        """The document, and for an editor its blocks.

        With `?since=`, the version an editor opened, the response also says
        who changed each part after it, so a conflict can be settled in the
        editor with each colleague's change named.
        """
        safety_file = visible_file(request.user, slug)
        document = BY_KEY.get(key)
        if document is None:
            raise Http404

        return self.document_response(request, safety_file, document, since=opened_version(request))

    def put(self, request: Request, slug: str, key: str) -> Response:
        """Save a person's edit, part by part, against the version they opened.

        Answers with the document as `get()` does, read afresh, so the page
        shows what Git now holds and the version to save against next.
        """
        safety_file = visible_file(request.user, slug)
        document = BY_KEY.get(key)
        if document is None:
            raise Http404

        serializer = SafetyDocumentWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            save_document(
                safety_file,
                request.user,
                document.key,
                serializer.validated_data["entries"],
                expected_head=serializer.validated_data["expected_head"],
            )
        except ValidationError as exc:
            return Response({"non_field_errors": [str(exc)]}, status=400)

        return self.document_response(request, safety_file, document)

    def document_response(
        self, request: Request, safety_file, document: SafetyDocument, *, since: str | None = None
    ) -> Response:
        with read_evidence(safety_file, request.user) as repository:
            payload = read_document(repository, document)
            first = payload.pop("first_saved")
            last = payload.pop("last_changed")
            editor = can_edit(safety_file, request.user, repository)
            blocks, unavailable = (
                editing_blocks(repository, document, payload) if editor else (None, None)
            )

            # Only an editor settles a conflict, and only an editor is shown
            # the blocks the changes are named against.
            changed = None
            if since is not None and editor:
                if not repository.is_ancestor(since, repository.head_sha):
                    return not_an_earlier_version()
                changed = changes_since(repository, payload["path"], since, repository.head_sha)

            return Response(
                {
                    "safety_file": SafetyFileSerializer(safety_file).data,
                    "documents": [{"key": d.key, "title": d.title} for d in DOCUMENTS],
                    "document": payload,
                    "first_saved": CommitSerializer(first).data if first else None,
                    "last_changed": CommitSerializer(last).data if last else None,
                    "head_sha": repository.head_sha,
                    "can_edit": editor,
                    "blocks": blocks,
                    "editing_unavailable": unavailable,
                    "changed_since": None
                    if changed is None
                    else changed_since_data(changed, request.user),
                }
            )


def opened_version(request: Request) -> str | None:
    """The version given as `?since=`, checked, or None when none was given.

    A plain mapping, not the query string, so `?since=` with nothing after
    it is refused rather than read as no version at all.

    Raises:
        ValidationError: The version is not a full commit reference.
    """
    since = request.query_params.get("since")
    query = SafetyDocumentSinceSerializer(data={} if since is None else {"since": since})
    query.is_valid(raise_exception=True)

    return query.validated_data.get("since")


def not_an_earlier_version() -> Response:
    """The refusal of a `?since=` version that is not before the latest."""
    return Response(
        {
            "since": [
                "That version is not an earlier version of this safety file, "
                "so Turva cannot say what changed after it."
            ]
        },
        status=400,
    )


def record_changed_since(
    repository: SafetyFileRepository,
    record: Hazard | Mitigation,
    since: str | None,
    editor: bool,
    user: User,
) -> dict | Response | None:
    """Who changed what in a record after `since`, for an editor, as the API gives it.

    None when no version was given, or for somebody who may not edit: only
    an editor settles a conflict. A refusal when `since` is not an earlier
    version of the file. `user` is the person asking, so each save they made
    themselves, such as in another tab, is marked as theirs.
    """
    if since is None or not editor:
        return None
    if not repository.is_ancestor(since, repository.head_sha):
        return not_an_earlier_version()

    changes = record_changes_since(repository, record, since, repository.head_sha)

    return changed_since_data(changes.parts, user) | {"fields": changes.fields}


def changed_since_data(changed: DocumentChanges, user: User) -> dict:
    """Who changed what after the version an editor opened, as the API gives it.

    Each part names its save by its place in `commits`, so a save made of
    many parts is sent once. Each save carries `by_you`, true when the person
    asking made it, so the page says "you" rather than their own name.
    """
    return {
        "commits": [
            CommitSerializer(commit).data | {"by_you": saved_by(commit, user)}
            for commit in changed.commits
        ],
        "blocks": changed.blocks,
        "deleted": None
        if changed.deleted is None
        else [{"id": block, "commit": commit} for block, commit in changed.deleted],
        "unavailable": changed.unavailable,
    }


def saved_by(commit: Commit, user: User) -> bool:
    """Whether `user` made this save, by the email Turva wrote as its author.

    A save is attributed with the person's email when it is made, so one
    made before they changed their email is not matched, and is named as
    any other person's would be.
    """
    return commit.author_email.casefold() == user.email.casefold()


def editing_blocks(
    repository: SafetyFileRepository, document: SafetyDocument, payload: dict
) -> tuple[list[dict] | None, str | None]:
    """The blocks an editor works on, or why the document cannot be edited.

    Given only to someone who may edit, because a block holds the source,
    including the template notes the PDF hides. Call under the
    same snapshot as `read_document()`, so the blocks are those of the
    version shown.
    """
    if document.key in GENERATED_DOCUMENTS:
        return None, (
            "The hazard log is written by Turva from the hazards themselves, so it cannot be "
            "edited. Change a hazard instead."
        )
    if not payload.get("available"):
        return None, (
            "Turva cannot show this document faithfully, so it cannot be edited here. Ask an "
            "administrator to look at the safety file."
        )

    source = repository.committed_text(
        payload["source_commit"], payload["path"], max_bytes=MAX_SOURCE_BYTES
    )

    return editing_parts(
        source, site_reading_at(repository, payload["source_commit"]), what="document"
    )

"""Permission classes for the API.

`verified_required` is the template layer's equivalent; this is the same rule
expressed where DRF can enforce it.
"""

from __future__ import annotations

from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.permissions import BasePermission
from rest_framework.views import APIView

from app.safetyfiles.access import unreadable_in_own_organisation, visible_to
from app.safetyfiles.models import SafetyFile


class PrivateAPIView(APIView):
    """Never let evidence or organisation metadata outlive its access check in a cache."""

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response


class IsVerified(BasePermission):
    """Require a signed-in user who has confirmed their email address.

    Confirmation is what makes an attribution meaningful. A commit recording
    that `a.patel@trust.nhs.uk` accepted a residual risk is only evidence if
    someone demonstrated control of that address, so this gates everything that
    can write to a safety file.

    403 rather than the template layer's redirect: an API client cannot be sent
    to a notice page, and the message says what to do instead.
    """

    message = "Confirm your email address before creating or editing safety files."

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and user.is_verified)


class FileUnavailable(APIException):
    """A safety file whose repository cannot be read, told to a CSO in its organisation."""

    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = (
        "This safety file cannot be read, so Turva cannot check who may open it. "
        "Nothing is shown and nothing was saved. Ask an administrator to inspect "
        "its repository."
    )
    default_code = "file_unavailable"


def visible_file(user, slug: str) -> SafetyFile:
    """The safety file at `slug` that `user` may open, or why they cannot.

    The one lookup for every route that opens a file through `visible_to()`.

    Raises:
        FileUnavailable: The file is team-managed, its team cannot be read,
            its last committed team in Git names the organisation the index
            does, and `user` holds a current CSO appointment there
            (`unreadable_in_own_organisation()`).
        Http404: Otherwise, when `user` may not open it, so the answer
            never says whether a file exists.
    """
    found = visible_to(user).filter(slug=slug).first()
    if found is not None:
        return found

    if unreadable_in_own_organisation(user, slug):
        raise FileUnavailable()

    raise Http404

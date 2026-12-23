"""Listing, creating and viewing safety files."""

from __future__ import annotations

import logging

from django.contrib import messages
from django.http import HttpRequest, HttpResponse
from django.shortcuts import get_object_or_404, render

from app.accounts.decorators import verified_required
from app.safetyfiles.access import read_evidence
from app.safetyfiles.forms import SafetyFileForm
from app.safetyfiles.services import visible_to
from safety_file.errors import SafetyFileError

logger = logging.getLogger(__name__)


@verified_required
def safety_file_list(request: HttpRequest) -> HttpResponse:
    """The signed-in user's safety files."""
    safety_files = visible_to(request.user).select_related("owner")
    return render(
        request,
        "safetyfiles/list.html",
        {
            "safety_files": safety_files,
            "owned_count": safety_files.filter(owner=request.user).count(),
        },
    )


@verified_required
def safety_file_create(request: HttpRequest) -> HttpResponse:
    """The older server-rendered create page, which no longer creates anything.

    Creating a safety file needs an organisation chosen from the creator's
    own current CSO appointments, and this page only takes a typed one. So a
    save is refused with a message, rather than writing a file outside the
    rule that `create_safety_file()` keeps.
    """
    if request.method == "POST":
        form = SafetyFileForm(request.POST)
        messages.error(request, "Create safety files from the Safety files page.")
    else:
        form = SafetyFileForm()

    return render(request, "safetyfiles/create.html", {"form": form})


@verified_required
def safety_file_detail(request: HttpRequest, slug: str) -> HttpResponse:
    """One safety file, read from its repository rather than from the index.

    The counts and history shown here come from the Git repository, not from
    the database. That is deliberate and worth the extra filesystem work: it
    means the page cannot show a stale or invented figure, and if the index and
    the repository ever disagree, the page tells the truth.
    """
    safety_file = get_object_or_404(visible_to(request.user), slug=slug)

    context: dict[str, object] = {"safety_file": safety_file}

    if not safety_file.exists_on_disk:
        # The index knows about a repository that is not there. Surfaced rather
        # than 500-ing, because the likely causes - a restore that missed the
        # volume, a half-failed creation - need a human, and the message should
        # say which.
        context["repository_missing"] = True
        return render(request, "safetyfiles/detail.html", context, status=200)

    try:
        with read_evidence(safety_file, request.user) as repository:
            hazards = repository.hazards()
            context |= {
                "hazards": hazards,
                "mitigations": repository.mitigations(),
                "blocking": [h for h in hazards if h.status == "open" and h.requires_elimination],
                "history": repository.history(limit=10),
                "problems": repository.validate(),
                "head_sha": repository.head_sha,
            }
    except SafetyFileError, OSError:
        logger.exception("Could not read safety file %s", safety_file.pk)
        context["repository_problem"] = True
        return render(request, "safetyfiles/detail.html", context, status=503)
    return render(request, "safetyfiles/detail.html", context)

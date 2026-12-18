"""A safety file's NDA setting, changed by a CSO named on its team (ADR 0011).

The storage layer records the setting in Git; this module adds who may change
it, through the shared access services, and writes under the same row locks
and opened-version check as every other evidence write.
"""

from __future__ import annotations

from django.core.exceptions import PermissionDenied

from app.accounts.models import User
from app.safetyfiles.access import can_set_confidentiality, edit_evidence
from app.safetyfiles.models import SafetyFile
from app.safetyfiles.services import author_for


def set_confidentiality(
    safety_file: SafetyFile,
    actor: User,
    *,
    under_nda: bool,
    reason: str,
    expected_head: str,
) -> tuple[bool, str]:
    """Turn the NDA setting on, or off with a reason. Returns it, and the new version."""
    with edit_evidence(safety_file, actor, expected_head) as repository:
        if not can_set_confidentiality(safety_file, actor, repository):
            raise PermissionDenied(
                "Only a CSO named on this safety file's clinical safety team may change its NDA setting."
            )

        repository.set_confidentiality(under_nda=under_nda, reason=reason, author=author_for(actor))

        return repository.under_nda, repository.head_sha

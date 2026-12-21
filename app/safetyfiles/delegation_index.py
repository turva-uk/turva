"""The database index of each file's delegations, rebuilt from Git (ADR 0016).

Git is the record. This index only lets the inbox find the files that may
hold a person's delegations without opening every file, so it is replaced
wholesale from the file each time, never edited row by row.
"""

from __future__ import annotations

from django.db import transaction

from app.safetyfiles.models import IndexedDelegation, SafetyFile
from safety_file.delegation import Delegations


def index_delegations(safety_file: SafetyFile, delegations: Delegations) -> None:
    """Replace the file's indexed delegations with those the file records.

    Args:
        safety_file: The file's index row.
        delegations: Every delegation the file records, removed ones included.
    """
    rows = [
        IndexedDelegation(
            safety_file=safety_file,
            delegation_id=value.id,
            mitigation_id=value.mitigation_id,
            user_id=value.person.user_id,
            active=value.active,
        )
        for value in delegations.delegations
    ]

    with transaction.atomic():
        IndexedDelegation.objects.filter(safety_file=safety_file).delete()
        IndexedDelegation.objects.bulk_create(rows)

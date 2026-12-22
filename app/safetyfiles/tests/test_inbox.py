"""TH-006: the inbox lists a member's delegations, and which they have not opened (ADR 0016)."""

from __future__ import annotations

import uuid
from io import StringIO

import pytest
from django.core.management import call_command

from app.api.tests.test_organisations import team_context
from app.api.tests.test_safety_files import make_user
from app.safetyfiles.inbox import Actor, mark_seen, mitigations_given_to
from app.safetyfiles.models import DelegationSeen, IndexedDelegation
from app.safetyfiles.tests.test_mitigation_members import context, give, take_back

pytestmark = pytest.mark.django_db

__all__ = ["context", "team_context"]


def listed(user: Actor) -> list[tuple[str, bool]]:
    return [(item.mitigation_id, item.new) for item in mitigations_given_to(user)]


def test_a_delegation_is_new_until_its_member_opens_it(context):
    give(context)
    engineer = context["engineer"]
    before = listed(engineer)

    marked = mark_seen(context["file"], engineer, "MIT-001")

    assert before == [("MIT-001", True)]
    assert marked is True
    assert listed(engineer) == [("MIT-001", False)]


def test_opening_it_twice_keeps_one_mark(context):
    give(context)

    mark_seen(context["file"], context["engineer"], "MIT-001")
    mark_seen(context["file"], context["engineer"], "MIT-001")

    assert DelegationSeen.objects.filter(user=context["engineer"]).count() == 1


def test_new_delegations_come_before_opened_ones(context):
    give(context)
    give(context, mitigation_id="MIT-002")

    mark_seen(context["file"], context["engineer"], "MIT-001")

    assert listed(context["engineer"]) == [("MIT-002", True), ("MIT-001", False)]


def test_a_removed_delegation_leaves_the_list_at_once_seen_or_not(context):
    give(context)
    give(context, mitigation_id="MIT-002")
    mark_seen(context["file"], context["engineer"], "MIT-002")

    take_back(context)
    take_back(context, mitigation_id="MIT-002")

    assert listed(context["engineer"]) == []


def test_delegating_again_after_removing_access_is_new_again(context):
    give(context)
    mark_seen(context["file"], context["engineer"], "MIT-001")
    take_back(context)

    give(context)

    assert listed(context["engineer"]) == [("MIT-001", True)]


def test_one_members_mark_leaves_anothers_alone(context):
    second = context["members"][2]
    give(context)
    give(context, membership=second)

    mark_seen(context["file"], context["engineer"], "MIT-001")

    assert listed(context["engineer"]) == [("MIT-001", False)]
    assert listed(second.user) == [("MIT-001", True)]


@pytest.mark.parametrize("who", ["owner", "colleague", "admin", "outsider"])
def test_only_the_mitigations_member_marks_it_seen(context, who):
    context["outsider"] = make_user("outsider@example.org")
    give(context)

    marked = mark_seen(context["file"], context[who], "MIT-001")

    assert marked is False
    assert not DelegationSeen.objects.exists()
    assert listed(context["engineer"]) == [("MIT-001", True)]


def test_a_member_whose_access_was_removed_marks_nothing(context):
    give(context)
    take_back(context)

    assert mark_seen(context["file"], context["engineer"], "MIT-001") is False
    assert not DelegationSeen.objects.exists()


def test_rebuilding_the_index_keeps_the_seen_marks(context):
    give(context)
    mark_seen(context["file"], context["engineer"], "MIT-001")

    call_command("reindex_safety_files", owner=context["admin"].email, stdout=StringIO())

    assert listed(context["engineer"]) == [("MIT-001", False)]


def test_a_stale_index_row_lists_nothing(context):
    """The index narrows which files to open; only the file grants."""
    IndexedDelegation.objects.create(
        safety_file=context["file"],
        delegation_id=uuid.uuid4(),
        mitigation_id="MIT-001",
        user_id=context["engineer"].pk,
        active=True,
    )

    assert listed(context["engineer"]) == []

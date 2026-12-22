"""The inbox's sources: each counts its own kind of thing, and the empty ones are left out."""

from __future__ import annotations

import pytest

from app.api.tests.test_organisations import team_context
from app.inbox.sources import InboxSource, Kind, SourceCount, waiting_for
from app.safetyfiles.inbox import mark_seen
from app.safetyfiles.tests.test_mitigation_members import context, give

__all__ = ["context", "team_context"]


def test_each_source_with_anything_waiting_is_counted_and_the_rest_left_out():
    sources = (
        InboxSource(key="first", kind=Kind.NOTICE, count=lambda actor: 2),
        InboxSource(key="empty", kind=Kind.NOTICE, count=lambda actor: 0),
        InboxSource(key="second", kind=Kind.TASK, count=lambda actor: 3),
    )

    found = waiting_for(object(), sources)

    assert found == [
        SourceCount(source="first", kind=Kind.NOTICE, count=2),
        SourceCount(source="second", kind=Kind.TASK, count=3),
    ]


@pytest.mark.django_db
def test_a_delegation_notice_waits_until_its_member_opens_it(context):
    give(context)
    give(context, mitigation_id="MIT-002")
    engineer = context["engineer"]
    before = waiting_for(engineer)

    mark_seen(context["file"], engineer, "MIT-001")
    mark_seen(context["file"], engineer, "MIT-002")

    assert before == [SourceCount(source="delegation_notice", kind=Kind.NOTICE, count=2)]
    assert waiting_for(engineer) == []

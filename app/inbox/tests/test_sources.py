"""The inbox's sources: each counts its rows still to do, and the empty ones are left out."""

from __future__ import annotations

import pytest
from django.contrib.auth.models import AnonymousUser

from app.api.tests.test_organisations import team_context
from app.inbox.sources import InboxSource, Kind, SourceCount, waiting_for
from app.safetyfiles.inbox import inbox_items, mark_seen
from app.safetyfiles.tests.test_member_evidence import give_back, submit, verify
from app.safetyfiles.tests.test_mitigation_members import context, give

__all__ = ["context", "team_context"]


def test_each_source_with_anything_waiting_is_counted_and_the_rest_left_out():
    sources = (
        InboxSource(key="first", kind=Kind.NOTICE, count=lambda items: 2),
        InboxSource(key="empty", kind=Kind.NOTICE, count=lambda items: 0),
        InboxSource(key="second", kind=Kind.TASK, count=lambda items: 3),
    )

    found = waiting_for(AnonymousUser(), sources)

    assert found == [
        SourceCount(source="first", kind=Kind.NOTICE, count=2),
        SourceCount(source="second", kind=Kind.TASK, count=3),
    ]


def total(user) -> int:
    return sum(value.count for value in waiting_for(user))


def heavy(user) -> int:
    return sum(1 for item in inbox_items(user) if item.to_do)


@pytest.mark.django_db
def test_a_delegation_is_counted_until_its_member_sends_evidence_not_when_opened(context):
    give(context)
    give(context, mitigation_id="MIT-002")
    engineer = context["engineer"]

    mark_seen(context["file"], engineer, "MIT-001")
    mark_seen(context["file"], engineer, "MIT-002")
    after_opening = waiting_for(engineer)
    submit(context)

    assert after_opening == [SourceCount(source="evidence_to_give", kind=Kind.TASK, count=2)]
    assert waiting_for(engineer) == [
        SourceCount(source="evidence_to_give", kind=Kind.TASK, count=1)
    ]


@pytest.mark.django_db
def test_waiting_evidence_is_counted_for_a_cso_until_decided_not_when_opened(context):
    give(context)
    sent, _record, _head = submit(context)
    before = waiting_for(context["owner"])

    verify(context, sent.id)

    assert before == [SourceCount(source="evidence_to_decide", kind=Kind.TASK, count=1)]
    assert waiting_for(context["owner"]) == []


@pytest.mark.django_db
def test_verified_evidence_is_a_notice_until_its_member_opens_it(context):
    give(context)
    sent, _record, _head = submit(context)
    verify(context, sent.id)
    before = waiting_for(context["engineer"])

    mark_seen(context["file"], context["engineer"], "MIT-001")

    assert before == [SourceCount(source="evidence_verified", kind=Kind.NOTICE, count=1)]
    assert waiting_for(context["engineer"]) == []


@pytest.mark.django_db
def test_the_envelope_counts_exactly_the_heavy_rows(context):
    second = context["members"][2]
    give(context)
    give(context, mitigation_id="MIT-002")
    give(context, membership=second)
    first, _record, _head = submit(context)
    give_back(context, first.id)
    submit(context, actor=second.user)
    counts = {who: (total(context[who]), heavy(context[who])) for who in ("owner", "engineer")}

    assert counts["owner"] == (1, 1)
    assert counts["engineer"] == (2, 2)

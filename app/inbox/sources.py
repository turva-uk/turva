"""The sources of the inbox: what each feature says is waiting on somebody.

**Nothing is copied into an inbox table.** Each source answers from its own
feature's records, so the count cannot drift from the thing it counts, and
no feature has to remember to keep a copy in step.

**Each source says which kind of thing it holds.** A notice, such as "a
mitigation has been delegated to you", waits until its person opens it. A
task, such as returning evidence for a mitigation, waits until it is done,
since a task opened and then forgotten is still work nobody is doing.

**A source never returns anything a person wrote.** It counts; the words
stay on the feature's own page, behind that page's access checks.

A new source is an `InboxSource` added to `SOURCES`, and its key added to
the frontend's `lib/inbox`.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from enum import StrEnum

from app.safetyfiles.inbox import (
    Actor,
    evidence_returned_to,
    evidence_to_decide,
    mitigations_given_to,
)


class Kind(StrEnum):
    """What takes a source's things off the count."""

    #: Waits until its person opens it.
    NOTICE = "notice"
    #: Waits until it is done.
    TASK = "task"


@dataclass(frozen=True)
class InboxSource:
    """One feature's answer to "what is waiting on this person?".

    Attributes:
        key: The source's name, which the frontend knows it by.
        kind: Whether its things clear on opening or on being done.
        count: How many things are waiting on the person given.
    """

    key: str
    kind: Kind
    count: Callable[[Actor], int]


@dataclass(frozen=True)
class SourceCount:
    """How many things one source has waiting on a person.

    Attributes:
        source: The source's key.
        kind: The source's kind.
        count: How many are waiting, never zero.
    """

    source: str
    kind: Kind
    count: int


def _delegation_notices(actor: Actor) -> int:
    """Delegations made to the person that they have not yet opened."""
    return sum(1 for item in mitigations_given_to(actor) if item.new)


def _evidence_to_decide(actor: Actor) -> int:
    """Members' evidence waiting for the person, as a CSO on its file's team, to decide."""
    return len(evidence_to_decide(actor))


def _evidence_returned(actor: Actor) -> int:
    """The person's evidence a CSO returned, which they have not sent again."""
    return len(evidence_returned_to(actor))


#: Every source, in the order the inbox shows them.
SOURCES: tuple[InboxSource, ...] = (
    InboxSource(key="delegation_notice", kind=Kind.NOTICE, count=_delegation_notices),
    InboxSource(key="evidence_to_decide", kind=Kind.TASK, count=_evidence_to_decide),
    InboxSource(key="evidence_returned", kind=Kind.TASK, count=_evidence_returned),
)


def waiting_for(actor: Actor, sources: Sequence[InboxSource] = SOURCES) -> list[SourceCount]:
    """What each source has waiting on the person, leaving out the empty ones.

    Args:
        actor: The signed-in account.
        sources: The sources to ask. Every registered one unless a test
            says otherwise.

    Returns:
        One count for each source with anything waiting.
    """
    found: list[SourceCount] = []

    for source in sources:
        count = source.count(actor)
        if count > 0:
            found.append(SourceCount(source=source.key, kind=source.kind, count=count))

    return found

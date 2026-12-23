"""The sources of the inbox: what each kind of row still waiting on somebody counts.

**Nothing is copied into an inbox table.** Each source counts the rows of
the inbox's one list, `inbox_items`, still to do, so the envelope's number
is always the number of rows the inbox draws heavy, and cannot drift from
the records the list is read from.

**Each source says which kind of thing it holds.** A notice, such as "your
evidence was verified", waits until its person opens it. A task, such as
giving evidence for a mitigation, waits until it is done, since a task
opened and then forgotten is still work nobody is doing. The list decides
which rows are to do; the kind tells the envelope why.

**A source never returns anything a person wrote.** It counts; the words
stay on the feature's own page, behind that page's access checks.

A new source is an `InboxSource` added to `SOURCES`, and its key added to
the frontend's `lib/inbox`.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from enum import StrEnum

from app.safetyfiles.inbox import Actor, Ask, InboxItem, inbox_items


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
        count: How many of the person's rows it has waiting, given
            their whole list.
    """

    key: str
    kind: Kind
    count: Callable[[Sequence[InboxItem]], int]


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


def _rows_to_do(ask: Ask) -> Callable[[Sequence[InboxItem]], int]:
    """Count the rows still to do that ask one thing."""

    def count(items: Sequence[InboxItem]) -> int:
        return sum(1 for item in items if item.to_do and item.ask == ask)

    return count


#: Every source, in the order the inbox shows them. Together they count
#: every ask that can be to do, so the total is every heavy row.
SOURCES: tuple[InboxSource, ...] = (
    InboxSource(key="evidence_to_give", kind=Kind.TASK, count=_rows_to_do("give_evidence")),
    InboxSource(key="evidence_to_decide", kind=Kind.TASK, count=_rows_to_do("verify_evidence")),
    InboxSource(key="evidence_returned", kind=Kind.TASK, count=_rows_to_do("give_evidence_again")),
    InboxSource(key="evidence_verified", kind=Kind.NOTICE, count=_rows_to_do("evidence_verified")),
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
    # One read of the list, which every source counts from.
    items = inbox_items(actor)
    found: list[SourceCount] = []

    for source in sources:
        count = source.count(items)
        if count > 0:
            found.append(SourceCount(source=source.key, kind=source.kind, count=count))

    return found

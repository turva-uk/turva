"""What is waiting on the signed-in person, for the envelope in the ribbon.

Each person gets only their own count, with no file or ID in the request,
so the one authorisation decision is that they are a verified account.
"""

from __future__ import annotations

from dataclasses import asdict

from rest_framework.request import Request
from rest_framework.response import Response

from app.api.views import RepositoryView
from app.inbox.sources import waiting_for
from app.safetyfiles.inbox import inbox_items


class InboxView(RepositoryView):
    """The total waiting on the signed-in person, and the count from each source."""

    def get(self, request: Request) -> Response:
        found = waiting_for(request.user)

        return Response(
            {
                "total": sum(value.count for value in found),
                "sources": [
                    {"source": value.source, "kind": value.kind.value, "count": value.count}
                    for value in found
                ],
            }
        )


class InboxItemsView(RepositoryView):
    """Everything the signed-in person is asked to do, as one list, for the inbox page.

    Like the count, it takes no file or ID: each row holds only what its
    file confirms is the person's to act on, so the one authorisation
    decision is that they are a verified account. It names no reason for
    a return: that shows only on the member's own page (ADR 0018).
    """

    def get(self, request: Request) -> Response:
        return Response({"items": [asdict(item) for item in inbox_items(request.user)]})

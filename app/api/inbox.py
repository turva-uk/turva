"""What is waiting on the signed-in person, for the envelope in the ribbon.

Each person gets only their own count, with no file or ID in the request,
so the one authorisation decision is that they are a verified account.
"""

from __future__ import annotations

from rest_framework.request import Request
from rest_framework.response import Response

from app.api.views import RepositoryView
from app.inbox.sources import waiting_for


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

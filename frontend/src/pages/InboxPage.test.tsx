import { act, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { inboxCountChanged } from "../lib/inbox";
import { renderWithRouter } from "../test/test-utils";
import { InboxPage } from "./InboxPage";

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function item(id: string, title: string, isNew: boolean) {
  return {
    slug: "demo",
    file_name: "Fictional demo file",
    mitigation_id: id,
    title,
    status: "proposed",
    new: isNew,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("fetches its list again when the envelope's count changes, keeping the old one meanwhile", async () => {
  let finish!: (response: Response) => void;
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(
      json({ mitigations: [item("MIT-001", "Fictional daily check", false)] }),
    )
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
  vi.stubGlobal("fetch", fetchMock);
  renderWithRouter(<InboxPage />);
  expect(await screen.findByText("MIT-001: Fictional daily check")).toBeInTheDocument();

  act(() => inboxCountChanged());

  // Still the old list, with no spinner, while the new one is fetched.
  expect(screen.getByText("MIT-001: Fictional daily check")).toBeInTheDocument();
  expect(screen.queryByText("Loading your inbox")).not.toBeInTheDocument();
  await act(async () => {
    finish(
      json({
        mitigations: [
          item("MIT-002", "Fictional weekly audit", true),
          item("MIT-001", "Fictional daily check", false),
        ],
      }),
    );
  });
  expect(await screen.findByText("MIT-002: Fictional weekly audit")).toBeInTheDocument();
  expect(screen.getByText("New")).toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

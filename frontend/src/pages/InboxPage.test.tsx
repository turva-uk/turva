import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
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

const NO_EVIDENCE = { to_decide: [], returned: [] };

/** Answers each list by its path, so the two fetches never depend on their order. */
function lists(given: () => Promise<Response>, evidence: () => Promise<Response>) {
  return vi.fn((url: string) => (url.endsWith("/inbox/evidence/") ? evidence() : given()));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("fetches its lists again when the envelope's count changes, keeping the old ones meanwhile", async () => {
  let finish!: (response: Response) => void;
  const given = vi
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
  const evidence = vi.fn(() => Promise.resolve(json(NO_EVIDENCE)));
  vi.stubGlobal("fetch", lists(given, evidence));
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
  expect(given).toHaveBeenCalledTimes(2);
  expect(evidence).toHaveBeenCalledTimes(2);
});

const WAITING = {
  slug: "demo",
  file_name: "Fictional demo file",
  mitigation_id: "MIT-003",
  title: "Fictional handover check",
  sent_by: "Priya Shah",
  sent_at: "2026-12-22T10:00:00+00:00",
};
const RETURNED = {
  slug: "demo",
  file_name: "Fictional demo file",
  mitigation_id: "MIT-004",
  title: "Fictional alert test",
  returned_at: "2026-12-22T11:00:00+00:00",
  reason: "Fictional: name the test dates.",
};

function withEvidence(body: unknown) {
  vi.stubGlobal(
    "fetch",
    lists(
      () => Promise.resolve(json({ mitigations: [] })),
      () => Promise.resolve(json(body)),
    ),
  );
  renderWithRouter(
    <Routes>
      <Route path="/inbox" element={<InboxPage />} />
      <Route path="/safety-files/:slug/mitigations/:id" element={<p>CSO page</p>} />
      <Route path="/safety-files/:slug/mitigations/:id/member" element={<p>Member page</p>} />
    </Routes>,
    { initialRoute: "/inbox" },
  );
}

it("lists a member's waiting evidence for a CSO, opening the mitigation's page", async () => {
  withEvidence({ to_decide: [WAITING], returned: [] });

  const table = await screen.findByRole("table", { name: "Evidence to verify or return" });
  expect(
    screen.getByRole("heading", { name: "Evidence to verify or return" }),
  ).toBeInTheDocument();
  expect(within(table).getByText("Priya Shah")).toBeInTheDocument();
  expect(screen.queryByText("Nothing is waiting for you.")).not.toBeInTheDocument();
  await userEvent.click(within(table).getByText("MIT-003: Fictional handover check"));

  expect(await screen.findByText("CSO page")).toBeInTheDocument();
});

it("lists a member's returned evidence, marked Returned, opening their page", async () => {
  withEvidence({ to_decide: [], returned: [RETURNED] });

  const table = await screen.findByRole("table", { name: "Evidence returned to you" });
  expect(within(table).getByText("Returned")).toBeInTheDocument();
  expect(within(table).getByText("Fictional: name the test dates.")).toBeInTheDocument();
  await userEvent.click(within(table).getByText("MIT-004: Fictional alert test"));

  expect(await screen.findByText("Member page")).toBeInTheDocument();
});

it("says nothing is waiting only when every list is empty", async () => {
  withEvidence(NO_EVIDENCE);

  expect(await screen.findByText("Nothing is waiting for you.")).toBeInTheDocument();
  expect(screen.queryByRole("table")).not.toBeInTheDocument();
});

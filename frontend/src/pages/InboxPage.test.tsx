import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import type { InboxItem } from "../api/types";
import { inboxCountChanged } from "../lib/inbox";
import { mutedTextColourValues } from "../theme";
import { renderWithRouter } from "../test/test-utils";
import { InboxPage } from "./InboxPage";

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function row(values: Partial<InboxItem>): InboxItem {
  return {
    ask: "give_evidence",
    opens: "member",
    slug: "demo",
    file_name: "Fictional demo file",
    mitigation_id: "MIT-001",
    title: "Fictional daily check",
    sent_from: "Dr Fictional Officer",
    at: "2026-12-22T09:00:00+00:00",
    to_do: false,
    ...values,
  };
}

const WAITING = row({
  ask: "verify_evidence",
  opens: "mitigation",
  mitigation_id: "MIT-003",
  title: "Fictional handover check",
  sent_from: "Priya Shah",
  at: "2026-12-22T10:00:00+00:00",
  to_do: true,
});
const SENT = row({
  ask: "waiting_for_cso",
  mitigation_id: "MIT-004",
  title: "Fictional alert test",
  file_name: "Fictional second file",
  at: "2026-12-22T11:00:00+00:00",
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function open(items: InboxItem[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(json({ items }))),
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

it("shows one list with Ask, Regarding, Safety file and From, in the server's order", async () => {
  open([SENT, WAITING]);

  const table = await screen.findByRole("table", { name: "Inbox" });
  const headers = within(table)
    .getAllByRole("columnheader")
    .map((header) => header.textContent?.trim());
  expect(headers).toEqual(["Ask", "Regarding", "Safety file", "From"]);
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows.map((value) => within(value).getAllByRole("cell")[1]?.textContent)).toEqual([
    "MIT-004: Fictional alert test",
    "MIT-003: Fictional handover check",
  ]);
  expect(within(table).getByText("Priya Shah")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
  expect(screen.queryByText("New")).not.toBeInTheDocument();
});

it("draws a row to do heavy, and names it so in its button", async () => {
  open([WAITING, SENT]);

  expect(
    await screen.findByRole("button", { name: "To do: Verify evidence" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Waiting for a CSO" })).toBeInTheDocument();
  // Every cell of the row to do, and none of the one done.
  for (const text of [
    "Verify evidence",
    "MIT-003: Fictional handover check",
    "Fictional demo file",
    "Priya Shah",
  ])
    expect(screen.getByText(text)).toHaveStyle({ fontWeight: "800" });
  for (const text of [
    "Waiting for a CSO",
    "MIT-004: Fictional alert test",
    "Fictional second file",
  ])
    expect(screen.getByText(text)).toHaveStyle({ fontWeight: "500" });
});

it("says each Ask in words", async () => {
  open([
    row({ ask: "give_evidence", mitigation_id: "MIT-001" }),
    row({ ask: "waiting_for_cso", mitigation_id: "MIT-002" }),
    row({ ask: "give_evidence_again", mitigation_id: "MIT-003" }),
    row({ ask: "evidence_verified", mitigation_id: "MIT-004" }),
    row({ ask: "verify_evidence", mitigation_id: "MIT-005" }),
    row({ ask: "evidence_returned", mitigation_id: "MIT-006" }),
    row({ ask: "access_removed", mitigation_id: "MIT-007" }),
  ]);

  for (const words of [
    "Give evidence",
    "Waiting for a CSO",
    "Give evidence again",
    "Evidence verified",
    "Verify evidence",
    "Evidence returned",
    "Access removed",
  ]) {
    expect(await screen.findByRole("button", { name: words })).toBeInTheDocument();
  }
});

it("opens the mitigation's page for a CSO's row, decided or not", async () => {
  open([WAITING]);

  await userEvent.click(await screen.findByRole("button", { name: /Verify evidence/ }));

  expect(await screen.findByText("CSO page")).toBeInTheDocument();
});

it("opens the mitigation's page for evidence a CSO has verified, not the member's", async () => {
  open([row({ ask: "evidence_verified", opens: "mitigation" })]);

  await userEvent.click(await screen.findByRole("button", { name: "Evidence verified" }));

  expect(await screen.findByText("CSO page")).toBeInTheDocument();
});

it("opens the member's own page for a mitigation given to them", async () => {
  open([SENT]);

  await userEvent.click(await screen.findByRole("button", { name: "Waiting for a CSO" }));

  expect(await screen.findByText("Member page")).toBeInTheDocument();
});

it("draws a row without access paler, saying so, and opens only a pop-up", async () => {
  const kept = row({
    ask: "access_removed",
    mitigation_id: "MIT-008",
    title: "Fictional old check",
  });
  const fetched = vi.fn(() => Promise.resolve(json({ items: [kept] })));
  vi.stubGlobal("fetch", fetched);
  renderWithRouter(
    <Routes>
      <Route path="/inbox" element={<InboxPage />} />
      <Route path="/safety-files/:slug/mitigations/:id/member" element={<p>Member page</p>} />
    </Routes>,
    { initialRoute: "/inbox" },
  );
  const user = userEvent.setup();

  const button = await screen.findByRole("button", { name: "Access removed" });
  for (const text of ["Access removed", "MIT-008: Fictional old check", "Fictional demo file"])
    expect(screen.getByText(text)).toHaveStyle({ color: mutedTextColourValues.light });
  await user.click(button);

  const dialog = await screen.findByRole("dialog", { name: "MIT-008: Fictional old check" });
  expect(dialog).toHaveTextContent("You no longer have access");
  expect(screen.queryByText("Member page")).not.toBeInTheDocument();
  // Only the list was fetched: the pop-up asks the server nothing.
  expect(fetched).toHaveBeenCalledTimes(1);
  await user.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("names a row whose mitigation has gone by its ID alone", async () => {
  open([row({ ask: "access_removed", mitigation_id: "MIT-009", title: "" })]);

  expect(await screen.findByText("MIT-009")).toBeInTheDocument();
});

it("searches the rows, as other lists do", async () => {
  open([WAITING, SENT]);
  const user = userEvent.setup();
  await screen.findByRole("table", { name: "Inbox" });

  await user.click(screen.getByLabelText("Open search"));
  await user.type(screen.getByLabelText("Search"), "Priya");

  expect(await screen.findByText("MIT-003: Fictional handover check")).toBeInTheDocument();
  expect(screen.queryByText("MIT-004: Fictional alert test")).not.toBeInTheDocument();
});

it("offers a filter by Ask, Regarding, Safety file, From and whether it is to do", async () => {
  open([WAITING, SENT]);
  const user = userEvent.setup();
  await screen.findByRole("table", { name: "Inbox" });

  await user.click(screen.getByRole("button", { name: "Filter your inbox" }));
  await user.click(screen.getByLabelText("Filter your inbox", { selector: "input" }));

  // One choice from each group: Ask, Regarding, Safety file, From and To do.
  for (const choice of [
    "Verify evidence",
    "MIT-004: Fictional alert test",
    "Fictional second file",
    "Priya Shah",
    "Done",
  ]) {
    expect(await screen.findByRole("option", { name: choice })).toBeInTheDocument();
  }
  await user.click(await screen.findByRole("option", { name: "To do" }));
  const table = screen.getByRole("table", { name: "Inbox" });
  expect(
    await within(table).findByText("MIT-003: Fictional handover check"),
  ).toBeInTheDocument();
  expect(within(table).queryByText("MIT-004: Fictional alert test")).not.toBeInTheDocument();
});

it("fetches the list again when the envelope's count changes, keeping the old one meanwhile", async () => {
  let finish!: (response: Response) => void;
  const fetched = vi
    .fn()
    .mockResolvedValueOnce(json({ items: [row({})] }))
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
  vi.stubGlobal("fetch", fetched);
  renderWithRouter(<InboxPage />);
  expect(await screen.findByText("MIT-001: Fictional daily check")).toBeInTheDocument();

  act(() => inboxCountChanged());

  // Still the old list, with no spinner, while the new one is fetched.
  expect(screen.getByText("MIT-001: Fictional daily check")).toBeInTheDocument();
  expect(screen.queryByText("Loading your inbox")).not.toBeInTheDocument();
  await act(async () => {
    finish(json({ items: [WAITING, row({})] }));
  });
  expect(await screen.findByText("MIT-003: Fictional handover check")).toBeInTheDocument();
  expect(fetched).toHaveBeenCalledTimes(2);
  expect(String(fetched.mock.calls[0]?.[0])).toContain("/inbox/items/");
});

it("says nothing is waiting when the list is empty", async () => {
  open([]);

  expect(await screen.findByText("Nothing is waiting for you.")).toBeInTheDocument();
});

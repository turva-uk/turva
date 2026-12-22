import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import type { MemberMitigation, Mitigation } from "../api/types";
import { expectDirectlyBelowTitle, renderWithRouter } from "../test/test-utils";
import { MemberMitigationPage } from "./MemberMitigationPage";

const mitigation: Mitigation = {
  id: "MIT-001",
  title: "Fictional daily safety-netting",
  owner: "cso@example.org",
  status: "proposed",
  control_type: "procedural",
  created: "2026-11-11",
  updated: "2026-11-11",
  hazards: ["HAZ-001"],
  evidence: "A fictional report.",
  body: "",
};

/** Answers a send of evidence with this status; the page's own reads answer as usual. */
function serve(ask: string, sendStatus = 201) {
  const body: MemberMitigation = {
    safety_file: { name: "Fictional deployment", slug: "demo" },
    mitigation,
    ask,
    submissions: [],
    head_sha: "a".repeat(40),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/seen/")) return new Response(null, { status: 204 });
      if (init?.method === "POST") {
        return new Response(JSON.stringify({ detail: "The safety file changed." }), {
          status: sendStatus,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
}

function open() {
  renderWithRouter(<MemberMitigationPage />, {
    initialRoute: "/safety-files/demo/mitigations/MIT-001/member",
    routePath: "/safety-files/:slug/mitigations/:mitigationId/member",
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("shows what the member was asked to do, keeping the lines the CSO typed", async () => {
  serve("Check the daily report.\nTell me if an alert is missed.");

  open();

  expect(
    await screen.findByRole("heading", { name: "What you have been asked to do" }),
  ).toBeInTheDocument();
  const ask = screen.getByText(/Check the daily report\./);
  expect(ask.textContent).toBe("Check the daily report.\nTell me if an alert is missed.");
  expect(ask).toHaveStyle({ whiteSpace: "pre-wrap" });
});

it("leaves the section out when the ask is empty", async () => {
  serve("  ");

  open();

  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: `${mitigation.id}: ${mitigation.title}`,
    }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "What you have been asked to do" }),
  ).not.toBeInTheDocument();
});

it("says what needs attention directly below the title, though the form is further down", async () => {
  serve("Check the daily report.");
  const user = userEvent.setup();

  open();
  await user.click(await screen.findByRole("button", { name: "Send evidence" }));

  const status = await screen.findByTestId("form-status");
  expect(status).toHaveTextContent("Please check the highlighted fields");
  expect(status).toHaveFocus();
  expectDirectlyBelowTitle(status);
});

it("says why a send was refused directly below the title, keeping the draft", async () => {
  serve("Check the daily report.", 409);
  const user = userEvent.setup();

  open();
  const statement = await screen.findByRole("textbox", { name: /^Evidence/ });
  await user.type(statement, "Daily report switched on.");
  await user.click(screen.getByRole("button", { name: "Send evidence" }));

  const refused = await screen.findByRole("alert");
  expect(refused).toHaveTextContent("Evidence not sent");
  expect(refused).toHaveTextContent("MIT-001 changed after you opened it");
  expectDirectlyBelowTitle(refused);
  expect(statement).toHaveValue("Daily report switched on.");
});

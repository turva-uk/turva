import { screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { MemberMitigation, Mitigation } from "../api/types";
import { renderWithRouter } from "../test/test-utils";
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

function serve(ask: string) {
  const body: MemberMitigation = {
    safety_file: { name: "Fictional deployment", slug: "demo" },
    mitigation,
    ask,
    head_sha: "a".repeat(40),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.endsWith("/seen/")
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify(body), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
    ),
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

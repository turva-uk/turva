import { MantineProvider } from "@mantine/core";
import { act, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import { HazardDetailPage } from "./HazardDetailPage";
import { PageMessageProvider } from "../components/page-message";
import { expectDirectlyBelowTitle, expectHoverHint } from "../test/test-utils";

/** A hazard as the API sends it, with `overrides` on top. */
function detail(overrides: Record<string, unknown> = {}) {
  return {
    ...{
      safety_file: { name: "Demo" },
      hazard: {
        id: "HAZ-001",
        title: "Delayed escalation",
        status: "open",
        owner: "cso@example.org",
        initial: {
          severity: 4,
          likelihood: 3,
          risk_level: 3,
          risk_label: "Undesirable",
        },
        residual: {
          severity: 4,
          likelihood: 1,
          risk_level: 2,
          risk_label: "Acceptable if cost of reduction exceeds benefit",
        },
        cause: "Batch review",
        effect: "Delayed treatment",
        harm: "Avoidable stroke",
        justification: "Daily review",
        body: '<script>alert("untrusted evidence")</script>',
        // The hazard names the mitigations it relies on, as the API sends.
        mitigations: ["MIT-001"],
      },
      mitigations: [
        {
          id: "MIT-001",
          title: "Daily review",
          evidence: "Pilot evidence",
          status: "implemented",
          control_type: "procedural",
          owner: "cso@example.org",
          body: "",
        },
      ],
      problems: [],
      history: [],
      head_sha: "abc123",
      // The server's reader refuses raw HTML, and sends the narrative as text.
      narrative_reading: {
        available: false,
        reason: "unsupported-formatting",
        message: "Turva cannot faithfully display this narrative's formatting.",
        source: '<script>alert("untrusted evidence")</script>\n',
        blocks: [],
        unsupported: 0,
      },
    },
    ...overrides,
  };
}

function show() {
  const router = createMemoryRouter(
    [
      {
        path: "/safety-files/:slug/hazards/:hazardId",
        element: (
          <PageMessageProvider>
            <HazardDetailPage />
          </PageMessageProvider>
        ),
      },
    ],
    { initialEntries: ["/safety-files/demo/hazards/HAZ-001"] },
  );
  render(
    <MantineProvider>
      <RouterProvider router={router} />
    </MantineProvider>,
  );
  return router;
}

it("shows cause, harm and linked evidence as text, never executable HTML", async () => {
  const spy = vi.spyOn(api, "get").mockResolvedValue(detail());
  try {
    show();
    await screen.findByRole("heading", { name: "HAZ-001: Delayed escalation" });
    expect(screen.getByText("Avoidable stroke")).toBeInTheDocument();
    // The mitigation's evidence is on its own page; here it is a row.
    expect(
      screen.getByRole("table", { name: "Mitigations this hazard relies on" }),
    ).toBeVisible();
    // The narrative is rendered, but raw HTML in it stays text and never runs.
    expect(await screen.findByText(/<script>alert/)).toBeInTheDocument();
    expect(document.querySelector("main script, pre script")).toBeNull();
  } finally {
    spy.mockRestore();
  }
});

it("says a narrative it cannot read is not shown, rather than showing none", async () => {
  const base = detail();
  const spy = vi.spyOn(api, "get").mockResolvedValue({ ...base, narrative_reading: undefined });
  try {
    show();
    const narrative = await screen.findByRole("region", { name: "Recorded narrative" });
    // The reason shows under the page's title; the narrative says so in place.
    expect(within(narrative).getByText("Not available.")).toBeInTheDocument();
    expectDirectlyBelowTitle(screen.getByText(/Turva could not read this narrative/));
  } finally {
    spy.mockRestore();
  }
});

it("reports unavailable evidence rather than an empty hazard", async () => {
  const spy = vi
    .spyOn(api, "get")
    .mockRejectedValue(new ApiError(503, "The repository cannot be read."));
  try {
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The repository cannot be read.",
    );
    expect(screen.queryByText("No linked mitigations recorded.")).not.toBeInTheDocument();
  } finally {
    spy.mockRestore();
  }
});

it.each(["/safety-files/demo/hazards/HAZ-002", "/safety-files/another-file/hazards/HAZ-001"])(
  "never shows previous evidence or edit actions at %s (TH-001)",
  async (path) => {
    let resolve!: (value: ReturnType<typeof detail>) => void;
    const spy = vi.spyOn(api, "get").mockResolvedValue(detail({ can_edit: true }));
    try {
      const router = show();
      await screen.findByRole("heading", { name: "HAZ-001: Delayed escalation" });
      spy.mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
      await act(() => router.navigate(path));
      expect(screen.queryByText("Avoidable stroke")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Edit hazard" })).not.toBeInTheDocument();

      // Navigate back while the abandoned request ignores its abort signal.
      await act(() => router.navigate("/safety-files/demo/hazards/HAZ-001"));
      await screen.findByText("Avoidable stroke");
      await act(async () =>
        resolve(detail({ hazard: { ...detail().hazard, title: "Abandoned evidence" } })),
      );
      expect(screen.queryByText(/Abandoned evidence/)).not.toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  },
);

it("does not carry a previous route's failure into a successfully loaded hazard", async () => {
  const spy = vi.spyOn(api, "get").mockRejectedValue(new ApiError(404, "Not found."));
  try {
    const router = show();
    await screen.findByRole("alert");
    // A narrative the reader can draw, so the only alert there could be is a stale one.
    spy.mockResolvedValue(
      detail({ narrative_reading: { available: true, blocks: [], unsupported: 0 } }),
    );
    await act(() => router.navigate("/safety-files/another-file/hazards/HAZ-001"));
    expect(await screen.findByText("Avoidable stroke")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  } finally {
    spy.mockRestore();
  }
});

it("offers to edit the hazard and record a mitigation only to somebody who may edit", async () => {
  const spy = vi.spyOn(api, "get").mockResolvedValue(
    detail({
      can_edit: true,
      history: [
        {
          short_sha: "abc1234",
          subject: "feat(HAZ-001): identify hazard",
          author_name: "Dr Anita Patel",
          author_email: "a.patel@example.org",
          committed_at: "2026-11-20T10:00:00Z",
        },
      ],
    }),
  );
  try {
    show();
    await screen.findByRole("heading", { name: "HAZ-001: Delayed escalation" });

    expect(screen.getByRole("button", { name: "Edit hazard" })).toBeInTheDocument();
    const record = screen.getByRole("button", {
      name: "Record a mitigation for this hazard",
    });
    expect(record).toHaveTextContent("");
    expect(record.querySelector("svg.tabler-icon-shield-plus")).not.toBeNull();
    expect(
      screen.getByRole("table", {
        name: "Hazard history",
      }),
    ).toBeInTheDocument();
  } finally {
    spy.mockRestore();
  }
});

it("offers a card to record the first mitigation, in place of the icon and the table", async () => {
  const base = detail();
  const spy = vi
    .spyOn(api, "get")
    .mockResolvedValue(
      detail({ can_edit: true, hazard: { ...base.hazard, mitigations: [] }, mitigations: [] }),
    );
  try {
    const router = show();

    expect(
      await screen.findByRole("heading", { name: "No mitigations linked yet" }),
    ).toBeVisible();
    const record = screen.getByRole("button", { name: "Record a mitigation for this hazard" });
    expect(record).toHaveTextContent("Record a mitigation for this hazard");
    expect(screen.queryByText("No linked mitigations recorded.")).not.toBeInTheDocument();

    await act(async () => record.click());

    expect(router.state.location.pathname).toBe("/safety-files/demo/mitigations/new");
    expect(router.state.location.search).toBe("?hazard=HAZ-001");
  } finally {
    spy.mockRestore();
  }
});

it("shows no card for the first mitigation to somebody who may not edit", async () => {
  const base = detail();
  const spy = vi
    .spyOn(api, "get")
    .mockResolvedValue(
      detail({ can_edit: false, hazard: { ...base.hazard, mitigations: [] }, mitigations: [] }),
    );
  try {
    show();

    expect(await screen.findByText("No linked mitigations recorded.")).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "No mitigations linked yet" }),
    ).not.toBeInTheDocument();
  } finally {
    spy.mockRestore();
  }
});

it("shows the hazard's version and short reference under the responsible person", async () => {
  const commit = {
    short_sha: "aaaaaaaa",
    subject: "feat(HAZ-001): identify hazard",
    author_name: "Anita Patel",
    author_email: "cso@example.org",
    committed_at: "2026-03-02T10:00:00Z",
  };
  const base = detail();
  const sample = detail({
    head_sha: "a".repeat(40),
    history: [commit, { ...commit, short_sha: "bbbbbbbb" }],
    hazard: { ...base.hazard, updated: "2026-03-02" },
  });
  const spy = vi.spyOn(api, "get").mockResolvedValue(sample);
  try {
    show();
    const label = await screen.findByText("Version:");
    const line = label.closest<HTMLElement>(".mantine-Group-root");
    expect(line).toHaveTextContent(/^Version:\s*2, reference a{8}$/);
    expect(screen.queryByText(/Repository version|last changed/)).not.toBeInTheDocument();
    // The reference is in the body font, not a code font, with the full form on hover.
    expect(line?.querySelector("code")).toBeNull();
    await expectHoverHint(
      within(line as HTMLElement).getByText("aaaaaaaa"),
      `Saved version ${"a".repeat(40)}`,
    );
  } finally {
    spy.mockRestore();
  }
});

it("shows a linked mitigation it could not read under the title, and names it in place", async () => {
  vi.spyOn(api, "get").mockResolvedValue(
    detail({
      hazard: { ...detail().hazard, mitigations: ["MIT-001", "MIT-004"] },
    }),
  );
  show();

  const message = await screen.findByText("Linked mitigation unavailable");
  expectDirectlyBelowTitle(message);
  const section = screen.getByRole("region", { name: "Linked mitigations" });
  expect(within(section).getByText("Not available: MIT-004.")).toBeInTheDocument();
  expect(within(section).queryByText("Linked mitigation unavailable")).toBeNull();
  // MIT-001 was read, so its table still shows beside the missing one.
  expect(within(section).getByRole("cell", { name: "MIT-001" })).toBeInTheDocument();
});

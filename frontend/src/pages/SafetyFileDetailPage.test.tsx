import { MantineProvider } from "@mantine/core";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { SafetyFileDetail } from "../api/types";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { PageMessageProvider } from "../components/page-message";
import { documentPath } from "../lib/safety";
import { SAMPLE_FILE_DETAIL, SAMPLE_MITIGATIONS, SAMPLE_TEAM } from "../test/safetyFile";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import { cssVariablesResolver, theme } from "../theme";
import {
  SafetyFileAuditTrailPage,
  SafetyFileDetailPage,
  SafetyFileDocumentsPage,
  SafetyFileHazardsPage,
  SafetyFileMitigationsPage,
  goLiveWarning,
} from "./SafetyFileDetailPage";

const slug = SAMPLE_FILE_DETAIL.safety_file.slug;
const name = SAMPLE_FILE_DETAIL.safety_file.name;

const WITH_DOCUMENTS: SafetyFileDetail = {
  ...SAMPLE_FILE_DETAIL,
  documents: [
    {
      key: "plan",
      title: "Clinical Risk Management Plan",
      version: 12,
      last_changed: {
        short_sha: "01234567",
        subject: "feat: create safety file",
        author_name: "Dr Anita Patel",
        author_email: "a.patel@riverbank.example.nhs.uk",
        committed_at: "2026-11-10T10:00:00Z",
      },
    },
    {
      key: "case",
      title: "Clinical Safety Case Report",
      version: 9,
      last_changed: {
        short_sha: "01234567",
        subject: "feat: create safety file",
        author_name: "Dr Anita Patel",
        author_email: "a.patel@riverbank.example.nhs.uk",
        committed_at: "2026-11-24T10:00:00Z",
      },
    },
    { key: "log", title: "Hazard log", version: null, last_changed: null },
  ],
};

/**
 * Open `path`, with the server answering `detail`, and the side bar shown
 * so the trail beneath the file can be checked.
 */
function show(detail: SafetyFileDetail, path = `/safety-files/${slug}`) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(detail), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ),
  );

  // MainLayout holds the page messages in the app.
  const page = (element: React.ReactNode) => (
    <NavSublinkProvider>
      <SideNav onSignOut={() => undefined} />
      <PageMessageProvider>{element}</PageMessageProvider>
    </NavSublinkProvider>
  );
  const router = createMemoryRouter(
    [
      { path: "/safety-files/:slug", element: page(<SafetyFileDetailPage />) },
      { path: "/safety-files/:slug/documents", element: page(<SafetyFileDocumentsPage />) },
      { path: "/safety-files/:slug/hazards", element: page(<SafetyFileHazardsPage />) },
      { path: "/safety-files/:slug/mitigations", element: page(<SafetyFileMitigationsPage />) },
      { path: "/safety-files/:slug/audit-trail", element: page(<SafetyFileAuditTrailPage />) },
      { path: "*", element: <p>Elsewhere: another page</p> },
    ],
    { initialEntries: [path] },
  );

  render(
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
      <RouterProvider router={router} />
    </MantineProvider>,
  );

  return { actor: userEvent.setup(), router };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the safety file overview", () => {
  it("names unassessed hazards apart from those at level 4 or 5 (layout rule 14)", async () => {
    show({
      ...WITH_DOCUMENTS,
      blocking: ["HAZ-002", "HAZ-004"],
      unassessed_residual: ["HAZ-004"],
    });

    await screen.findByRole("heading", { level: 1, name });
    expect(
      screen.getByText(
        "HAZ-002 has a derived residual risk level of 4 or 5 and is still open. HAZ-004 has no residual assessment yet, so it counts as the highest risk.",
      ),
    ).toBeVisible();
  });

  it("joins several hazards in a sentence", () => {
    expect(
      goLiveWarning(["HAZ-003", "HAZ-004", "HAZ-005"], ["HAZ-003", "HAZ-004", "HAZ-005"]),
    ).toBe(
      "HAZ-003, HAZ-004 and HAZ-005 have no residual assessment yet, so they count as the highest risk.",
    );
  });

  it("shows a card for each part, in order, and no tables", async () => {
    show(WITH_DOCUMENTS);

    await screen.findByRole("heading", { level: 1, name });
    const cards = screen
      .getAllByRole("heading")
      .map((heading) => heading.textContent)
      .filter((text) =>
        [
          "Documents",
          "Clinical safety team",
          "Hazards",
          "Mitigations",
          "Audit trail",
          "Draft safety file",
        ].includes(text ?? ""),
      );

    expect(cards).toEqual([
      "Documents",
      "Clinical safety team",
      "Hazards",
      "Mitigations",
      "Audit trail",
      "Draft safety file",
    ]);
    // The download is an ordinary card, its button drawn as every other card's is.
    const download = screen.getByRole("button", { name: "Download draft safety file (PDF)" });
    const open = screen.getByRole("button", { name: "Open hazards" });
    expect(download.getAttribute("data-variant")).toBe(open.getAttribute("data-variant"));
    expect(download.className).toBe(open.className);
    expect(
      screen.getByText("3 documents, read-only views of the committed files."),
    ).toBeVisible();
    expect(screen.getByText("3 hazards, 2 open, 1 blocking go-live.")).toBeVisible();
    expect(
      screen.getByText("1 mitigation, each linked to the hazards it controls."),
    ).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("marks a file under an NDA beside its title, and no other", async () => {
    show({
      ...SAMPLE_FILE_DETAIL,
      safety_file: { ...SAMPLE_FILE_DETAIL.safety_file, under_nda: true },
    });

    expect(await screen.findByText("Under NDA: not shareable")).toBeVisible();
  });

  it("shows no NDA mark on a file that is not under one", async () => {
    show(SAMPLE_FILE_DETAIL);

    expect(await screen.findByRole("heading", { level: 1, name })).toBeVisible();
    expect(screen.queryByText("Under NDA: not shareable")).toBeNull();
  });

  it("offers the safety file settings as the last card, on a file with a team", async () => {
    const { actor, router } = show({ ...SAMPLE_FILE_DETAIL, team: SAMPLE_TEAM });

    await screen.findByRole("heading", { name: "Safety file settings" });
    const headings = screen.getAllByRole("heading").map((heading) => heading.textContent);

    expect(headings.at(-1)).toBe("Safety file settings");
    // It says what the page is for, without inviting the NDA's use.
    expect(
      screen.getByText("Whether this file may be shared outside its clinical safety team."),
    ).toBeVisible();

    await actor.click(screen.getByRole("button", { name: "Open settings" }));

    expect(router.state.location.pathname).toBe(`/safety-files/${slug}/settings`);
  });

  it("offers no settings card on a file without a team, which has none to change", async () => {
    show(SAMPLE_FILE_DETAIL);

    expect(await screen.findByRole("heading", { level: 1, name })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Safety file settings" })).toBeNull();
  });

  it("offers no settings link while the repository is missing, since the page could not load", async () => {
    show({
      ...SAMPLE_FILE_DETAIL,
      team: SAMPLE_TEAM,
      repository_missing: true,
      repository_path: "/srv/safety-files/bp-at-home",
    });

    expect(await screen.findByText("The repository is not on disk")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Safety file settings" })).toBeNull();
  });

  it("warns, as a quiet note, about an open hazard whose residual risk must be eliminated", async () => {
    show(SAMPLE_FILE_DETAIL);

    const alert = (
      await screen.findByText("Residual risk requires elimination before go-live")
    ).closest<HTMLElement>("[role=alert]");

    expect(alert).toHaveTextContent(
      "HAZ-002 has a derived residual risk level of 4 or 5 and is still open.",
    );
    expect(within(alert as HTMLElement).getByTestId("guidance-note")).toBeInTheDocument();
  });

  it("shows a failed PDF download directly below the title, and clears it on another try", async () => {
    vi.spyOn(api, "download")
      .mockRejectedValueOnce(new ApiError(409, "This safety file changed. Reload it first."))
      .mockReturnValueOnce(new Promise(() => undefined));
    // With a warning on the page too, which the failure must come before.
    const { actor } = show(SAMPLE_FILE_DETAIL);
    const download = await screen.findByRole("button", {
      name: "Download draft safety file (PDF)",
    });

    await actor.click(download);

    const failure = await screen.findByTestId("form-status");
    expect(failure).toHaveRole("alert");
    expect(failure).toHaveTextContent("Could not prepare the PDF");
    expect(failure).toHaveTextContent("This safety file changed. Reload it first.");
    // A failure takes focus, as every failure in a page message does.
    expect(failure).toHaveFocus();
    expectDirectlyBelowTitle(failure);
    expect(screen.getByRole("heading", { level: 1, name })).toBeVisible();
    // Repeated under the download card, outside the alert.
    const reasons = screen.getAllByText("This safety file changed. Reload it first.");
    expect(reasons).toHaveLength(2);
    expect(reasons.filter((reason) => !failure.contains(reason))).toHaveLength(1);

    await actor.click(download);

    expect(screen.queryByTestId("form-status")).not.toBeInTheDocument();
    expect(screen.queryByText(/This safety file changed/)).not.toBeInTheDocument();
  });

  it("does not show one file's failed PDF download on another", async () => {
    vi.spyOn(api, "download").mockRejectedValue(new ApiError(409, "This file changed."));
    const { actor, router } = show(SAMPLE_FILE_DETAIL);
    await actor.click(
      await screen.findByRole("button", { name: "Download draft safety file (PDF)" }),
    );
    await screen.findByTestId("form-status");

    const other: SafetyFileDetail = {
      ...SAMPLE_FILE_DETAIL,
      safety_file: { ...SAMPLE_FILE_DETAIL.safety_file, slug: "other", name: "Another file" },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(other), { status: 200 })),
    );
    await act(() => router.navigate("/safety-files/other"));

    await screen.findByRole("heading", { level: 1, name: "Another file" });
    expect(screen.queryByTestId("form-status")).not.toBeInTheDocument();
    expect(screen.queryByText("This file changed.")).not.toBeInTheDocument();
  });

  it("says a prepared PDF directly below the title, as well as under the download", async () => {
    vi.spyOn(api, "download").mockResolvedValue(new Blob(["%PDF-example"]));
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:fictional-pdf"),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const { actor } = show(SAMPLE_FILE_DETAIL);

    await actor.click(
      await screen.findByRole("button", { name: "Download draft safety file (PDF)" }),
    );

    const said = await screen.findByText("PDF prepared");
    const message = said.closest<HTMLElement>("[role=status]");
    expect(message).not.toBeNull();
    expectDirectlyBelowTitle(message as HTMLElement);
    expect(screen.getAllByText(/PDF prepared for version/)).toHaveLength(2);

    // A second try takes the first try's message away rather than stacking.
    await actor.click(screen.getByRole("button", { name: "Download draft safety file (PDF)" }));
    await waitFor(() => expect(screen.getAllByText("PDF prepared")).toHaveLength(1));

    // A page message: the person closes it when they have read it.
    await actor.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("PDF prepared")).toBeNull();
    expect(screen.getAllByText(/PDF prepared for version/)).toHaveLength(1);
  });

  it("lists a file's validation problems", async () => {
    show({ ...SAMPLE_FILE_DETAIL, problems: ["HAZ-009 has no owner."] });

    expect(await screen.findByText("This safety file does not validate")).toBeInTheDocument();
    expect(screen.getByText("HAZ-009 has no owner.")).toBeInTheDocument();
  });

  it("says a missing repository needs a person, and offers none of the file's parts", async () => {
    show({
      ...SAMPLE_FILE_DETAIL,
      repository_missing: true,
      repository_path: "/srv/safety-files/bp-at-home",
    });

    expect(await screen.findByText("The repository is not on disk")).toBeInTheDocument();
    // A path is in the body font, like the words around it. The command
    // to run keeps its code font.
    const where = screen.getByText(
      /Turva expected to find it at \/srv\/safety-files\/bp-at-home\./,
    );
    expect([...where.querySelectorAll("code")].map((code) => code.textContent)).toEqual([
      "manage.py reindex_safety_files",
    ]);
    expect(screen.queryByRole("button", { name: "Open hazards" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open documents" })).not.toBeInTheDocument();
  });

  it("offers to manage the team only to somebody who may", async () => {
    show({ ...SAMPLE_FILE_DETAIL, can_manage_team: false });

    const team = (await screen.findByText(/Owner-controlled file:/)).closest<HTMLElement>(
      ".mantine-Card-root",
    );

    expect(team).not.toBeNull();
    expect(within(team as HTMLElement).queryByRole("button")).not.toBeInTheDocument();
    expect(within(team as HTMLElement).queryByRole("link")).not.toBeInTheDocument();
  });

  it("offers the upload straight away on a team file with no supplier documents", async () => {
    const { actor, router } = show({
      ...SAMPLE_FILE_DETAIL,
      team: SAMPLE_TEAM,
      source_count: 0,
    });

    expect(await screen.findByText(/^No supplier documents yet/)).toBeInTheDocument();
    await actor.click(screen.getByRole("button", { name: "Upload a supplier document" }));

    expect(router.state.location.pathname).toBe(`/safety-files/${slug}/sources/new`);
  });

  it("opens the supplier documents once there are some, and counts them", async () => {
    const { actor, router } = show({
      ...SAMPLE_FILE_DETAIL,
      team: SAMPLE_TEAM,
      source_count: 2,
    });

    expect(await screen.findByText(/^2 supplier documents/)).toBeInTheDocument();
    await actor.click(screen.getByRole("button", { name: "Open supplier documents" }));

    expect(router.state.location.pathname).toBe(`/safety-files/${slug}/sources`);
  });

  it.each([
    ["a file without a team, which would refuse an upload", { team: null, source_count: 0 }],
    ["an unknown count", { team: SAMPLE_TEAM, source_count: null }],
    ["somebody who may not edit", { team: SAMPLE_TEAM, source_count: 0, can_edit: false }],
  ])("only opens the supplier documents for %s", async (_case, changes) => {
    show({ ...SAMPLE_FILE_DETAIL, ...changes });

    expect(
      await screen.findByRole("button", { name: "Open supplier documents" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload a supplier document" })).toBeNull();
  });

  it.each([
    ["Open documents", "documents"],
    ["Open hazards", "hazards"],
    ["Open mitigations", "mitigations"],
    ["Open audit trail", "audit-trail"],
  ])("opens a part's own view from %s", async (button, part) => {
    const { actor, router } = show(WITH_DOCUMENTS);

    await actor.click(await screen.findByRole("button", { name: button }));

    expect(router.state.location.pathname).toBe(`/safety-files/${slug}/${part}`);
  });
});

describe("a safety file's part views", () => {
  it("lists the documents as rows that open each one", async () => {
    const { actor, router } = show(WITH_DOCUMENTS, `/safety-files/${slug}/documents`);

    const table = await screen.findByRole("table", { name: "Safety documents" });
    await actor.click(within(table).getByText("Clinical Safety Case Report"));

    expect(router.state.location.pathname).toBe(documentPath(slug, "case"));
  });

  it("shows each document's version and when it was last updated", async () => {
    show(WITH_DOCUMENTS, `/safety-files/${slug}/documents`);

    const table = await screen.findByRole("table", { name: "Safety documents" });
    const rows = within(table).getAllByRole("row");

    expect(rows[0]).toHaveTextContent(/Document.*Version.*Last updated/);
    expect(rows[1]).toHaveTextContent(
      /Clinical Risk Management Plan12\D?10 Nov 2026, \d{2}:00/,
    );
    expect(rows[2]).toHaveTextContent(/Clinical Safety Case Report9\D?24 Nov 2026, \d{2}:00/);
    expect(rows[3]).toHaveTextContent(/Hazard log\s*Unavailable\s*Not recorded/);
    expect(within(table).queryByText(/01234567/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Read-only views/)).not.toBeInTheDocument();
  });

  it.each([
    ["Version", ["Clinical Safety Case Report", "Clinical Risk Management Plan", "Hazard log"]],
    [
      "Last updated",
      ["Clinical Risk Management Plan", "Clinical Safety Case Report", "Hazard log"],
    ],
  ])("sorts the documents by %s, with one that has none last", async (heading, titles) => {
    const { actor } = show(WITH_DOCUMENTS, `/safety-files/${slug}/documents`);

    const table = await screen.findByRole("table", { name: "Safety documents" });
    await actor.click(within(table).getByRole("button", { name: new RegExp(heading) }));

    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0]?.textContent),
    ).toEqual(titles);
  });

  it("shows the hazards, with Record a hazard in the table's bar for somebody who may edit", async () => {
    show(SAMPLE_FILE_DETAIL, `/safety-files/${slug}/hazards`);

    await screen.findByRole("table", { name: "Hazards recorded in this safety file" });
    const record = screen.getByRole("button", { name: "Record a hazard" });

    expect(record.closest(".mantine-Group-root")).toContainElement(
      screen.getByRole("button", { name: /Filter/ }),
    );
    // An icon with no words.
    expect(record).toHaveTextContent("");
    expect(record.querySelector("svg.tabler-icon-triangle-plus-2")).not.toBeNull();
    expect(
      screen.getByText(/Risk level is derived from severity and likelihood/),
    ).toBeVisible();
  });

  it("shows the mitigations, with Record a mitigation for somebody who may edit", async () => {
    show(SAMPLE_FILE_DETAIL, `/safety-files/${slug}/mitigations`);

    expect(
      await screen.findByRole("table", { name: "Mitigations and their linked hazards" }),
    ).toBeInTheDocument();
    const record = screen.getByRole("button", { name: "Record a mitigation" });
    expect(record).toHaveTextContent("");
    expect(record.querySelector("svg.tabler-icon-shield-plus")).not.toBeNull();
  });

  it.each([
    ["anywhere on its row", "cell"],
    ["its reference, for a keyboard or screen reader", "button"],
  ])("opens a mitigation from %s, with no links in the table", async (_from, target) => {
    const [mitigation] = SAMPLE_FILE_DETAIL.mitigations ?? [];
    if (!mitigation) throw new Error("No sample mitigation");
    const { actor, router } = show(SAMPLE_FILE_DETAIL, `/safety-files/${slug}/mitigations`);
    const table = within(
      await screen.findByRole("table", { name: "Mitigations and their linked hazards" }),
    );

    expect(table.queryByRole("link")).not.toBeInTheDocument();
    await actor.click(
      target === "button"
        ? table.getByRole("button", { name: mitigation.id })
        : table.getByText(mitigation.control_type),
    );

    expect(router.state.location.pathname).toBe(
      `/safety-files/${slug}/mitigations/${mitigation.id}`,
    );
  });

  it("shows a mitigation's status as a badge, or says it is not recorded", async () => {
    const [mitigation] = SAMPLE_FILE_DETAIL.mitigations ?? [];
    if (!mitigation) throw new Error("No sample mitigation");
    show(
      {
        ...SAMPLE_FILE_DETAIL,
        mitigations: [
          { ...mitigation, status: "verified" },
          { ...mitigation, id: "MIT-099", status: "" },
        ],
      },
      `/safety-files/${slug}/mitigations`,
    );

    const badge = await screen.findByText("Verified");
    expect(badge.closest(".mantine-Badge-root")).toBeInTheDocument();
    expect(
      within(screen.getByRole("row", { name: /MIT-099/ })).getByText("Not recorded"),
    ).toBeInTheDocument();
  });

  it("puts the record mitigation button in the mitigations table's bar", async () => {
    show(SAMPLE_FILE_DETAIL, `/safety-files/${slug}/mitigations`);

    const record = await screen.findByRole("button", { name: "Record a mitigation" });
    const bar = record.closest(".mantine-Group-root");

    expect(bar).toContainElement(screen.getByRole("button", { name: "Filter mitigations" }));
  });

  it("filters the mitigations by control type", async () => {
    const [first] = SAMPLE_MITIGATIONS;
    if (!first) throw new Error("No sample mitigation");
    const procedural = {
      ...first,
      id: "MIT-002",
      title: "Weekly review of unflagged readings",
      control_type: "procedural",
      status: "planned",
    };
    const { actor } = show(
      { ...SAMPLE_FILE_DETAIL, mitigations: [first, procedural] },
      `/safety-files/${slug}/mitigations`,
    );

    await actor.click(await screen.findByRole("button", { name: "Filter mitigations" }));
    await actor.click(screen.getByLabelText("Filter mitigations", { selector: "input" }));
    await actor.click(await screen.findByRole("option", { name: "procedural" }));

    expect(screen.getByText(procedural.title)).toBeInTheDocument();
    expect(screen.queryByText(first.title)).not.toBeInTheDocument();
  });

  it("offers no record buttons to somebody who may not edit", async () => {
    show({ ...SAMPLE_FILE_DETAIL, can_edit: false }, `/safety-files/${slug}/hazards`);

    await screen.findByRole("table", { name: "Hazards recorded in this safety file" });
    expect(screen.queryByRole("button", { name: "Record a hazard" })).not.toBeInTheDocument();
  });

  describe("an empty list, for somebody who may edit", () => {
    const EMPTY: SafetyFileDetail = { ...SAMPLE_FILE_DETAIL, hazards: [], mitigations: [] };

    it("offers a card to record the first hazard", async () => {
      const { actor, router } = show(EMPTY, `/safety-files/${slug}/hazards`);

      const record = await screen.findByRole("button", { name: "Record a hazard" });

      expect(screen.getByRole("heading", { name: "No hazards recorded yet" })).toBeVisible();
      expect(
        screen.queryByRole("table", { name: "Hazards recorded in this safety file" }),
      ).not.toBeInTheDocument();
      // The card's button is the only one: the icon in the table's bar has gone.
      expect(screen.getAllByRole("button", { name: "Record a hazard" })).toEqual([record]);
      expect(record).toHaveTextContent("Record a hazard");

      await actor.click(record);

      expect(router.state.location.pathname).toBe(`/safety-files/${slug}/hazards/new`);
    });

    it("offers a card to record the first mitigation", async () => {
      const { actor, router } = show(EMPTY, `/safety-files/${slug}/mitigations`);

      const record = await screen.findByRole("button", { name: "Record a mitigation" });

      expect(
        screen.getByRole("heading", { name: "No mitigations recorded yet" }),
      ).toBeVisible();
      expect(
        screen.queryByRole("table", { name: "Mitigations and their linked hazards" }),
      ).not.toBeInTheDocument();
      // The card's button is the only one: the icon in the table's bar has gone.
      expect(screen.getAllByRole("button", { name: "Record a mitigation" })).toEqual([record]);
      expect(record).toHaveTextContent("Record a mitigation");

      await actor.click(record);

      expect(router.state.location.pathname).toBe(`/safety-files/${slug}/mitigations/new`);
    });

    it.each([
      ["hazards", "No hazards recorded yet."],
      ["mitigations", "No mitigations recorded yet."],
    ])(
      "shows the empty %s table, with no card, to somebody who may not edit",
      async (part, message) => {
        show({ ...EMPTY, can_edit: false }, `/safety-files/${slug}/${part}`);

        expect(await screen.findByText(message)).toBeVisible();
        expect(screen.queryByRole("button", { name: /^Record a/ })).not.toBeInTheDocument();
      },
    );
  });

  it("says nothing matches a search of the hazard log, never that the log is empty", async () => {
    const { actor } = show(SAMPLE_FILE_DETAIL, `/safety-files/${slug}/hazards`);

    await screen.findByRole("table", { name: "Hazards recorded in this safety file" });
    await actor.click(screen.getByRole("button", { name: "Open search" }));
    await actor.type(screen.getByLabelText("Search"), "zzz");

    expect(screen.getByText("Nothing matches your search or filter.")).toBeVisible();
    expect(screen.queryByText(/No hazards recorded yet/)).not.toBeInTheDocument();
    // The only record button is the icon in the table's bar, never the card's.
    const [record, ...others] = screen.getAllByRole("button", { name: "Record a hazard" });
    expect(others).toEqual([]);
    expect(record).toHaveTextContent("");
  });

  it("shows the audit trail", async () => {
    show(SAMPLE_FILE_DETAIL, `/safety-files/${slug}/audit-trail`);

    expect(await screen.findByRole("table", { name: "Change history" })).toBeInTheDocument();
  });

  it("names the part beneath the file in the side bar, marking only the part as current", async () => {
    show(SAMPLE_FILE_DETAIL, `/safety-files/${slug}/hazards`);

    const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
    const part = await within(navigation).findByRole("link", { name: "Hazards" });
    const file = within(navigation).getByRole("link", { name });

    expect(part).toHaveAttribute("href", `/safety-files/${slug}/hazards`);
    expect(part).toHaveAttribute("aria-current", "page");
    expect(file).not.toHaveAttribute("aria-current");
  });
});

describe("evidence identity and validation (TH-001)", () => {
  it.each(["", "/documents", "/hazards", "/mitigations", "/audit-trail"])(
    "removes the previous file immediately while %s loads, and recovers after failure",
    async (part) => {
      const { router } = show(WITH_DOCUMENTS, `/safety-files/${slug}${part}`);
      await screen.findByRole("link", { name });
      let resolve!: (response: Response) => void;
      vi.mocked(fetch).mockImplementationOnce(
        () =>
          new Promise<Response>((done) => {
            resolve = done;
          }),
      );

      await act(() => router.navigate(`/safety-files/next-file${part}`));
      expect(screen.queryByText(name)).not.toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Record a hazard|Download draft/ }),
      ).not.toBeInTheDocument();
      await act(async () =>
        resolve(new Response(JSON.stringify({ detail: "Not found." }), { status: 404 })),
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "That safety file does not exist",
      );

      await act(() => router.navigate(`/safety-files/${slug}${part}`));
      expect(await screen.findByRole("link", { name })).toBeVisible();
      expect(
        screen.queryByText("That safety file does not exist, or you do not have access to it."),
      ).not.toBeInTheDocument();
    },
  );

  it.each(["/documents", "/hazards", "/mitigations", "/audit-trail"])(
    "keeps validation problems visible on a direct %s visit",
    async (part) => {
      show(
        { ...WITH_DOCUMENTS, problems: ["HAZ-009 refers to missing MIT-009."] },
        `/safety-files/${slug}${part}`,
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "HAZ-009 refers to missing MIT-009.",
      );
    },
  );
});

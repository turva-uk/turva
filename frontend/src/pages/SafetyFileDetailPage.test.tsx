import { MantineProvider } from "@mantine/core";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor } from "@tiptap/core";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { SafetyFileDetail, WorkshopRecord } from "../api/types";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { PageMessageProvider } from "../components/page-message";
import { documentPath } from "../lib/safety";
import {
  DETAILED_WORKSHOPS,
  LATE_RECORDED_WORKSHOPS,
  NO_WORKSHOPS,
  RECORDED_WORKSHOPS,
  SAMPLE_FILE_DETAIL,
  SAMPLE_MITIGATIONS,
  SAMPLE_TEAM,
} from "../test/safetyFile";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import { WorkshopRecordPage } from "./WorkshopRecordPage";
import { cssVariablesResolver, theme } from "../theme";
import {
  SafetyFileAuditTrailPage,
  SafetyFileDetailPage,
  SafetyFileDocumentsPage,
  SafetyFileHazardsPage,
  SafetyFileMitigationsPage,
  SafetyFileWorkshopsPage,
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

/** The workshops as someone who may not record one reads them. */
const READ_ONLY_WORKSHOPS: WorkshopRecord = { ...NO_WORKSHOPS, can_record: false };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Open `path`, with the server answering `detail`, and `workshops` for the
 * file's workshops, and the side bar shown so the trail beneath the file
 * can be checked.
 */
function show(
  detail: SafetyFileDetail,
  path = `/safety-files/${slug}`,
  workshops: WorkshopRecord = READ_ONLY_WORKSHOPS,
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      json(String(input).includes("/workshops/") ? workshops : detail),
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
      { path: "/safety-files/:slug/workshops", element: page(<SafetyFileWorkshopsPage />) },
      { path: "/safety-files/:slug/workshops/new", element: page(<WorkshopRecordPage />) },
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
    // The workshops are read apart from the file, so their card comes a moment later.
    await screen.findByRole("heading", { name: "Workshops" });
    const cards = screen
      .getAllByRole("heading")
      .map((heading) => heading.textContent)
      .filter((text) =>
        [
          "Documents",
          "Clinical safety team",
          "Hazards",
          "Mitigations",
          "Workshops",
          "Audit trail",
          "Draft safety file",
        ].includes(text ?? ""),
      );

    expect(cards).toEqual([
      "Documents",
      "Clinical safety team",
      "Hazards",
      "Mitigations",
      "Workshops",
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

    expectDirectlyBelowTitle(await screen.findByText("This safety file does not validate"));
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
    ["Open workshops", "workshops"],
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
  it.each(["", "/documents", "/hazards", "/mitigations", "/workshops", "/audit-trail"])(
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

  it.each(["/documents", "/hazards", "/mitigations", "/workshops", "/audit-trail"])(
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

describe("the workshops (ADR 0019)", () => {
  const workshopsPath = `/safety-files/${slug}/workshops`;

  /** Types a day into a date field and leaves it, as a person does. */
  /** Types a paragraph at the start of the minutes' editor. */
  function typeMinutes(words: string) {
    act(() => {
      const dom = document.querySelector(".ProseMirror");

      if (dom === null || !("editor" in dom) || !(dom.editor instanceof Editor)) {
        throw new Error("No editor on the page");
      }
      dom.editor.commands.insertContentAt(0, {
        type: "paragraph",
        content: [{ type: "text", text: words }],
      });
    });
  }

  async function typeDay(
    actor: ReturnType<typeof userEvent.setup>,
    label: RegExp,
    day: string,
  ) {
    await actor.type(await screen.findByLabelText(label), day);
    await actor.tab();
  }

  it("says on the overview when the last was held, and opens the Workshops page for any reader", async () => {
    const { actor, router } = show(SAMPLE_FILE_DETAIL, `/safety-files/${slug}`, {
      ...RECORDED_WORKSHOPS,
      can_record: false,
    });

    expect(
      await screen.findByText(
        "Last workshop held on 14 December 2026. Next due by 1 June 2027.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Record a workshop" })).toBeNull();

    await actor.click(screen.getByRole("button", { name: "Open workshops" }));

    expect(router.state.location.pathname).toBe(workshopsPath);
  });

  it("lists every workshop on its own page, newest held first", async () => {
    show(SAMPLE_FILE_DETAIL, workshopsPath, LATE_RECORDED_WORKSHOPS);

    const table = await screen.findByRole("table", {
      name: "Workshops recorded in this safety file",
    });
    const [, top, second] = within(table).getAllByRole("row");
    if (!top || !second) throw new Error("The sample has three workshops");

    expect(top).toHaveTextContent("14 December 2026");
    expect(second).toHaveTextContent("30 November 2026");
  });

  it("names the Workshops page beneath the file in the side bar", async () => {
    show(SAMPLE_FILE_DETAIL, workshopsPath, RECORDED_WORKSHOPS);

    const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
    const part = await within(navigation).findByRole("link", { name: "Workshops" });

    expect(part).toHaveAttribute("href", workshopsPath);
    expect(part).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("heading", { level: 1, name: "Workshops" })).toBeVisible();
  });

  it("offers Record a workshop to the accountable CSO, and opens its page", async () => {
    const { actor, router } = show(SAMPLE_FILE_DETAIL, workshopsPath, RECORDED_WORKSHOPS);

    await actor.click(await screen.findByRole("button", { name: "Record a workshop" }));

    expect(router.state.location.pathname).toBe(`${workshopsPath}/new`);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Record a workshop" }),
    ).toBeVisible();
  });

  it("offers nothing to record to anyone else who can read the file", async () => {
    show(SAMPLE_FILE_DETAIL, workshopsPath, { ...RECORDED_WORKSHOPS, can_record: false });

    await screen.findByRole("table", { name: "Workshops recorded in this safety file" });

    expect(screen.queryByRole("button", { name: "Record a workshop" })).toBeNull();
  });

  it("says when the workshops could not be read, directly below the title, with no list", async () => {
    vi.spyOn(api, "get").mockImplementation(async (path: string) => {
      if (path.includes("/workshops/")) throw new ApiError(503, "The safety file is busy.");
      return SAMPLE_FILE_DETAIL;
    });
    show(SAMPLE_FILE_DETAIL, workshopsPath);

    const failure = await screen.findByRole("alert");

    expect(failure).toHaveTextContent("The safety file is busy.");
    expectDirectlyBelowTitle(failure);
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("records one on its own page, at the version read, then goes back to the list and says so", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue(RECORDED_WORKSHOPS);
    const { actor, router } = show(SAMPLE_FILE_DETAIL, `${workshopsPath}/new`, NO_WORKSHOPS);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Record a workshop" }),
    ).toBeVisible();
    await typeDay(actor, /Held on/, "14/12/2026");
    await actor.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(`/safety-files/${slug}/workshops/`, {
        held_on: "2026-12-14",
        next_due_by: null,
        title: null,
        reason: null,
        reason_other: null,
        attendees: [],
        expected_head: NO_WORKSHOPS.head_sha,
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe(workshopsPath));
    expect(await screen.findByText("Workshop recorded")).toBeVisible();
    expect(screen.getByText("Workshop held on 14 December 2026.")).toBeVisible();
  });

  it("sends the details trimmed, with Other's names split at commas, each once, and names the workshop by its title", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue(DETAILED_WORKSHOPS);
    const { actor, router } = show(SAMPLE_FILE_DETAIL, `${workshopsPath}/new`, NO_WORKSHOPS);

    await screen.findByRole("heading", { level: 1, name: "Record a workshop" });
    await typeDay(actor, /Held on/, "14/12/2026");
    await actor.type(screen.getByRole("textbox", { name: "Title" }), "  Go-live review  ");
    await actor.click(screen.getByRole("combobox", { name: "Attendees" }));
    await actor.click(await screen.findByRole("option", { name: "Fictional Sam Okafor" }));
    await actor.click(await screen.findByRole("option", { name: "Other" }));
    await actor.type(
      screen.getByRole("textbox", { name: /Other attendees/ }),
      " Fictional Visitor ,, Fictional Sam Okafor ",
    );
    await actor.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(`/safety-files/${slug}/workshops/`, {
        held_on: "2026-12-14",
        next_due_by: null,
        title: "Go-live review",
        reason: null,
        reason_other: null,
        attendees: ["Fictional Sam Okafor", "Fictional Visitor"],
        expected_head: NO_WORKSHOPS.head_sha,
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe(workshopsPath));
    expect(await screen.findByText("Go-live review.")).toBeVisible();
  });

  it("opens a workshop's own page from its row", async () => {
    const { actor, router } = show(SAMPLE_FILE_DETAIL, workshopsPath, LATE_RECORDED_WORKSHOPS);

    await actor.click(await screen.findByText("14 December 2026"));

    expect(router.state.location.pathname).toBe(`${workshopsPath}/2`);
  });

  it("keeps the side bar on Workshops while one is recorded", async () => {
    show(SAMPLE_FILE_DETAIL, `${workshopsPath}/new`, NO_WORKSHOPS);

    const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
    const part = await within(navigation).findByRole("link", { name: "Workshops" });

    expect(part).toHaveAttribute("aria-current", "page");
  });

  it("keeps the dates and says somebody saved first, directly below the title", async () => {
    vi.spyOn(api, "post").mockRejectedValue(new ApiError(409, "This safety file changed."));
    const { actor, router } = show(SAMPLE_FILE_DETAIL, `${workshopsPath}/new`, NO_WORKSHOPS);

    await typeDay(actor, /Held on/, "14/12/2026");
    await actor.click(screen.getByRole("button", { name: "Record workshop" }));

    const status = await screen.findByTestId("form-status");
    expect(status).toHaveTextContent("Not recorded");
    expect(status).toHaveTextContent(/Somebody changed this safety file/);
    expectDirectlyBelowTitle(status);
    expect(screen.getByDisplayValue("14 December 2026")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`${workshopsPath}/new`);
  });

  it("records the minutes with the workshop, in the same save", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue(DETAILED_WORKSHOPS);
    const { actor, router } = show(SAMPLE_FILE_DETAIL, `${workshopsPath}/new`, NO_WORKSHOPS);
    await screen.findByRole("textbox", { name: "Minutes" });

    await typeDay(actor, /Held on/, "14/12/2026");
    typeMinutes("Two hazards found.");
    await actor.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]?.[1]).toMatchObject({
      held_on: "2026-12-14",
      minutes: [expect.objectContaining({ text: "Two hazards found." })],
      expected_head: NO_WORKSHOPS.head_sha,
    });
    await waitFor(() => expect(router.state.location.pathname).toBe(workshopsPath));
  });

  it("asks before leaving with only minutes written", async () => {
    const { actor, router } = show(SAMPLE_FILE_DETAIL, `${workshopsPath}/new`, NO_WORKSHOPS);
    await screen.findByRole("textbox", { name: "Minutes" });

    typeMinutes("Two hazards found.");
    await actor.click(screen.getByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`${workshopsPath}/new`);
  });

  it("asks before leaving with a date typed", async () => {
    const { actor, router } = show(SAMPLE_FILE_DETAIL, `${workshopsPath}/new`, NO_WORKSHOPS);

    await typeDay(actor, /Held on/, "14/12/2026");
    await actor.click(screen.getByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeVisible();
    expect(router.state.location.pathname).toBe(`${workshopsPath}/new`);
  });

  it("goes back to the list on Cancel, and records nothing, when nothing was typed", async () => {
    const post = vi.spyOn(api, "post");
    const { actor, router } = show(SAMPLE_FILE_DETAIL, `${workshopsPath}/new`, NO_WORKSHOPS);

    await screen.findByLabelText(/Held on/);
    await actor.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(router.state.location.pathname).toBe(workshopsPath));
    expect(post).not.toHaveBeenCalled();
  });

  it("shows no form to someone who may not record one", async () => {
    show(SAMPLE_FILE_DETAIL, `${workshopsPath}/new`, READ_ONLY_WORKSHOPS);

    expect(await screen.findByText("You cannot record a workshop in this file")).toBeVisible();
    expect(screen.queryByLabelText(/Held on/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Record workshop" })).toBeNull();
  });
});

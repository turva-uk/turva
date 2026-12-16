import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";

import { App } from "../App";
import type { Hazard, HazardDetail, SafetyFile, User } from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { expectDirectlyBelowTitle } from "../test/test-utils";

const person: User = {
  id: "demo-user",
  email: "a.patel@riverbank.example.nhs.uk",
  first_name: "Anita",
  last_name: "Patel",
  full_name: "Anita Patel",
  organisation: "Riverbank",
  job_role: "Clinical Safety Officer",
  professional_regulator: "GMC",
  registration_number: "7654321",
  professional_registration: "GMC 7654321",
  registration_verified: false,
  is_cso: true,
  cso_declared_at: "2026-11-10T12:00:00Z",
  is_verified: true,
  is_staff: false,
};
const file: SafetyFile = {
  id: "demo-file",
  slug: "demo",
  name: "Fictional deployment",
  standard: "DCB0160",
  standard_display: "DCB0160 - deploying a system",
  organisation: "Riverbank",
  owner_name: "Anita Patel",
  visibility: "private",
  url: "/safety-files/demo",
  exists_on_disk: true,
  created_at: "2026-11-10",
  updated_at: "2026-11-10",
};
const head = "a".repeat(40);
const hazard: Hazard = {
  id: "HAZ-001",
  title: "Fictional delayed review",
  owner: person.email,
  status: "open",
  created: "2026-11-10",
  updated: "2026-11-10",
  cause: "Batch review",
  effect: "Delayed care",
  harm: "Avoidable harm",
  initial: { severity: 4, likelihood: 3, risk_level: 4, risk_label: "Mandatory elimination" },
  residual: {
    severity: 4,
    likelihood: 1,
    risk_level: 2,
    risk_label: "Acceptable if cost of reduction exceeds benefit",
  },
  mitigations: ["MIT-001"],
  justification: "Daily review",
  body: "Fictional narrative.",
  requires_elimination: false,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Choose an option in one of the catalogue's selects: open it, then pick. */
async function choose(actor: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await actor.click(screen.getByRole("combobox", { name }));
  await actor.click(await screen.findByRole("option", { name: option }));
}

function start({
  editing = false,
  canEdit = true,
  write,
  route,
  changes = 0,
}: {
  editing?: boolean;
  canEdit?: boolean;
  write?: (body: Record<string, unknown>) => Response;
  /** Open this page instead of the hazard form */
  route?: string;
  /** How many changes the hazard's history holds */
  changes?: number;
} = {}) {
  let recorded = hazard;
  const detail = (): HazardDetail => ({
    safety_file: file,
    can_edit: canEdit,
    hazard: recorded,
    history: Array.from({ length: changes }, (_, index) => ({
      short_sha: String(index).padStart(8, "0"),
      subject: "Fictional change",
      author_name: "Fictional CSO",
      author_email: "cso@example.com",
      committed_at: "2026-03-02T09:00:00Z",
    })),
    problems: [],
    mitigations: [],
    head_sha: head,
  });
  const writes: Record<string, unknown>[] = [];
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method !== "GET") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      writes.push(body);
      if (write) return write(body);
      recorded = { ...hazard, ...body } as Hazard;
      return json({ hazard: recorded, head_sha: "b".repeat(40) }, editing ? 200 : 201);
    }
    if (url.endsWith("/auth/session/")) return json({ user: person, authenticated: true });
    if (url.endsWith("/hazard-options/"))
      return json({
        severity: [
          { value: "4", label: "4 - Major" },
          { value: "5", label: "5 - Catastrophic" },
        ],
        likelihood: [
          { value: "1", label: "1 - Very low" },
          { value: "3", label: "3 - Medium" },
        ],
        statuses: ["open", "closed", "transferred"],
      });
    if (url.includes("/assessment-preview/")) {
      const selected = new URL(url, "http://localhost");
      return json(
        selected.searchParams.get("likelihood") === "1" ? hazard.residual : hazard.initial,
      );
    }
    if (url.endsWith("/hazards/HAZ-001/")) return json(detail());
    if (url.endsWith("/safety-files/demo/"))
      return json({
        safety_file: file,
        can_edit: canEdit,
        head_sha: head,
        repository_missing: false,
        hazards: [],
      });
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", fetcher);
  render(
    <MantineProvider env="test">
      <MemoryRouter
        initialEntries={[
          route ??
            (editing
              ? "/safety-files/demo/hazards/HAZ-001/edit"
              : "/safety-files/demo/hazards/new"),
        ]}
      >
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </MantineProvider>,
  );
  return { actor: userEvent.setup(), writes, fetcher };
}

// A long interaction: four selects and five fields. Under the full parallel
// suite it runs past the five-second default, so it is given longer.
it("does not assume a low risk and saves only after a deliberate whole-form action", async () => {
  const { actor, writes, fetcher } = start();
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  for (const name of [
    "Severity - initial",
    "Likelihood - initial",
    "Severity - residual",
    "Likelihood - residual",
  ]) {
    expect(screen.getByRole("combobox", { name })).toHaveValue("");
  }
  expect(fetcher.mock.calls.some(([url]) => url.includes("assessment-preview"))).toBe(false);
  await actor.type(title, "Fictional new hazard");
  await actor.type(screen.getByRole("textbox", { name: "Cause" }), "Batch review");
  await actor.type(
    screen.getByRole("textbox", { name: "Effect on the care pathway" }),
    "Delayed care",
  );
  await actor.type(screen.getByRole("textbox", { name: "Potential harm" }), "Avoidable harm");
  await choose(actor, "Severity - initial", "4 - Major");
  await choose(actor, "Likelihood - initial", "3 - Medium");
  await choose(actor, "Severity - residual", "4 - Major");
  await choose(actor, "Likelihood - residual", "1 - Very low");
  expect(
    await screen.findByRole("img", { name: /^Risk level 2, .*: severity 4, likelihood 1$/ }),
  ).toBeInTheDocument();
  expect(writes).toHaveLength(0);
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await screen.findByRole("heading", { name: "HAZ-001: Fictional new hazard" });
  // The hazard's page says what was saved, directly below its title.
  const saved = (await screen.findByText("Hazard saved")).closest<HTMLElement>(
    '[role="status"]',
  );
  if (!saved) throw new Error("The saved message is not a status message");
  expect(saved).toHaveTextContent("HAZ-001 is saved in the hazard log.");
  expectDirectlyBelowTitle(saved);
  expect(writes).toEqual([
    expect.objectContaining({
      expected_head: head,
      title: "Fictional new hazard",
      owner: person.email,
      initial: { severity: 4, likelihood: 3 },
      residual: { severity: 4, likelihood: 1 },
    }),
  ]);
  expect(writes[0]).not.toHaveProperty("id");
  expect(writes[0]).not.toHaveProperty("mitigations");
  expect(writes[0]).not.toHaveProperty("risk_level");
}, 20_000);

it("keeps a stale draft and its original precondition, with a separate-tab comparison link", async () => {
  const { actor, writes } = start({
    editing: true,
    write: () =>
      json({ detail: "This safety file changed after you opened it. Nothing was saved." }, 409),
  });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  await actor.clear(title);
  await actor.type(title, "Unsaved stale judgement");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Nothing was saved");
  expect(alert).toHaveFocus();
  expectDirectlyBelowTitle(alert);
  expect(title).toHaveValue("Unsaved stale judgement");
  const compare = screen.getByRole("link", { name: /Open the latest recorded version/ });
  expect(compare).toHaveAttribute("href", "/safety-files/demo/hazards/HAZ-001");
  expect(compare).toHaveAttribute("target", "_blank");
  expect(writes[0]?.expected_head).toBe(head);
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]?.expected_head).toBe(head);
});

it("associates nested validation errors with the score and retains the draft", async () => {
  const { actor } = start({
    write: () => json({ initial: { severity: ["Select a severity score."] } }, 400),
  });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  await actor.type(title, "Still here");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("combobox", { name: "Severity - initial" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(title).toHaveValue("Still here");
});

it("preserves both assessments and narrative on edit, and makes closure explicit", async () => {
  const { actor, writes } = start({
    editing: true,
    write: () => json({ detail: "A closed hazard requires a justification." }, 400),
  });
  await screen.findByRole("textbox", { name: "Hazard title" });
  expect(screen.getByRole("combobox", { name: "Likelihood - residual" })).toHaveValue(
    "1 - Very low",
  );
  await choose(actor, "Hazard status", "Closed");
  expect(screen.getByText(/Closing or transferring does not reduce risk/)).toBeInTheDocument();
  expect(
    screen.getByRole("textbox", { name: "Risk justification or closure reason" }),
  ).toBeRequired();
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  expect(writes[0]).toEqual(
    expect.objectContaining({
      status: "closed",
      body: hazard.body,
      initial: { severity: 4, likelihood: 3 },
      residual: { severity: 4, likelihood: 1 },
    }),
  );
});

it.each([
  { editing: true, changes: 2, line: "Version: 2, reference aaaaaaaa" },
  { editing: true, changes: 50, line: "Version: 50 or later, reference aaaaaaaa" },
  { editing: true, changes: 0, line: "Reference: aaaaaaaa" },
  { editing: false, changes: 0, line: "Safety file reference: aaaaaaaa" },
])(
  "shows the version opened as '$line', in the body font and in full on hover",
  async ({ editing, changes, line }) => {
    start({ editing, changes });
    const reference = await screen.findByText("a".repeat(8));
    expect(reference.parentElement?.textContent).toBe(line);
    expect(reference.closest("code")).toBeNull();
    expect(reference).toHaveAttribute("title", `Saved version ${head}`);
  },
);

it("does not expose a save form for another owner's file", async () => {
  const { writes } = start({ canEdit: false });
  expect(await screen.findByText("Read-only safety file")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save hazard" })).not.toBeInTheDocument();
  expect(writes).toHaveLength(0);
});

it("names the open safety file beneath Safety files in the side bar, with no link back", async () => {
  start({ route: "/safety-files/demo" });

  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
  const sublink = await within(navigation).findByRole("link", { name: file.name });

  expect(sublink).toHaveAttribute("href", "/safety-files/demo");
  expect(sublink).toHaveAttribute("aria-current", "page");
  expect(within(navigation).getByRole("link", { name: "Safety files" })).not.toHaveAttribute(
    "aria-current",
  );
  expect(screen.queryByRole("link", { name: "All safety files" })).not.toBeInTheDocument();
});

it("names the hazard three deep in the side bar: its file, Hazards, then the hazard", async () => {
  start({ route: "/safety-files/demo/hazards/HAZ-001" });

  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
  const hazardLink = await within(navigation).findByRole("link", { name: "HAZ-001" });

  expect(
    within(navigation)
      .getAllByRole("link")
      .map((link) => link.textContent),
  ).toEqual(["Safety files", file.name, "Hazards", "HAZ-001", "Settings", "Organisations"]);
  expect(hazardLink).toHaveAttribute("href", "/safety-files/demo/hazards/HAZ-001");
  expect(hazardLink).toHaveAttribute("aria-current", "page");
  expect(within(navigation).getByRole("link", { name: "Hazards" })).not.toHaveAttribute(
    "aria-current",
  );
  // The trail is the way back, so the page has no link of its own.
  expect(screen.queryByRole("link", { name: /^Back to/ })).not.toBeInTheDocument();
});

it("names a new hazard's form beneath Hazards in the side bar, with no link back", async () => {
  start();

  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
  await within(navigation).findByRole("link", { name: "Hazards" });

  expect(
    within(navigation)
      .getAllByRole("link")
      .map((link) => link.textContent),
  ).toEqual(["Safety files", file.name, "Hazards", "Settings", "Organisations"]);
  expect(within(navigation).getByRole("link", { name: "Hazards" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.queryByRole("link", { name: /^Back to/ })).not.toBeInTheDocument();
});

it("is titled as the hazard's own page is, with the saved title while it is edited", async () => {
  const { actor } = start({ editing: true });
  const name = `${hazard.id}: ${hazard.title}`;
  expect(await screen.findByRole("heading", { name, level: 1 })).toBeInTheDocument();

  await actor.type(screen.getByRole("textbox", { name: "Hazard title" }), " changed");
  expect(screen.getByRole("heading", { name, level: 1 })).toBeInTheDocument();
});

it.each([false, true])(
  "warns about patient data once, first, and says what saving does (editing: %s)",
  async (editing) => {
    start({ editing });

    const warning = await screen.findByText("Do not enter patient data");
    const title = screen.getByRole("textbox", { name: "Hazard title" });
    const saving = screen.getByText(/^Saving records one version in your name/);
    const save = screen.getByRole("button", { name: "Save hazard" });
    expect(screen.getAllByText(/patient data/)).toHaveLength(1);
    // The warning stands alone: what saving is, and is not, is said by the button
    expect(screen.getByTestId("guidance-note")).toHaveTextContent(
      /^Do not enter patient data$/,
    );
    expect(saving).toHaveTextContent("It is not approval to deploy.");
    for (const [first, second] of [
      [warning, title],
      [title, saving],
      [saving, save],
    ] as const)
      expect(
        first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    expect(screen.queryByText(/Save the whole form|stale form/)).not.toBeInTheDocument();
    expect(screen.queryAllByText(/mitigations.* (do not change here|are linked)/)).toHaveLength(
      editing ? 1 : 0,
    );
  },
);

it("keeps the hazard marked in the side bar while it is edited", async () => {
  start({ editing: true });

  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
  const hazardLink = await within(navigation).findByRole("link", { name: "HAZ-001" });

  expect(hazardLink).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("link", { name: /^Back to/ })).not.toBeInTheDocument();
});

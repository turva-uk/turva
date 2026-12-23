import { MantineProvider } from "@mantine/core";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";

import { App } from "../App";
import type { Commit, Hazard, Mitigation, SafetyFile, User } from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { opened, SAMPLE_HTML_PART } from "../components/markdown-editor/sampleDocument";
import { NEWER_BESIDE_RECORD_SAVE } from "../components/safety/documentSaveOutcome";
import { NEWER_EDITS_NOT_SAVED, SAVE_IN_PROGRESS_MESSAGE } from "../components/warnings";
import type { NarrativeParts } from "../lib/safety";
import { deletePart, SAMPLE_NARRATIVE } from "../test/narrativeParts";
import { expectDirectlyBelowTitle, expectHoverHint } from "../test/test-utils";

const person: User = {
  id: "demo-user",
  email: "cso@example.org",
  first_name: "Anita",
  last_name: "Patel",
  full_name: "Anita Patel",
  organisation: "Fictional Federation",
  job_role: "CSO",
  professional_regulator: "GMC",
  registration_number: "7654321",
  professional_registration: "GMC 7654321",
  registration_verified: false,
  is_cso: true,
  cso_declared_at: "2026-11-11",
  is_verified: true,
  is_staff: false,
  can_create_safety_file: true,
  can_add_organisations: false,
};
const file: SafetyFile = {
  id: "demo-file",
  slug: "demo",
  name: "Fictional deployment",
  standard: "DCB0160",
  standard_display: "DCB0160 - deploying a system",
  organisation: "Fictional Federation",
  owner_name: "Anita Patel",
  visibility: "private",
  url: "/safety-files/demo",
  exists_on_disk: true,
  created_at: "2026-11-11",
  updated_at: "2026-11-11",
};
const hazard: Hazard = {
  id: "HAZ-001",
  title: "Fictional delayed review",
  owner: person.email,
  status: "open",
  created: "2026-11-11",
  updated: "2026-11-11",
  cause: "Delay",
  effect: "Delayed care",
  harm: "Avoidable harm",
  initial: { severity: 4, likelihood: 3, risk_level: 3, risk_label: "Undesirable" },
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
const mitigation: Mitigation = {
  id: "MIT-001",
  title: "Fictional daily safety-netting",
  owner: person.email,
  status: "proposed",
  control_type: "procedural",
  created: "2026-11-11",
  updated: "2026-11-11",
  hazards: [hazard.id],
  evidence: "A fictional report.\n",
  body: "## Notes\n\nFictional only.\n",
};
const head = "a".repeat(40);
const change: Commit = {
  short_sha: "cccccccc",
  subject: "Record MIT-001",
  author_name: "Dr Anita Patel",
  author_email: "a.patel@riverbank.example.nhs.uk",
  committed_at: "2026-02-18T09:00:00Z",
};

/** Choose an option in one of the catalogue's selects: open it, then pick. */
async function choose(actor: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await actor.click(screen.getByRole("combobox", { name }));
  await actor.click(await screen.findByRole("option", { name: option }));
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function start({
  editing = false,
  canEdit = true,
  write,
  path,
  history = [],
  ownerName = null,
  newer = [],
  recordedAs = {},
  narrative = {
    blocks: [opened(0, "## Notes", { kind: "heading" }), opened(1, "Fictional only.")],
    unavailable: null,
  },
}: {
  editing?: boolean;
  canEdit?: boolean;
  write?: (body: Record<string, unknown>) => Response | Promise<Response>;
  /** Where to open, in place of the form */
  path?: string;
  /** The mitigation's changes, as the server sends them */
  history?: Commit[];
  /** The responsible person's name, when the server gives one */
  ownerName?: string | null;
  /** Changes to the recorded mitigation, as the server sends it */
  recordedAs?: Partial<Mitigation>;
  /** The narrative's parts as the server sends them; by default, a heading and a paragraph */
  narrative?: NarrativeParts;
  /** The newer versions a `?since=` request answers with, in turn, and who changed which field */
  newer?: {
    mitigation: Partial<Mitigation>;
    head: string;
    fields: Record<string, number>;
    /** The saves of this mitigation since the version asked about; by default, one */
    commits?: Commit[];
  }[];
} = {}) {
  let recorded: Mitigation = { ...mitigation, ...recordedAs };
  let current = head;
  let changedSince: unknown = null;
  const versions = [...newer];
  const writes: Record<string, unknown>[] = [];
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method !== "GET") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      writes.push(body);
      if (write) return write(body);
      recorded = { ...mitigation, ...body } as Mitigation;
      return json({ mitigation: recorded, head_sha: "b".repeat(40) }, editing ? 200 : 201);
    }
    if (url.endsWith("/auth/session/")) return json({ user: person, authenticated: true });
    if (url.endsWith("/responsible-people/"))
      return json({ people: [{ name: "Anita Patel", email: person.email }], head_sha: head });
    if (url.endsWith("/mitigation-options/"))
      return json({
        statuses: ["proposed", "implemented", "verified", "withdrawn"],
        control_types: ["elimination", "technical", "warning", "procedural"],
      });
    if (url.includes("/mitigations/MIT-001/?since=")) {
      const next = versions.shift();
      if (!next) throw new Error("No newer version to fetch.");
      recorded = { ...recorded, ...next.mitigation };
      current = next.head;
      changedSince = {
        commits: next.commits ?? [change],
        blocks: [null, null],
        deleted: [],
        unavailable: null,
        fields: next.fields,
      };
    }
    if (url.includes("/mitigations/MIT-001/"))
      return json({
        safety_file: file,
        can_edit: canEdit,
        can_give: false,
        delegations: [],
        member_choices: [],
        submissions: [],
        mitigation: recorded,
        owner_name: ownerName,
        hazards: [hazard],
        history,
        problems: [],
        head_sha: current,
        changed_since: changedSince,
        narrative,
        // The same narrative, as the server's reader reads it for the page.
        narrative_reading: {
          available: true,
          unsupported: 0,
          blocks: [
            { type: "element", tag: "h2", children: [{ type: "text", text: "Notes" }] },
            {
              type: "element",
              tag: "p",
              children: [{ type: "text", text: "Fictional only." }],
            },
          ],
        },
      });
    if (url.endsWith("/safety-files/demo/"))
      return json({
        safety_file: file,
        can_edit: canEdit,
        repository_missing: false,
        hazards: [hazard],
        mitigations: [recorded],
        head_sha: head,
      });
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", fetcher);
  // A data router, as `main.tsx` mounts the app: the mitigation form's leave
  // guard blocks links only in one. The file's page comes first, so the
  // back button has somewhere to go.
  const router = createMemoryRouter(
    [
      {
        path: "*",
        element: (
          <SessionProvider>
            <App />
          </SessionProvider>
        ),
      },
    ],
    {
      initialEntries: [
        "/safety-files/demo",
        path ??
          (editing
            ? "/safety-files/demo/mitigations/MIT-001/edit"
            : "/safety-files/demo/mitigations/new?hazard=HAZ-001"),
      ],
      initialIndex: 1,
    },
  );

  render(
    <MantineProvider env="test">
      <RouterProvider router={router} />
    </MantineProvider>,
  );
  return { actor: userEvent.setup(), writes, fetcher, router };
}

it("records a control and explicit hazard links only on a deliberate whole-form save", async () => {
  const { actor, writes } = start();
  const title = await screen.findByRole("textbox", { name: "Mitigation title" });
  expect(screen.getByRole("combobox", { name: "Control type" })).toHaveValue("");
  expect(screen.getByRole("combobox", { name: "Mitigation status" })).toHaveValue("Proposed");
  await actor.type(title, "A fictional control");
  await choose(actor, "Control type", "Technical");
  expect(writes).toHaveLength(0);
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  await screen.findByRole("heading", { name: "MIT-001: A fictional control" });
  // The mitigation's page says what was saved, directly below its title.
  const saved = (await screen.findByText("Mitigation saved")).closest<HTMLElement>(
    '[role="status"]',
  );
  if (!saved) throw new Error("The saved message is not a status message");
  expect(saved).toHaveTextContent("MIT-001 is saved.");
  expectDirectlyBelowTitle(saved);
  expect(writes).toEqual([
    expect.objectContaining({
      title: "A fictional control",
      owner: person.email,
      status: "proposed",
      control_type: "technical",
      hazards: [hazard.id],
      expected_head: head,
    }),
  ]);
  for (const field of ["id", "created", "updated", "initial", "residual", "risk_level"])
    expect(writes[0]).not.toHaveProperty(field);
  expect(
    within(screen.getByRole("table", { name: "Hazards this mitigation addresses" })).getByRole(
      "button",
      { name: "HAZ-001" },
    ),
  ).toBeInTheDocument();
});

it("retains a stale mitigation draft, its links and its original opened version", async () => {
  const { actor, writes, fetcher } = start({
    editing: true,
    write: () =>
      json({ detail: "This safety file changed after you opened it. Nothing was saved." }, 409),
  });
  const title = await screen.findByRole("textbox", { name: "Mitigation title" });
  await actor.clear(title);
  await actor.type(title, "Unsaved control judgement");
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  // No newer version can be fetched here, so the form cannot reopen on it.
  expect(
    await screen.findByText(/Somebody saved a newer version first, and Turva could not reopen/),
  ).toBeInTheDocument();
  expectDirectlyBelowTitle(screen.getByText("Could not save the mitigation"));
  expect(title).toHaveValue("Unsaved control judgement");
  // The button is in the error itself, which says the draft is kept.
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("Your entries have not been cleared.");
  const compare = within(alert).getByRole("link", {
    name: /^Open latest version\s?\(opens in a new tab\)$/,
  });
  expect(compare).toHaveAttribute("target", "_blank");
  expect(compare).toHaveAttribute("href", "/safety-files/demo/mitigations/MIT-001");
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes.every((value) => value.expected_head === head)).toBe(true);
  expect(writes[0]).toMatchObject({
    hazards: mitigation.hazards,
    evidence: mitigation.evidence,
  });
  // The narrative nobody touched is left out, so Turva keeps it as stored.
  expect(writes[0]).not.toHaveProperty("body");
  expect(writes[0]).not.toHaveProperty("narrative");
  expect(
    fetcher.mock.calls.filter(
      ([url, init]) => url.endsWith("/mitigations/MIT-001/") && init.method === "GET",
    ),
  ).toHaveLength(1);
});

it("reopens on the newer version, taking a field only they changed and asking about one both changed", async () => {
  const later = "c".repeat(40);
  let count = 0;
  const { actor, writes } = start({
    editing: true,
    write: (body) => {
      count += 1;
      if (count === 1) {
        return json({ detail: "This safety file changed after you opened it." }, 409);
      }
      return json({ mitigation: { ...mitigation, ...body }, head_sha: "f".repeat(40) });
    },
    newer: [
      {
        mitigation: { status: "implemented", evidence: "Their fictional audit." },
        head: later,
        fields: { status: 0, evidence: 0 },
      },
    ],
  });
  const evidence = await screen.findByRole("textbox", {
    name: "Implementation and verification evidence",
  });
  await actor.clear(evidence);
  await actor.type(evidence, "My fictional test report.");
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));

  await screen.findByText("A newer version was saved while you were editing");
  expect(screen.getByRole("combobox", { name: "Mitigation status" })).toHaveValue(
    "Implemented",
  );
  expect(
    screen.getByText(/^Mitigation status: changed by Dr Anita Patel on 18 Feb 2026/),
  ).toBeVisible();
  const clash = screen.getByRole("radiogroup", {
    name: /Implementation and verification evidence: choose which to keep/i,
  });
  expect(within(clash).getByText("Their fictional audit.")).toBeVisible();
  // The choice stands in the field's place until the form is saved.
  const evidenceBox = () =>
    screen.queryByRole("textbox", { name: "Implementation and verification evidence" });
  expect(evidenceBox()).toBeNull();
  expect(screen.getByRole("combobox", { name: "Mitigation status" })).not.toHaveAttribute(
    "aria-readonly",
    "true",
  );

  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  // The page counts the choice still to make; the choice shows its error.
  const problems = (
    await screen.findByText("Please check the highlighted fields")
  ).closest<HTMLElement>('[role="alert"]');
  expect(problems).toHaveTextContent("1 field needs attention.");
  expect(problems).toHaveFocus();
  expect(clash).toHaveAccessibleDescription(/Choose which to keep\./);
  expect(writes).toHaveLength(1);

  await actor.click(within(clash).getByRole("radio", { name: /Keep your version/ }));
  expect(evidenceBox()).toBeNull();
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({
    expected_head: later,
    status: "implemented",
    evidence: "My fictional test report.",
    hazards: mitigation.hazards,
  });
});

it("shows field validation without clearing evidence and asks for evidence on verification", async () => {
  const { actor } = start({
    editing: true,
    write: () => json({ evidence: ["Record verification evidence."] }, 400),
  });
  await screen.findByRole("textbox", { name: "Mitigation title" });
  await choose(actor, "Mitigation status", "Verified");
  const evidence = screen.getByRole("textbox", {
    name: "Implementation and verification evidence",
  });
  expect(evidence).toBeRequired();
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  // The server's message shows under the field it names, as that field's
  // description, not only in the summary above the form.
  await waitFor(() =>
    expect(evidence).toHaveAccessibleDescription(/Record verification evidence\./),
  );
  expect(evidence).toHaveValue(mitigation.evidence);
  expect(evidence).toHaveAttribute("aria-invalid", "true");
});

it("shows the opening and saved versions in the body font, in full on hover", async () => {
  const { actor } = start({ editing: true, history: [change, change] });
  const opened = (await screen.findByText("Version:")).closest(".mantine-Group-root");
  expect(opened).toHaveTextContent(/^Version:\s*2, reference a{8}$/);
  expect(screen.queryByText(/Opening version/)).not.toBeInTheDocument();
  expect(screen.getByText(/makes this form stale/)).toBeInTheDocument();
  const opening = screen.getByText("a".repeat(8));
  expect(opening.closest("code")).toBeNull();
  await expectHoverHint(opening, `Saved version ${head}`);

  // Saving opens the mitigation's own page.
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  await screen.findByRole("button", { name: "Edit mitigation" });
  const line = screen.getByText("Version:").closest(".mantine-Group-root");
  expect(line).toHaveTextContent(/^Version:\s*2, reference a{8}$/);
  expect(screen.queryByText(/Repository version/)).not.toBeInTheDocument();
  // The page ends with its history: the reminder sentence is gone.
  expect(screen.queryByText(/not approval to deploy/)).not.toBeInTheDocument();
  const saved = screen.getByText("a".repeat(8));
  expect(saved.closest("code")).toBeNull();
  await expectHoverHint(saved, `Saved version ${head}`);
});

it("names the mitigation's history table for a screen reader", async () => {
  start({
    path: "/safety-files/demo/mitigations/MIT-001",
    history: [change],
  });

  const table = await screen.findByRole("table", { name: "Mitigation history" });

  expect(table).toHaveTextContent("Record MIT-001");
  expect(screen.queryByText(/Up to 50/)).not.toBeInTheDocument();
});

it("opens a linked hazard's own page from the mitigation's table", async () => {
  const { actor, fetcher } = start({ path: "/safety-files/demo/mitigations/MIT-001" });
  const table = await screen.findByRole("table", {
    name: "Hazards this mitigation addresses",
  });

  await actor.click(within(table).getByText(hazard.title));

  await waitFor(() =>
    expect(fetcher.mock.calls.some(([url]) => url.endsWith("/hazards/HAZ-001/"))).toBe(true),
  );
});

it("names the responsible person, and renders the narrative, on the mitigation's page", async () => {
  start({ path: "/safety-files/demo/mitigations/MIT-001", ownerName: "Anita Patel" });

  expect(await screen.findByText(`Anita Patel (${person.email})`)).toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Notes" })).toBeInTheDocument();
});

it("opens the edit form from the mitigation's page", async () => {
  const { actor } = start({ path: "/safety-files/demo/mitigations/MIT-001" });

  await actor.click(await screen.findByRole("button", { name: "Edit mitigation" }));

  expect(await screen.findByRole("textbox", { name: "Mitigation title" })).toHaveValue(
    mitigation.title,
  );
});

it("offers a reader no edit button on the mitigation's page", async () => {
  start({ canEdit: false, path: "/safety-files/demo/mitigations/MIT-001" });

  await screen.findByRole("heading", { name: `MIT-001: ${mitigation.title}` });

  expect(screen.queryByRole("button", { name: "Edit mitigation" })).not.toBeInTheDocument();
});

it("does not offer mutation controls for a reader", async () => {
  const { writes } = start({ canEdit: false });
  await screen.findByText("Read-only safety file");
  expect(screen.queryByRole("button", { name: "Save mitigation" })).not.toBeInTheDocument();
  expect(writes).toHaveLength(0);
});

it("lets keyboard users explicitly remove a linked hazard without clearing the evidence", async () => {
  const { actor, writes } = start({ editing: true });
  const remove = await screen.findByRole("button", {
    name: "Remove HAZ-001 from linked hazards",
  });
  remove.focus();
  await actor.keyboard("{Enter}");
  expect(
    screen.queryByRole("button", { name: "Remove HAZ-001 from linked hazards" }),
  ).not.toBeInTheDocument();
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    hazards: [],
    evidence: mitigation.evidence,
  });
  expect(writes[0]).not.toHaveProperty("body");
  expect(writes[0]).not.toHaveProperty("narrative");
});

it.each([
  ["the mitigation's page", "/safety-files/demo/mitigations/MIT-001", "MIT-001"],
  ["its edit form", "/safety-files/demo/mitigations/MIT-001/edit", "MIT-001"],
  [
    "a new mitigation's form",
    "/safety-files/demo/mitigations/new?hazard=HAZ-001",
    "Mitigations",
  ],
])("names %s in the side bar's trail, with no link back", async (_page, path, current) => {
  start({ path });

  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
  const marked = await within(navigation).findByRole("link", { name: current });

  expect(within(navigation).getByRole("link", { name: file.name })).toBeInTheDocument();
  expect(within(navigation).getByRole("link", { name: "Mitigations" })).toBeInTheDocument();
  expect(marked).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("link", { name: /^Back to/ })).not.toBeInTheDocument();
});

/* ------------------------------------------------------------------ */
/*  Leaving with unsaved work (TH-013)                                 */
/* ------------------------------------------------------------------ */

const EDIT = "/safety-files/demo/mitigations/MIT-001/edit";

/** The side bar's link to the open safety file, to leave the form by. */
async function fileLink(): Promise<HTMLElement> {
  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });

  return within(navigation).findByRole("link", { name: file.name });
}

/** A write that answers only when the test says, as a slow network would. */
function heldWrite(): { write: () => Promise<Response>; answer: () => void } {
  let answer = () => {};

  return {
    write: () =>
      new Promise<Response>((resolve) => {
        answer = () => resolve(json({ mitigation, head_sha: "b".repeat(40) }));
      }),
    answer: () => answer(),
  };
}

it("asks before a side bar link leaves a changed mitigation, and Stay keeps the edit", async () => {
  const { actor } = start({ editing: true });
  const title = await screen.findByRole("textbox", { name: "Mitigation title" });

  await actor.type(title, " changed");
  await actor.click(await fileLink());
  await actor.click(
    within(await screen.findByRole("dialog", { name: "Leave this page?" })).getByRole(
      "button",
      {
        name: "Stay",
      },
    ),
  );

  expect(title).toHaveValue(`${mitigation.title} changed`);
});

it("asks before the back button leaves a changed mitigation, and Leave page leaves", async () => {
  const { actor, router } = start({ editing: true });

  await actor.type(
    await screen.findByRole("textbox", { name: "Mitigation title" }),
    " changed",
  );
  await act(() => router.navigate(-1));
  const dialog = await screen.findByRole("dialog", { name: "Leave this page?" });

  expect(router.state.location.pathname).toBe(EDIT);
  await actor.click(within(dialog).getByRole("button", { name: "Leave page" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/safety-files/demo"));
});

it("leaves Record a mitigation at once when nothing was typed", async () => {
  const { actor, router } = start();

  await screen.findByRole("textbox", { name: "Mitigation title" });
  await actor.click(await fileLink());

  await waitFor(() => expect(router.state.location.pathname).toBe("/safety-files/demo"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("asks before a side bar link leaves a mitigation whose narrative alone was changed", async () => {
  const { actor, router } = start({ editing: true, narrative: SAMPLE_NARRATIVE });

  await screen.findByRole("textbox", { name: "Additional narrative" });
  await deletePart(SAMPLE_HTML_PART);
  await actor.click(await fileLink());

  const dialog = await screen.findByRole("dialog", { name: "Leave this page?" });

  await actor.click(within(dialog).getByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(router.state.location.pathname).toMatch(/\/edit$/);
});

it("leaves at once when an edit was typed and then deleted again", async () => {
  const { actor, router } = start({ editing: true });
  const title = await screen.findByRole("textbox", { name: "Mitigation title" });

  await actor.type(title, "x");
  await actor.type(title, "{Backspace}");
  await actor.click(await fileLink());

  await waitFor(() => expect(router.state.location.pathname).toBe("/safety-files/demo"));
});

it("asks before Discard draft throws a change away, and asks once", async () => {
  const { actor, router } = start({ editing: true });

  await actor.type(
    await screen.findByRole("textbox", { name: "Mitigation title" }),
    " changed",
  );
  await actor.click(screen.getByRole("button", { name: "Discard draft" }));
  await actor.click(
    within(await screen.findByRole("dialog", { name: "Discard your changes?" })).getByRole(
      "button",
      { name: "Discard changes" },
    ),
  );

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/safety-files/demo/mitigations/MIT-001"),
  );
  expect(screen.queryByRole("dialog", { name: "Leave this page?" })).not.toBeInTheDocument();
});

it("asks the browser to warn on a reload only once the mitigation has changed", async () => {
  const { actor } = start({ editing: true });
  const title = await screen.findByRole("textbox", { name: "Mitigation title" });
  const unload = () => {
    const event = new Event("beforeunload", { cancelable: true });

    window.dispatchEvent(event);

    return event.defaultPrevented;
  };

  expect(unload()).toBe(false);
  await actor.type(title, " changed");
  expect(unload()).toBe(true);
});

it("says a save is still in progress when a link is followed during it", async () => {
  const held = heldWrite();
  const { actor } = start({ editing: true, write: held.write });

  await actor.type(
    await screen.findByRole("textbox", { name: "Mitigation title" }),
    " changed",
  );
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  await actor.click(await fileLink());

  expect(await screen.findByText(SAVE_IN_PROGRESS_MESSAGE)).toBeInTheDocument();
});

it("stays after a save that answers once more was typed, and keeps the newer words", async () => {
  const held = heldWrite();
  const { actor, router, writes } = start({ editing: true, write: held.write });
  const title = await screen.findByRole("textbox", { name: "Mitigation title" });

  await actor.type(title, " changed");
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  await actor.type(title, " again");
  await act(async () => held.answer());

  const message = await screen.findByText(NEWER_EDITS_NOT_SAVED);

  expectDirectlyBelowTitle(
    message.closest<HTMLElement>("[data-testid=form-status]") ?? message,
  );
  expect(router.state.location.pathname).toBe(EDIT);
  expect(title).toHaveValue(`${mitigation.title} changed again`);
  expect(screen.getByRole("link", { name: /Open the saved mitigation/ })).toHaveAttribute(
    "href",
    "/safety-files/demo/mitigations/MIT-001",
  );
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  expect(writes).toHaveLength(1);
});

it("moves to the saved mitigation, without asking, when nothing was typed during the save", async () => {
  const held = heldWrite();
  const { actor, router } = start({ editing: true, write: held.write });

  await actor.type(
    await screen.findByRole("textbox", { name: "Mitigation title" }),
    " changed",
  );
  await actor.click(screen.getByRole("button", { name: "Save mitigation" }));
  await act(async () => held.answer());

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/safety-files/demo/mitigations/MIT-001"),
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

/* A check in the background for a newer save of the open mitigation */

it("says beside Save that somebody saved a newer version, and drops it once the form reopens", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const later = "c".repeat(40);
    const theirs = {
      mitigation: { status: "implemented" as const },
      head: later,
      fields: { status: 0 },
    };
    let count = 0;
    const { fetcher } = start({
      editing: true,
      write: () => {
        count += 1;
        return count === 1
          ? json({ detail: "This safety file changed after you opened it." }, 409)
          : json({ mitigation, head_sha: "f".repeat(40) });
      },
      newer: [theirs, theirs],
    });
    await screen.findByRole("button", { name: "Save mitigation" });
    expect(screen.queryByText(NEWER_BESIDE_RECORD_SAVE)).toBeNull();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    const line = await screen.findByText(NEWER_BESIDE_RECORD_SAVE);
    expect(line.closest('[role="status"]')).not.toBeNull();
    expect(
      fetcher.mock.calls.some(([url]) =>
        String(url).includes(`/mitigations/MIT-001/?since=${head}`),
      ),
    ).toBe(true);
    expect(
      screen.getByText("A newer version was saved while you are editing"),
    ).toBeInTheDocument();

    act(() => {
      screen.getByRole("button", { name: "Save mitigation" }).click();
    });

    await screen.findByText("A newer version was saved while you were editing");
    expect(screen.queryByText(NEWER_BESIDE_RECORD_SAVE)).toBeNull();
    // The message below the title goes too, once the form is on the newer version.
    expect(screen.queryByText("A newer version was saved while you are editing")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("says nothing when the only newer saves were to other records in the file", async () => {
  const { fetcher } = start({
    editing: true,
    newer: [{ mitigation: {}, head: "c".repeat(40), fields: {}, commits: [] }],
  });
  await screen.findByRole("button", { name: "Save mitigation" });

  act(() => {
    window.dispatchEvent(new Event("focus"));
  });

  await waitFor(() =>
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("?since="))).toBe(true),
  );
  expect(screen.queryByText(NEWER_BESIDE_RECORD_SAVE)).toBeNull();
});

it("makes no check while recording a new mitigation", async () => {
  const { fetcher } = start();
  await screen.findByRole("button", { name: "Save mitigation" });

  act(() => {
    window.dispatchEvent(new Event("focus"));
  });

  expect(fetcher.mock.calls.some(([url]) => String(url).includes("?since="))).toBe(false);
  expect(screen.queryByText(NEWER_BESIDE_RECORD_SAVE)).toBeNull();
});

it("shows a linked hazard it could not read under the title, and names it in place", async () => {
  start({
    path: "/safety-files/demo/mitigations/MIT-001",
    recordedAs: { hazards: [hazard.id, "HAZ-009"] },
  });

  expectDirectlyBelowTitle(await screen.findByText("Linked hazard unavailable"));
  // In the linked hazards part, after its heading, with the hazard that could be read.
  const line = screen.getByText("Not available: HAZ-009.");
  const heading = screen.getByRole("heading", { name: "Linked hazards" });
  expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it("says a mitigation it cannot edit is read only, under the title", async () => {
  start({ editing: true, recordedAs: { status: "under review" } });

  expectDirectlyBelowTitle(await screen.findByText("Read-only mitigation"));
  expect(screen.getByRole("textbox", { name: "Recorded status" })).toHaveValue("under review");
});

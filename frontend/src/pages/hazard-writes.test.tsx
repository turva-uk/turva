import { MantineProvider } from "@mantine/core";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, it, vi } from "vitest";

import { App } from "../App";
import type {
  Hazard,
  HazardDetail,
  RecordChanges,
  SafetyFile,
  SavedChange,
  User,
} from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { opened, SAMPLE_HTML_PART } from "../components/markdown-editor/sampleDocument";
import { structureOf } from "../components/markdown-editor/structure";
import { NEWER_BESIDE_RECORD_SAVE } from "../components/safety/documentSaveOutcome";
import { NEWER_EDITS_NOT_SAVED, SAVE_IN_PROGRESS_MESSAGE } from "../components/warnings";
import { deletePart, lockedPart, SAMPLE_NARRATIVE } from "../test/narrativeParts";
import {
  expectDirectlyBelowTitle,
  expectFieldNotice,
  expectHoverHint,
} from "../test/test-utils";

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
  can_create_safety_file: true,
  can_add_organisations: false,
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

/** Somebody else's save, after the form opened. */
const theirSave: SavedChange = {
  short_sha: "cccccccc",
  subject: "feat(HAZ-001): update hazard - Fictional delayed review",
  author_name: "Sam Okafor",
  author_email: "s.okafor@riverbank.example.nhs.uk",
  committed_at: "2026-12-14T10:30:00Z",
  by_you: false,
};

/** A newer version the form reopens on: the hazard's changed values, and who changed which. */
interface Newer {
  hazard: Partial<Hazard>;
  head: string;
  fields: Record<string, number>;
  /** The newer narrative's parts, and who last changed each, when they changed it */
  narrative?: { parts: HazardDetail["narrative"]; blocks: (number | null)[] };
  /** The saves of this hazard since the version asked about; by default, theirs */
  commits?: SavedChange[];
}

/** The server's `changed_since` for one save by somebody else. */
function changedSince(
  fields: Record<string, number>,
  blocks: (number | null)[] = [null],
  commits: SavedChange[] = [theirSave],
): RecordChanges {
  const deleted = blocks.flatMap((commit, id) => (commit === null ? [] : [{ id, commit }]));

  return { commits, blocks, deleted, unavailable: null, fields };
}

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
  narrative,
  newer = [],
}: {
  editing?: boolean;
  canEdit?: boolean;
  write?: (body: Record<string, unknown>) => Response | Promise<Response>;
  /** Open this page instead of the hazard form */
  route?: string;
  /** How many changes the hazard's history holds */
  changes?: number;
  /** The narrative's parts as the server sends them; by default, the stored narrative's one part */
  narrative?: HazardDetail["narrative"];
  /** The newer versions a `?since=` request answers with, in turn */
  newer?: Newer[];
} = {}) {
  let recorded = hazard;
  let current = head;
  let parts = narrative;
  const versions = [...newer];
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
    head_sha: current,
    narrative: parts ?? { blocks: [opened(0, recorded.body.trim())], unavailable: null },
    changed_since: null,
    narrative_reading: {
      available: true,
      unsupported: 0,
      blocks: [
        { type: "element", tag: "p", children: [{ type: "text", text: recorded.body.trim() }] },
      ],
    },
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
    if (url.endsWith("/responsible-people/"))
      return json({ people: [{ name: "Anita Patel", email: person.email }], head_sha: head });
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
    if (url.includes("/hazards/HAZ-001/?since=")) {
      const next = versions.shift();
      if (!next) throw new Error("No newer version to fetch.");
      recorded = { ...recorded, ...next.hazard };
      current = next.head;
      parts = next.narrative?.parts ?? parts;
      return json({
        ...detail(),
        changed_since: changedSince(next.fields, next.narrative?.blocks, next.commits),
      });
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
  // A data router, as `main.tsx` mounts the app: the hazard form's leave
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
        route ??
          (editing
            ? "/safety-files/demo/hazards/HAZ-001/edit"
            : "/safety-files/demo/hazards/new"),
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

it("shows a refused responsible person on the field and keeps the draft (#330)", async () => {
  const refusal = "Choose someone on this file's clinical safety team.";
  const { actor, writes } = start({
    editing: true,
    write: () => json({ owner: [refusal] }, 400),
  });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  const owner = screen.getByRole("combobox", { name: "Responsible person" });
  await waitFor(() => expect(owner).toHaveValue(`Anita Patel (${person.email})`));
  await actor.clear(title);
  await actor.type(title, "Kept draft");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));

  await waitFor(() => expect(owner).toHaveAccessibleDescription(new RegExp(refusal)));
  expect(writes).toHaveLength(1);
  expect(title).toHaveValue("Kept draft");
});

/** Answers the first `refusals` saves with a 409, then saves. */
function refusing(refusals: number) {
  let count = 0;

  return (body: Record<string, unknown>) => {
    count += 1;
    if (count <= refusals) {
      return json(
        { detail: "This safety file changed after you opened it. Nothing was saved." },
        409,
      );
    }

    return json({ hazard: { ...hazard, ...body }, head_sha: "f".repeat(40) });
  };
}

it("reopens on the newer version after a 409, keeping the draft and taking a field only they changed", async () => {
  const later = "c".repeat(40);
  const { actor, writes } = start({
    editing: true,
    write: refusing(1),
    newer: [{ hazard: { cause: "Overnight batch review" }, head: later, fields: { cause: 0 } }],
  });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  await actor.clear(title);
  await actor.type(title, "Unsaved stale judgement");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));

  const reopened = await screen.findByText("A newer version was saved while you were editing");
  expect(reopened).toBeVisible();
  expect(screen.getByText(/Nothing has been saved yet/)).toBeVisible();
  expect(screen.getByRole("textbox", { name: "Hazard title" })).toHaveValue(
    "Unsaved stale judgement",
  );
  expect(screen.getByRole("textbox", { name: "Cause" })).toHaveValue("Overnight batch review");
  expect(screen.getByText(/^Cause: changed by Sam Okafor on 14 Dec 2026/)).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]?.expected_head).toBe(head);

  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({
    expected_head: later,
    title: "Unsaved stale judgement",
    cause: "Overnight batch review",
  });
  expect(writes[1]).not.toHaveProperty("risk_level");
});

it("will not save a field both changed until the person picks one", async () => {
  const later = "c".repeat(40);
  const { actor, writes } = start({
    editing: true,
    write: refusing(1),
    newer: [{ hazard: { cause: "Overnight batch review" }, head: later, fields: { cause: 0 } }],
  });
  const cause = await screen.findByRole("textbox", { name: "Cause" });
  await actor.clear(cause);
  await actor.type(cause, "My fictional cause");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await screen.findByRole("radiogroup", { name: /Cause: choose which to keep/i });
  // The choice stands in the field's place.
  expect(screen.queryByRole("textbox", { name: "Cause" })).toBeNull();

  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  // The page counts the choice still to make; the choice shows its error.
  const problems = (
    await screen.findByText("Please check the highlighted fields")
  ).closest<HTMLElement>('[role="alert"]');
  expect(problems).toHaveTextContent("1 field needs attention.");
  expect(problems).toHaveFocus();
  expect(
    screen.getByRole("radiogroup", { name: /Cause: choose which to keep/i }),
  ).toHaveAccessibleDescription(/Choose which to keep\./);
  expect(writes).toHaveLength(1);

  await actor.click(screen.getByRole("radio", { name: /Keep Sam Okafor's version/ }));
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({ expected_head: later, cause: "Overnight batch review" });
});

/** Reopens the form on a clash over the cause: the person's "My fictional cause" against Sam Okafor's. */
async function reopenOnACauseClash() {
  const started = start({
    editing: true,
    write: refusing(1),
    newer: [
      {
        hazard: { cause: "Overnight batch review" },
        head: "c".repeat(40),
        fields: { cause: 0 },
      },
    ],
  });
  const cause = await screen.findByRole("textbox", { name: "Cause" });
  await started.actor.clear(cause);
  await started.actor.type(cause, "My fictional cause");
  await started.actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await screen.findByRole("radiogroup", { name: /Cause: choose which to keep/i });

  return started;
}

it("shows only the choice in place of a field both changed, until the form is saved", async () => {
  const { actor, writes } = await reopenOnACauseClash();

  // No box to type in, before or after the choice: what is saved is the version chosen.
  expect(screen.queryByRole("textbox", { name: "Cause" })).toBeNull();
  expect(screen.getByRole("textbox", { name: "Hazard title" })).toBeVisible();
  await actor.click(screen.getByRole("radio", { name: /Keep Sam Okafor's version/ }));
  expect(screen.queryByRole("textbox", { name: "Cause" })).toBeNull();
  expect(
    screen.getByRole("radiogroup", { name: /Cause: choose which to keep/i }),
  ).toBeVisible();

  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({ cause: "Overnight batch review" });
});

it("saves the version chosen last when the person changes their mind", async () => {
  const { actor, writes } = await reopenOnACauseClash();

  await actor.click(screen.getByRole("radio", { name: /Keep Sam Okafor's version/ }));
  await actor.click(screen.getByRole("radio", { name: /Keep your version/ }));
  expect(screen.queryByRole("dialog")).toBeNull();

  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({ cause: "My fictional cause" });
});

it("saves the person's own version as they edited it, when neither fits", async () => {
  const { actor, writes } = await reopenOnACauseClash();

  expect(screen.queryByRole("textbox", { name: "Cause" })).toBeNull();
  await actor.click(screen.getByRole("radio", { name: "Edit your version" }));

  const field = screen.getByRole("textbox", { name: "Cause" });
  expect(field).toHaveValue("My fictional cause");
  await actor.clear(field);
  await actor.type(field, "A cause neither of us wrote");

  // Switching away and back keeps what was typed.
  await actor.click(screen.getByRole("radio", { name: /Keep Sam Okafor's version/ }));
  await actor.click(screen.getByRole("radio", { name: "Edit your version" }));
  expect(screen.getByRole("textbox", { name: "Cause" })).toHaveValue(
    "A cause neither of us wrote",
  );

  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({ cause: "A cause neither of us wrote" });
});

it("settles scores both changed as any field, with the level only from the server", async () => {
  const later = "c".repeat(40);
  const { actor, writes } = start({
    editing: true,
    write: refusing(1),
    newer: [
      {
        hazard: { initial: { ...hazard.initial, likelihood: 1 } },
        head: later,
        fields: { initial: 0 },
      },
    ],
  });
  await screen.findByRole("textbox", { name: "Hazard title" });
  await choose(actor, "Severity - initial", "5 - Catastrophic");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));

  const clash = await screen.findByRole("radiogroup", {
    name: /Your initial assessment: choose which to keep/i,
  });
  expect(
    within(clash).getByText("Severity 5 - Catastrophic, likelihood 3 - Medium"),
  ).toBeVisible();
  expect(within(clash).getByText("Severity 4 - Major, likelihood 1 - Very low")).toBeVisible();
  expect(within(clash).queryByRole("img", { name: /^Risk level/ })).toBeNull();

  await actor.click(within(clash).getByRole("radio", { name: /Keep your version/ }));
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({
    expected_head: later,
    initial: { severity: 5, likelihood: 3 },
  });
  expect(writes[1]?.initial).not.toHaveProperty("risk_level");
}, 20_000);

it("carries the person's narrative parts over onto theirs, and will not save until each is decided", async () => {
  const blocks = SAMPLE_NARRATIVE.blocks ?? [];
  const theirs = blocks.map((block) =>
    block.id === 2 ? opened(2, "Their fictional conclusion.", { sha256: "their hash" }) : block,
  );
  const { actor, writes } = start({
    editing: true,
    write: refusing(1),
    narrative: SAMPLE_NARRATIVE,
    newer: [
      {
        hazard: { body: "Their fictional narrative." },
        head: "c".repeat(40),
        fields: {},
        narrative: {
          parts: { blocks: theirs, unavailable: null },
          blocks: theirs.map((block) => (block.id === 2 ? 0 : null)),
        },
      },
    ],
  });
  await screen.findByRole("textbox", { name: "Additional narrative" });
  await deletePart(SAMPLE_HTML_PART);
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await screen.findByText("A newer version was saved while you were editing");
  // The narrative's clash asks as a field's does, with its own choices.
  expect(await screen.findByRole("radiogroup", { name: "Choose which to keep" })).toBeVisible();

  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  // The page counts each part still to decide, which shows its own error.
  const problems = (
    await screen.findByText("Please check the highlighted fields")
  ).closest<HTMLElement>('[role="alert"]');
  expect(problems).toHaveTextContent(/\d+ fields? needs? attention\./);
  expect(problems).toHaveFocus();
  expect(
    screen.getByRole("radiogroup", { name: "Choose which to keep" }),
  ).toHaveAccessibleDescription(/Choose which to keep\./);
  expect(writes).toHaveLength(1);
});

it("reopens again when somebody else saves first a second time", async () => {
  const later = "c".repeat(40);
  const latest = "d".repeat(40);
  const { actor, writes } = start({
    editing: true,
    write: refusing(2),
    newer: [
      { hazard: { cause: "Overnight batch review" }, head: later, fields: { cause: 0 } },
      { hazard: { harm: "Fictional serious harm" }, head: latest, fields: { harm: 0 } },
    ],
  });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  await actor.clear(title);
  await actor.type(title, "Unsaved stale judgement");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "Cause" })).toHaveValue(
      "Overnight batch review",
    ),
  );

  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() =>
    expect(screen.getByRole("textbox", { name: "Potential harm" })).toHaveValue(
      "Fictional serious harm",
    ),
  );
  expect(screen.getByRole("textbox", { name: "Hazard title" })).toHaveValue(
    "Unsaved stale judgement",
  );
  expect(screen.getByRole("textbox", { name: "Cause" })).toHaveValue("Overnight batch review");
  expect(writes.map((write) => write.expected_head)).toEqual([head, later]);

  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(3));
  expect(writes[2]).toMatchObject({
    expected_head: latest,
    title: "Unsaved stale judgement",
    harm: "Fictional serious harm",
  });
});

it("keeps the draft and the version it opened when the newer version cannot be fetched", async () => {
  const { actor, writes } = start({ editing: true, write: refusing(2) });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  await actor.clear(title);
  await actor.type(title, "Unsaved stale judgement");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("could not reopen the form on it");
  expect(alert).toHaveTextContent("Nothing was saved");
  expect(alert).toHaveFocus();
  expectDirectlyBelowTitle(alert);
  expect(title).toHaveValue("Unsaved stale judgement");
  const compare = screen.getByRole("link", { name: /Open the latest recorded version/ });
  expect(compare).toHaveAttribute("href", "/safety-files/demo/hazards/HAZ-001");
  expect(compare).toHaveAttribute("target", "_blank");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes.map((write) => write.expected_head)).toEqual([head, head]);
});

it("says directly below the title how many fields need attention, and moves focus there on every press", async () => {
  const { actor, writes } = start({ editing: true });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  await actor.clear(title);

  const save = screen.getByRole("button", { name: "Save hazard" });
  expect(save).not.toHaveAttribute("aria-disabled", "true");
  await actor.click(save);

  const problems = (
    await screen.findByText("Please check the highlighted fields")
  ).closest<HTMLElement>('[role="alert"]');
  if (!problems) throw new Error("The count is not an alert");
  expect(problems).toHaveTextContent("1 field needs attention.");
  expect(problems).toHaveFocus();
  expectDirectlyBelowTitle(problems);
  expect(title).toHaveAccessibleDescription(/Give the hazard a title\./);
  expect(screen.queryByRole("alert", { name: "Hazard validation problems" })).toBeNull();

  // A second press, with the message still showing, moves focus back to it.
  await actor.click(save);
  await waitFor(() =>
    expect(
      screen.getByText("Please check the highlighted fields").closest('[role="alert"]'),
    ).toHaveFocus(),
  );
  expect(writes).toHaveLength(0);

  // A save takes the message away.
  await actor.type(title, "Fictional title");
  await actor.click(save);
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(screen.queryByText("Please check the highlighted fields")).toBeNull();
});

it("says directly below the title when Turva cannot prove the narrative's save, and keeps the draft", async () => {
  const { actor, writes } = start({
    editing: true,
    write: () =>
      json(
        {
          detail: "Nothing was saved, because part 1 no longer matches what you opened.",
          entries: [0],
        },
        422,
      ),
  });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  await actor.clear(title);
  await actor.type(title, "Unsaved judgement");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("part 1 no longer matches what you opened");
  expectDirectlyBelowTitle(alert);
  expect(title).toHaveValue("Unsaved judgement");
  expect(writes).toHaveLength(1);
});

it("edits a narrative as its file's site shows it, with underline, strikethrough and callouts as words", async () => {
  // Found in the walk through on 21 December 2026: the form dropped the
  // file's site settings, so a new file's narrative had neither button and
  // opened `!!! note` locked, as an older file's does.
  const callout = '!!! note "Check the dose"\n    Before every fictional clinic.';
  start({
    editing: true,
    narrative: {
      blocks: [
        opened(0, callout, {
          kind: "admonition",
          structure: structureOf(callout, true, false),
        }),
      ],
      unavailable: null,
      marks: true,
      callouts: false,
    },
  });

  await screen.findByRole("textbox", { name: "Additional narrative" });
  expect(await screen.findByLabelText("Underline")).toBeInTheDocument();
  expect(screen.getByLabelText("Strikethrough")).toBeInTheDocument();
  expect(document.querySelector("[data-locked-part]")).toBeNull();
  expect(screen.getByText(/Check the dose/)).toBeInTheDocument();
});

it("edits a narrative as an older file's site shows it when Turva sends no settings", async () => {
  const callout = '!!! note "Check the dose"\n    Before every fictional clinic.';
  start({
    editing: true,
    narrative: {
      blocks: [
        opened(0, callout, { kind: "admonition", structure: structureOf(callout, true) }),
      ],
      unavailable: null,
    },
  });

  await screen.findByRole("textbox", { name: "Additional narrative" });
  expect(screen.queryByLabelText("Underline")).toBeNull();
  expect(screen.queryByLabelText("Strikethrough")).toBeNull();
  expect(await lockedPart(0)).toBeInTheDocument();
});

it("shows a narrative Turva cannot open read-only, with why, and saves the other fields", async () => {
  const { actor, writes } = start({
    editing: true,
    narrative: { blocks: null, unavailable: "This narrative is too large to edit here." },
  });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
  expect(screen.getByText("This narrative is too large to edit here.")).toBeInTheDocument();
  expect(screen.getByText("Fictional narrative.")).toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "Additional narrative" })).toBeNull();
  await actor.type(title, " edited");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).not.toHaveProperty("narrative");
  expect(writes[0]).not.toHaveProperty("body");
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
  // A small notice beside the choice, not a large card under the title.
  expectFieldNotice(
    "Closing or transferring does not reduce risk",
    "The assessment and history remain. Closing needs a reason; transferring does not record acceptance by another organisation.",
  );
  expect(screen.queryByTestId("page-state-message")).not.toBeInTheDocument();
  expect(
    screen.getByRole("textbox", { name: "Risk justification or closure reason" }),
  ).toBeRequired();
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  expect(writes[0]).toEqual(
    expect.objectContaining({
      status: "closed",
      initial: { severity: 4, likelihood: 3 },
      residual: { severity: 4, likelihood: 1 },
    }),
  );
  // The narrative nobody touched is left out, so Turva keeps it exactly as
  // stored; its text is never sent back (ADR 0014).
  expect(writes[0]).not.toHaveProperty("body");
  expect(writes[0]).not.toHaveProperty("narrative");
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
    expect(reference.closest("p")?.textContent).toBe(line);
    expect(reference.closest("code")).toBeNull();
    await expectHoverHint(reference, `Saved version ${head}`);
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
  ).toEqual([
    "Safety files",
    file.name,
    "Hazards",
    "HAZ-001",
    "Settings",
    "Guides",
    "Organisations",
  ]);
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
  ).toEqual(["Safety files", file.name, "Hazards", "Settings", "Guides", "Organisations"]);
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

/* ------------------------------------------------------------------ */
/*  Leaving with unsaved work (TH-013)                                 */
/* ------------------------------------------------------------------ */

/** The side bar's link to the open safety file, to leave the form by. */
async function fileLink(): Promise<HTMLElement> {
  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });

  return within(navigation).findByRole("link", { name: file.name });
}

/** A write that answers only when the test says, as a slow network would. */
function heldWrite(): {
  write: () => Promise<Response>;
  answer: () => void;
} {
  let answer = () => {};

  return {
    write: () =>
      new Promise<Response>((resolve) => {
        answer = () =>
          resolve(
            json({ hazard: { ...hazard, title: "Saved title" }, head_sha: "b".repeat(40) }),
          );
      }),
    answer: () => answer(),
  };
}

it("asks before a side bar link leaves a changed hazard, and Stay keeps the edit", async () => {
  const { actor } = start({ editing: true });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });

  await actor.type(title, " changed");
  await actor.click(await fileLink());

  const dialog = await screen.findByRole("dialog", { name: "Leave this page?" });

  await actor.click(within(dialog).getByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(title).toHaveValue(`${hazard.title} changed`);
});

it("asks before the back button leaves a changed hazard, and Leave page leaves", async () => {
  const { actor, router } = start({ editing: true });

  await actor.type(await screen.findByRole("textbox", { name: "Hazard title" }), " changed");
  await act(() => router.navigate(-1));

  const dialog = await screen.findByRole("dialog", { name: "Leave this page?" });

  expect(router.state.location.pathname).toBe("/safety-files/demo/hazards/HAZ-001/edit");
  await actor.click(within(dialog).getByRole("button", { name: "Leave page" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/safety-files/demo"));
});

it("asks before a side bar link leaves a hazard whose narrative alone was changed", async () => {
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
  const title = await screen.findByRole("textbox", { name: "Hazard title" });

  await actor.type(title, "x");
  await actor.type(title, "{Backspace}");
  await actor.click(await fileLink());

  await waitFor(() => expect(router.state.location.pathname).toBe("/safety-files/demo"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("leaves Record a hazard at once when nothing was typed", async () => {
  const { actor, router } = start();

  await screen.findByRole("textbox", { name: "Hazard title" });
  await actor.click(await fileLink());

  await waitFor(() => expect(router.state.location.pathname).toBe("/safety-files/demo"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("asks before Discard draft throws a change away, and only then", async () => {
  const { actor, router } = start({ editing: true });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });

  await actor.type(title, " changed");
  await actor.click(screen.getByRole("button", { name: "Discard draft" }));

  const dialog = await screen.findByRole("dialog", { name: "Discard your changes?" });

  await actor.click(within(dialog).getByRole("button", { name: "Keep editing" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(title).toHaveValue(`${hazard.title} changed`);

  await actor.click(screen.getByRole("button", { name: "Discard draft" }));
  await actor.click(
    within(await screen.findByRole("dialog", { name: "Discard your changes?" })).getByRole(
      "button",
      { name: "Discard changes" },
    ),
  );

  // One question, not a second "Leave this page?" as it goes.
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/safety-files/demo/hazards/HAZ-001"),
  );
  expect(screen.queryByRole("dialog", { name: "Leave this page?" })).not.toBeInTheDocument();
});

it("asks the browser to warn on a reload only once the hazard has changed", async () => {
  const { actor } = start({ editing: true });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });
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

  await actor.type(await screen.findByRole("textbox", { name: "Hazard title" }), " changed");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await actor.click(await fileLink());

  expect(await screen.findByText(SAVE_IN_PROGRESS_MESSAGE)).toBeInTheDocument();
});

it("stays after a save that answers once more was typed, and keeps the newer words", async () => {
  const held = heldWrite();
  const { actor, router, writes } = start({ editing: true, write: held.write });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });

  await actor.type(title, " changed");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  // Typed while the save is sent: the fields stay editable.
  await actor.type(title, " again");
  await act(async () => held.answer());

  const message = await screen.findByText(NEWER_EDITS_NOT_SAVED);

  expectDirectlyBelowTitle(
    message.closest<HTMLElement>("[data-testid=form-status]") ?? message,
  );
  expect(router.state.location.pathname).toBe("/safety-files/demo/hazards/HAZ-001/edit");
  expect(title).toHaveValue(`${hazard.title} changed again`);
  expect(screen.getByRole("link", { name: /Open the saved hazard/ })).toHaveAttribute(
    "href",
    "/safety-files/demo/hazards/HAZ-001",
  );
  // The draft belongs to the version before the save: never saved again.
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  expect(writes).toHaveLength(1);

  // Leaving still asks, since the newer words are not saved.
  await actor.click(await fileLink());
  expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeInTheDocument();
});

it("moves to the saved hazard, without asking, when nothing was typed during the save", async () => {
  const held = heldWrite();
  const { actor, router } = start({ editing: true, write: held.write });

  await actor.type(await screen.findByRole("textbox", { name: "Hazard title" }), " changed");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));
  await act(async () => held.answer());

  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/safety-files/demo/hazards/HAZ-001"),
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

/* A check in the background for a newer save of the open hazard */

/** Whether the page has asked the server what changed since `version`. */
function askedSince(fetcher: ReturnType<typeof vi.fn>, version: string): boolean {
  return fetcher.mock.calls.some(([url]) => String(url).includes(`?since=${version}`));
}

/** The person comes back to the window, which starts a check. */
function comeBack() {
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
}

it("says beside Save, a minute after the form opened, that somebody saved a newer version", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const { fetcher } = start({
      editing: true,
      newer: [
        {
          hazard: { cause: "Their fictional cause" },
          head: "c".repeat(40),
          fields: { cause: 0 },
        },
      ],
    });
    await screen.findByRole("textbox", { name: "Cause" });
    expect(screen.queryByText(NEWER_BESIDE_RECORD_SAVE)).toBeNull();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    const line = await screen.findByText(NEWER_BESIDE_RECORD_SAVE);
    expect(line.closest('[role="status"]')).not.toBeNull();
    expect(askedSince(fetcher, head)).toBe(true);
    // The same message below the title as a safety document shows, naming who.
    expect(
      screen
        .getByText("A newer version was saved while you are editing")
        .closest('[role="status"]'),
    ).toHaveTextContent(/Sam Okafor saved the hazard on 14 Dec 2026/);
    // A warning only: the draft is untouched, and nothing is saved.
    expect(screen.getByRole("textbox", { name: "Cause" })).toHaveValue(hazard.cause);
  } finally {
    vi.useRealTimers();
  }
});

it("says you, not your own name, when the newer save was yours from another tab", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    start({
      editing: true,
      newer: [
        {
          hazard: { cause: "Their fictional cause" },
          head: "c".repeat(40),
          fields: { cause: 0 },
          commits: [{ ...theirSave, author_name: "Dr Anita Patel", by_you: true }],
        },
      ],
    });
    await screen.findByRole("textbox", { name: "Cause" });

    act(() => {
      vi.advanceTimersByTime(60_000);
    });

    expect(
      await screen.findByText(/^You saved the hazard elsewhere, such as in another tab/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Dr Anita Patel/)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("says nothing when the only newer saves were to other records in the file", async () => {
  const { fetcher } = start({
    editing: true,
    newer: [{ hazard: {}, head: "c".repeat(40), fields: {}, commits: [] }],
  });
  await screen.findByRole("textbox", { name: "Cause" });

  comeBack();

  await waitFor(() => expect(askedSince(fetcher, head)).toBe(true));
  expect(screen.queryByText(NEWER_BESIDE_RECORD_SAVE)).toBeNull();
});

it("drops the line once a refused save reopens the form on the newer version", async () => {
  const later = "c".repeat(40);
  const theirs = {
    hazard: { cause: "Their fictional cause" },
    head: later,
    fields: { cause: 0 },
  };
  const { actor } = start({ editing: true, write: refusing(1), newer: [theirs, theirs] });
  const title = await screen.findByRole("textbox", { name: "Hazard title" });

  comeBack();
  expect(await screen.findByText(NEWER_BESIDE_RECORD_SAVE)).toBeVisible();

  await actor.clear(title);
  await actor.type(title, "My fictional title");
  await actor.click(screen.getByRole("button", { name: "Save hazard" }));

  await screen.findByText("A newer version was saved while you were editing");
  expect(screen.queryByText(NEWER_BESIDE_RECORD_SAVE)).toBeNull();
});

it("makes no check while recording a new hazard, which nobody else can have saved", async () => {
  const { fetcher } = start();
  await screen.findByRole("textbox", { name: "Hazard title" });

  comeBack();

  expect(fetcher.mock.calls.some(([url]) => String(url).includes("?since="))).toBe(false);
  expect(screen.queryByText(NEWER_BESIDE_RECORD_SAVE)).toBeNull();
});

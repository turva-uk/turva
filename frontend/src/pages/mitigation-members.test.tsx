import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { App } from "../App";
import type {
  EvidenceSubmission,
  Hazard,
  MemberChoice,
  Mitigation,
  MitigationDelegation,
  SafetyFile,
  User,
} from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import {
  SAMPLE_DELEGATION,
  SAMPLE_MEMBER_CHOICES,
  SAMPLE_RETURNED_SUBMISSION,
  SAMPLE_WAITING_SUBMISSION,
} from "../test/safetyFile";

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
const PRIYA = "Priya Shah, priya.shah@riverbank.example.nhs.uk";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** The mitigation's page, with the server's answers as the test sets them. */
function start({
  canGive = true,
  delegations = [],
  choices = SAMPLE_MEMBER_CHOICES,
  submissions = [],
  write,
}: {
  canGive?: boolean;
  delegations?: MitigationDelegation[];
  choices?: MemberChoice[];
  submissions?: EvidenceSubmission[];
  write?: (url: string, body: Record<string, unknown>) => Response;
} = {}) {
  let recorded = delegations;
  let sent = submissions;
  let current = mitigation;
  const writes: { url: string; body: Record<string, unknown> }[] = [];
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      writes.push({ url, body });
      if (write) return write(url, body);
      if (url.endsWith("/verify/") || url.endsWith("/return/")) {
        const verified = url.endsWith("/verify/");
        sent = sent.map((value) =>
          url.includes(value.id)
            ? {
                ...value,
                standing: verified ? "verified" : "returned",
                decided_by: person.full_name,
                decided_at: "2026-12-22T11:00:00+00:00",
                reason: verified ? "" : String(body.reason),
                can_decide: false,
              }
            : value,
        );
        if (verified)
          current = { ...current, status: "verified", evidence: "Verified evidence." };
        return json({ submissions: sent, head_sha: "b".repeat(40) });
      }
      recorded = url.endsWith("/take-back/")
        ? recorded.map((value) => ({ ...value, access: "removed" as const }))
        : [SAMPLE_DELEGATION];
      return json({ delegations: recorded, head_sha: "b".repeat(40) });
    }
    if (url.endsWith("/auth/session/")) return json({ user: person, authenticated: true });
    if (url.endsWith("/mitigations/MIT-001/"))
      return json({
        safety_file: file,
        can_edit: canGive,
        can_give: canGive,
        delegations: recorded,
        member_choices: canGive ? choices : [],
        submissions: sent,
        mitigation: current,
        owner_name: null,
        hazards: [hazard],
        history: [],
        problems: [],
        head_sha: head,
      });
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", fetcher);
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
    { initialEntries: ["/safety-files/demo/mitigations/MIT-001"] },
  );

  render(
    <MantineProvider env="test">
      <RouterProvider router={router} />
    </MantineProvider>,
  );

  return { actor: userEvent.setup(), writes };
}

afterEach(() => vi.unstubAllGlobals());

it("delegates the mitigation to a member with the version the CSO opened", async () => {
  const { actor, writes } = start();

  await actor.click(await screen.findByRole("button", { name: "Delegate to a member" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Delegate MIT-001" }));
  await actor.click(dialog.getByRole("combobox", { name: "Member" }));
  await actor.click(await screen.findByRole("option", { name: PRIYA }));
  await actor.type(
    dialog.getByRole("textbox", { name: "Delegation ask" }),
    "Runs the daily report.",
  );
  await actor.click(dialog.getByRole("button", { name: "Delegate" }));

  // The modal closes, and the page says so under its title.
  const delegated = (await screen.findByText("Delegated")).closest<HTMLElement>(
    '[role="status"]',
  );
  if (!delegated) throw new Error("The delegation message is not a status message");
  expect(delegated).toHaveTextContent(
    "Priya Shah can now read MIT-001, and nothing else in this safety file.",
  );
  expectDirectlyBelowTitle(delegated);
  expect(screen.queryByRole("dialog", { name: "Delegate MIT-001" })).not.toBeInTheDocument();
  await screen.findByRole("button", { name: "Actions for Sam Rivers" });
  expect(writes).toEqual([
    {
      url: expect.stringContaining("/safety-files/demo/mitigations/MIT-001/members/"),
      body: {
        membership_id: SAMPLE_MEMBER_CHOICES[0]?.membership_id,
        reason: "Runs the daily report.",
        expected_head: head,
      },
    },
  ]);
});

it("removes a member's access once confirmed, and keeps them in the table as removed", async () => {
  const { actor, writes } = start({ delegations: [SAMPLE_DELEGATION] });

  await actor.click(await screen.findByRole("button", { name: "Actions for Sam Rivers" }));
  await actor.click(await screen.findByRole("menuitem", { name: "Remove access" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Remove access to MIT-001?" }),
  );
  expect(writes).toEqual([]);
  await actor.click(dialog.getByRole("button", { name: "Remove access" }));

  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Actions for Sam Rivers" })).toBeNull(),
  );
  const table = screen.getByRole("table", { name: "People working on MIT-001" });
  expect(within(table).getAllByRole("row")[1]).toHaveTextContent(/Sam Rivers.*Removed/);
  // Said under the page's title, as delegating is.
  const removed = (await screen.findByText("Access removed")).closest<HTMLElement>(
    '[role="status"]',
  );
  if (!removed) throw new Error("The removal message is not a status message");
  expect(removed).toHaveTextContent(
    "Sam Rivers can no longer read MIT-001. Their delegation stays in this table, marked as removed.",
  );
  expectDirectlyBelowTitle(removed);
  expect(writes[0]?.url).toContain(`/members/${SAMPLE_DELEGATION.membership_id}/take-back/`);
  expect(writes[0]?.body).toEqual({
    reason: "Access removed for Sam Rivers on the mitigation's page.",
    expected_head: head,
  });
});

it("keeps the choice and says so when somebody saved first", async () => {
  const { actor } = start({
    write: () => json({ detail: "The safety file changed." }, 409),
  });

  await actor.click(await screen.findByRole("button", { name: "Delegate to a member" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Delegate MIT-001" }));
  await actor.click(dialog.getByRole("combobox", { name: "Member" }));
  await actor.click(await screen.findByRole("option", { name: PRIYA }));
  await actor.type(
    dialog.getByRole("textbox", { name: "Delegation ask" }),
    "Runs the daily report.",
  );
  await actor.click(dialog.getByRole("button", { name: "Delegate" }));

  expect(await dialog.findByText(/Somebody changed this safety file/)).toBeInTheDocument();
  expect(dialog.getByRole("combobox", { name: "Member" })).toHaveValue(PRIYA);
  expect(dialog.getByRole("textbox", { name: "Delegation ask" })).toHaveValue(
    "Runs the daily report.",
  );
});

it("shows the delegations but offers no changes to a reader who cannot give it", async () => {
  start({ canGive: false, delegations: [SAMPLE_DELEGATION] });

  expect(await screen.findByRole("heading", { name: "Delegation" })).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Delegate to a member" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
});

const WAITING: EvidenceSubmission = { ...SAMPLE_WAITING_SUBMISSION, can_decide: true };

it("verifies a member's evidence once confirmed, and the mitigation reads verified", async () => {
  const { actor, writes } = start({
    delegations: [SAMPLE_DELEGATION],
    submissions: [WAITING, SAMPLE_RETURNED_SUBMISSION],
  });

  const table = await screen.findByRole("table", { name: "Evidence submissions for MIT-001" });
  expect(within(table).getByText("Waiting")).toBeInTheDocument();
  await actor.click(
    within(table).getByRole("button", { name: "Actions for Sam Rivers's evidence" }),
  );
  await actor.click(await screen.findByRole("menuitem", { name: "Verify" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Verify the evidence for MIT-001?" }),
  );
  expect(dialog.getByText(/Turva has not checked that the control works/)).toBeInTheDocument();
  await actor.click(dialog.getByRole("button", { name: "Verify" }));

  const verified = (
    await screen.findByText(/MIT-001 now reads verified, with Sam Rivers's evidence/)
  ).closest<HTMLElement>('[role="status"]');
  if (!verified) throw new Error("The verification message is not a status message");
  expect(verified).toHaveTextContent("Verified");
  expectDirectlyBelowTitle(verified);
  expect(
    screen.queryByRole("dialog", { name: "Verify the evidence for MIT-001?" }),
  ).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByText("Verified evidence.")).toBeInTheDocument());
  expect(writes).toEqual([
    {
      url: expect.stringContaining(
        `/safety-files/demo/mitigations/MIT-001/evidence/${WAITING.id}/verify/`,
      ),
      body: { expected_head: head },
    },
  ]);
});

it("keeps the verify pop-up open and says so when somebody saved first", async () => {
  const { actor } = start({
    submissions: [WAITING],
    write: () => json({ detail: "Changed." }, 409),
  });

  await actor.click(
    await screen.findByRole("button", { name: "Actions for Sam Rivers's evidence" }),
  );
  await actor.click(await screen.findByRole("menuitem", { name: "Verify" }));
  const dialog = await screen.findByRole("dialog", {
    name: "Verify the evidence for MIT-001?",
  });
  await actor.click(within(dialog).getByRole("button", { name: "Verify" }));

  expect(await within(dialog).findByRole("alert")).toHaveTextContent(
    "Somebody changed this safety file after you opened it.",
  );
  expect(dialog).toBeInTheDocument();
});

it("returns a member's evidence with a reason, which is required", async () => {
  const { actor, writes } = start({ submissions: [WAITING] });

  await actor.click(
    await screen.findByRole("button", { name: "Actions for Sam Rivers's evidence" }),
  );
  await actor.click(await screen.findByRole("menuitem", { name: "Return" }));
  const dialog = within(
    await screen.findByRole("dialog", { name: "Return the evidence for MIT-001" }),
  );
  const reason = dialog.getByRole("textbox", { name: /^Reason/ });
  expect(reason).toBeRequired();
  await actor.type(reason, "Say which test showed the flag.");
  await actor.click(dialog.getByRole("button", { name: "Return" }));

  const returned = (
    await screen.findByText(/Sam Rivers can see your reason on their page/)
  ).closest<HTMLElement>('[role="status"]');
  expect(returned).toHaveTextContent("Returned");
  expect(writes).toEqual([
    {
      url: expect.stringContaining(`/evidence/${WAITING.id}/return/`),
      body: { reason: "Say which test showed the flag.", expected_head: head },
    },
  ]);
});

it("shows the submissions but offers no decision to a reader who cannot decide", async () => {
  start({ canGive: false, submissions: [SAMPLE_WAITING_SUBMISSION] });

  const table = await screen.findByRole("table", { name: "Evidence submissions for MIT-001" });
  expect(within(table).getByText("Waiting")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /evidence$/ })).not.toBeInTheDocument();
});

it("shows no evidence section when nothing has been sent", async () => {
  start();

  await screen.findByRole("heading", { name: "Delegation" });
  expect(
    screen.queryByRole("heading", { name: "Evidence submissions" }),
  ).not.toBeInTheDocument();
});

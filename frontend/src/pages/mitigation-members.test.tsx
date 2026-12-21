import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { App } from "../App";
import type {
  Hazard,
  MemberChoice,
  Mitigation,
  MitigationMember,
  SafetyFile,
  User,
} from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { SAMPLE_MEMBER_CHOICES, SAMPLE_MITIGATION_MEMBERS } from "../test/safetyFile";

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
  members = [],
  choices = SAMPLE_MEMBER_CHOICES,
  write,
}: {
  canGive?: boolean;
  members?: MitigationMember[];
  choices?: MemberChoice[];
  write?: (url: string, body: Record<string, unknown>) => Response;
} = {}) {
  let recorded = members;
  const writes: { url: string; body: Record<string, unknown> }[] = [];
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === "POST") {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      writes.push({ url, body });
      if (write) return write(url, body);
      recorded = url.endsWith("/take-back/") ? [] : SAMPLE_MITIGATION_MEMBERS;
      return json({ members: recorded, head_sha: "b".repeat(40) });
    }
    if (url.endsWith("/auth/session/")) return json({ user: person, authenticated: true });
    if (url.endsWith("/mitigations/MIT-001/"))
      return json({
        safety_file: file,
        can_edit: canGive,
        can_give: canGive,
        members: recorded,
        member_choices: canGive ? choices : [],
        mitigation,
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

  expect(await dialog.findByText("Delegated")).toBeInTheDocument();
  expect(
    dialog.getByText("Priya Shah can now read MIT-001, and nothing else in this safety file."),
  ).toBeInTheDocument();
  await actor.click(dialog.getByRole("button", { name: "Close" }));
  await screen.findByRole("button", { name: "Take back from Sam Rivers" });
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

it("takes the mitigation back from a member", async () => {
  const { actor, writes } = start({ members: SAMPLE_MITIGATION_MEMBERS });

  await actor.click(await screen.findByRole("button", { name: "Take back from Sam Rivers" }));

  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Take back from Sam Rivers" })).toBeNull(),
  );
  expect(writes[0]?.url).toContain(
    `/members/${SAMPLE_MITIGATION_MEMBERS[0]?.membership_id}/take-back/`,
  );
  expect(writes[0]?.body).toEqual({
    reason: "Taken back from Sam Rivers on the mitigation's page.",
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

it("shows the members but offers no changes to a reader who cannot give it", async () => {
  start({ canGive: false, members: SAMPLE_MITIGATION_MEMBERS });

  expect(await screen.findByRole("heading", { name: "Delegation" })).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Delegate to a member" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Take back/ })).not.toBeInTheDocument();
});

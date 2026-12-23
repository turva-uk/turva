import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { App } from "../App";
import type {
  EvidenceSubmission,
  Hazard,
  Mitigation,
  MitigationDelegation,
  SafetyFile,
  User,
} from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { SAMPLE_MEMBER_CHOICES } from "../test/safetyFile";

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
const choice = SAMPLE_MEMBER_CHOICES[0]!;
const member: User = {
  ...person,
  id: "member-user",
  email: choice.email,
  first_name: "Priya",
  last_name: "Shah",
  full_name: choice.name,
  is_cso: false,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * A fictional server that keeps one grant, as the team record would, and
 * answers as the signed-in person: the CSO, or the member.
 */
function server() {
  let given = false;
  let removed = false;
  // What the CSO typed as the delegation ask, as the delegation record keeps it.
  let ask = "";
  const seenPosts: string[] = [];
  let signedIn: User = person;
  const submissions: EvidenceSubmission[] = [];
  // Which decisions the member has opened: "Evidence verified" is to do until then.
  const memberOpened = new Set<string>();
  // What the next evidence send answers, when it is refused.
  let refuse: 404 | 409 | null = null;
  const working = (): MitigationDelegation[] =>
    given || removed
      ? [
          {
            ...choice,
            id: "4d6f8a0c-2e4b-4a6c-8e0a-2c4e6a8c0e19",
            ask,
            access: given ? "active" : "removed",
          },
        ]
      : [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === "POST" && url.endsWith("/as-member/seen/")) {
        if (signedIn !== member || !given) return json({ detail: "Not found." }, 404);
        seenPosts.push(url);
        for (const value of submissions) if (value.decided_at) memberOpened.add(value.id);
        return new Response(null, { status: 204 });
      }
      if (init.method === "POST" && url.endsWith("/mitigations/MIT-001/evidence/")) {
        if (refuse === 409) return json({ detail: "Changed." }, 409);
        if (refuse === 404 || signedIn !== member || !given)
          return json({ detail: "Not found." }, 404);
        const body = JSON.parse(String(init.body)) as {
          statement: string;
          references: string[];
          expected_head: string;
        };
        if (body.expected_head !== head) return json({ detail: "Changed." }, 409);
        for (const earlier of submissions)
          if (earlier.standing === "waiting") earlier.standing = "replaced";
        submissions.unshift({
          id: `1b3d5f7a-9c2e-4a6b-8d0f-${String(submissions.length).padStart(12, "0")}`,
          name: member.full_name,
          email: member.email,
          statement: body.statement,
          references: body.references,
          submitted_at: "2026-12-22T10:00:00+00:00",
          standing: "waiting",
          decided_by: null,
          decided_at: null,
          reason: "",
          sender_has_access: true,
          can_decide: false,
        });
        return json({ id: submissions[0]!.id, submissions, head_sha: head }, 201);
      }
      if (init.method === "POST" && url.endsWith("/return/")) {
        if (signedIn !== person) return json({ detail: "Not a CSO." }, 403);
        const returned = submissions.find((value) => url.includes(`/evidence/${value.id}/`));
        if (!returned || returned.standing !== "waiting")
          return json({ detail: "Not waiting." }, 400);
        returned.standing = "returned";
        returned.reason = (JSON.parse(String(init.body)) as { reason: string }).reason;
        returned.decided_by = person.full_name;
        returned.decided_at = "2026-12-22T11:00:00+00:00";
        return json({ submissions, head_sha: head });
      }
      if (init.method === "POST") {
        given = !url.endsWith("/take-back/");
        if (given) ask = (JSON.parse(String(init.body)) as { reason: string }).reason;
        removed = !given;
        return json({ delegations: working(), head_sha: head });
      }
      if (url.endsWith("/auth/session/")) return json({ user: signedIn, authenticated: true });
      if (url.endsWith("/inbox/items/")) {
        const latest = submissions[0];
        const about = {
          slug: "demo",
          file_name: file.name,
          mitigation_id: mitigation.id,
          title: mitigation.title,
        };
        const items = [];
        // The CSO keeps a row for every submission, to verify while it waits.
        if (signedIn === person)
          for (const value of submissions)
            items.push({
              ...about,
              ask:
                value.standing === "waiting"
                  ? "verify_evidence"
                  : value.standing === "returned"
                    ? "evidence_returned"
                    : value.standing === "replaced"
                      ? "evidence_replaced"
                      : "evidence_verified",
              opens: "mitigation",
              sent_from: value.name,
              at: value.decided_at ?? value.submitted_at,
              to_do: value.standing === "waiting",
            });
        if (signedIn === member && given) {
          const mine = { ...about, opens: "member" };
          if (!latest)
            items.push({
              ...mine,
              ask: "give_evidence",
              sent_from: person.full_name,
              at: "2026-12-22T09:00:00+00:00",
              to_do: true,
            });
          else if (latest.standing === "waiting")
            items.push({
              ...mine,
              ask: "waiting_for_cso",
              sent_from: person.full_name,
              at: latest.submitted_at,
              to_do: false,
            });
          else if (latest.standing === "returned")
            items.push({
              ...mine,
              ask: "give_evidence_again",
              sent_from: latest.decided_by,
              at: latest.decided_at,
              to_do: true,
            });
          else
            items.push({
              ...mine,
              ask: "evidence_verified",
              sent_from: latest.decided_by,
              at: latest.decided_at,
              to_do: !memberOpened.has(latest.id),
            });
        }
        return json({ items });
      }
      if (url.endsWith("/inbox/")) {
        const latest = submissions[0];
        const sources = [
          {
            source: "evidence_to_give",
            kind: "task",
            count: signedIn === member && given && !latest ? 1 : 0,
          },
          {
            source: "evidence_to_decide",
            kind: "task",
            count: signedIn === person && latest?.standing === "waiting" ? 1 : 0,
          },
          {
            source: "evidence_returned",
            kind: "task",
            count: signedIn === member && given && latest?.standing === "returned" ? 1 : 0,
          },
        ].filter((value) => value.count > 0);
        return json({
          total: sources.reduce((total, value) => total + value.count, 0),
          sources,
        });
      }
      if (url.endsWith("/mitigations/MIT-001/as-member/"))
        return signedIn === member && given
          ? json({
              safety_file: { name: file.name, slug: "demo" },
              mitigation,
              ask,
              submissions,
              head_sha: head,
            })
          : json({ detail: "Not found." }, 404);
      if (url.endsWith("/mitigations/MIT-001/"))
        return signedIn === person
          ? json({
              safety_file: file,
              can_edit: true,
              can_give: true,
              delegations: working(),
              member_choices: given ? [] : [choice],
              // The CSO decides what is still waiting.
              submissions: submissions.map((value) => ({
                ...value,
                can_decide: value.standing === "waiting",
              })),
              mitigation,
              owner_name: null,
              hazards: [hazard],
              history: [],
              problems: [],
              head_sha: head,
            })
          : json({ detail: "Not found." }, 404);
      throw new Error(`Unexpected request: ${url}`);
    }),
  );

  return {
    seenPosts,
    /** Refuse the next evidence sends with this status, or stop refusing. */
    refuseEvidence(status: 404 | 409 | null) {
      refuse = status;
    },
    as(user: User, path: string) {
      cleanup();
      signedIn = user;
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
        { initialEntries: [path] },
      );
      render(
        <MantineProvider env="test">
          <RouterProvider router={router} />
        </MantineProvider>,
      );

      return userEvent.setup();
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

it("gives a mitigation, the member is told and reads it from the inbox, and taking it back refuses them", async () => {
  const app = server();

  let actor = app.as(person, "/safety-files/demo/mitigations/MIT-001");
  await actor.click(await screen.findByRole("button", { name: "Delegate to a member" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Delegate MIT-001" }));
  await actor.click(dialog.getByRole("combobox", { name: "Member" }));
  await actor.click(
    await screen.findByRole("option", { name: `${choice.name}, ${choice.email}` }),
  );
  await actor.type(
    dialog.getByRole("textbox", { name: "Delegation ask" }),
    "Runs the daily report.",
  );
  await actor.click(dialog.getByRole("button", { name: "Delegate" }));
  // The person delegated it is no longer a choice once the page reads the
  // mitigation again; the modal closes rather than show them as unavailable,
  // and the page says it was delegated.
  expect(await screen.findByText("Delegated")).toBeInTheDocument();
  expect(screen.queryByText("This member is no longer offered.")).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog", { name: /Delegate/ })).not.toBeInTheDocument();
  await screen.findByRole("button", { name: `Actions for ${choice.name}` });
  expect(screen.getByText("Active")).toBeInTheDocument();

  actor = app.as(member, "/inbox");
  // The envelope counts the delegation, and the inbox draws it to do.
  expect(await screen.findByRole("button", { name: "Inbox (1 waiting)" })).toBeInTheDocument();
  // One list: what is asked, about what, in which file and from whom.
  expect(
    (await screen.findAllByRole("columnheader")).map((header) => header.textContent?.trim()),
  ).toEqual(["Ask", "Regarding", "Safety file", "From"]);
  expect(screen.getByText(`${mitigation.id}: ${mitigation.title}`)).toBeInTheDocument();
  expect(screen.getByText(person.full_name)).toBeInTheDocument();
  expect(screen.queryByText(/nothing else in its safety file/)).not.toBeInTheDocument();
  // The Ask, led by its mark, is the row's button, the keyboard's way in.
  const row = screen.getByRole("button", { name: "To do: Give evidence" });
  row.focus();
  await actor.keyboard("{Enter}");
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: `${mitigation.id}: ${mitigation.title}`,
    }),
  ).toBeInTheDocument();
  // The page names the file it is from, and no longer explains what the member may read.
  expect(screen.getByText(`From the safety file ${file.name}.`)).toBeInTheDocument();
  expect(screen.queryByText(/nothing else in the safety file/)).not.toBeInTheDocument();
  // The mitigation's own evidence is named as what is on record, not as the member's.
  expect(screen.getByRole("heading", { name: "Evidence on record" })).toBeInTheDocument();
  expect(
    screen.getByText(
      `What the safety file holds for ${mitigation.id} now. Evidence you send replaces it once a CSO verifies it.`,
    ),
  ).toBeInTheDocument();
  // The member reads what the CSO asked them to do.
  expect(
    screen.getByRole("heading", { name: "What you have been asked to do" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Runs the daily report.")).toBeInTheDocument();
  // Neither reminder sentence is on the member's page.
  expect(screen.queryByText(/never change a risk assessment/)).not.toBeInTheDocument();
  expect(screen.queryByText(/not approval to deploy/)).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: `${mitigation.id}, ${file.name}` })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.queryByRole("button", { name: /Edit mitigation/ })).not.toBeInTheDocument();
  // Opening it is not doing it: the row stays to do until they send evidence.
  await waitFor(() =>
    expect(app.seenPosts).toEqual([
      expect.stringMatching(/\/safety-files\/demo\/mitigations\/MIT-001\/as-member\/seen\/$/),
    ]),
  );
  await actor.click(await screen.findByRole("button", { name: "Inbox (1 waiting)" }));
  expect(
    await screen.findByRole("button", { name: "To do: Give evidence" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Give evidence")).toHaveStyle({ fontWeight: "800" });

  actor = app.as(person, "/safety-files/demo/mitigations/MIT-001");
  await actor.click(await screen.findByRole("button", { name: `Actions for ${choice.name}` }));
  await actor.click(await screen.findByRole("menuitem", { name: "Remove access" }));
  const confirm = within(
    await screen.findByRole("dialog", { name: `Remove access to ${mitigation.id}?` }),
  );
  await actor.click(confirm.getByRole("button", { name: "Remove access" }));
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: `Actions for ${choice.name}` })).toBeNull(),
  );
  expect(screen.getByText("Removed")).toBeInTheDocument();

  app.as(member, "/safety-files/demo/mitigations/MIT-001/member");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "That mitigation was not given to you, or it has been taken back.",
  );
  app.as(member, "/inbox");
  expect(await screen.findByText("Nothing is waiting for you.")).toBeInTheDocument();
});

it("a member sends evidence, sees it waiting, and a refused send keeps every word", async () => {
  const app = server();

  let actor = app.as(person, "/safety-files/demo/mitigations/MIT-001");
  await actor.click(await screen.findByRole("button", { name: "Delegate to a member" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Delegate MIT-001" }));
  await actor.click(dialog.getByRole("combobox", { name: "Member" }));
  await actor.click(
    await screen.findByRole("option", { name: `${choice.name}, ${choice.email}` }),
  );
  await actor.type(dialog.getByRole("textbox", { name: "Delegation ask" }), "Evidence it.");
  await actor.click(dialog.getByRole("button", { name: "Delegate" }));
  expect(await screen.findByText("Delegated")).toBeInTheDocument();

  actor = app.as(member, "/safety-files/demo/mitigations/MIT-001/member");
  await actor.type(
    await screen.findByRole("textbox", { name: /^Evidence/ }),
    "Daily report switched on.{Enter}Tested on 1 December.",
  );
  await actor.type(screen.getByLabelText("Reference 1"), "https://example.org/report");
  await actor.click(screen.getByRole("button", { name: "Send evidence" }));

  expect(await screen.findByText("Evidence sent")).toBeInTheDocument();
  const table = await screen.findByRole("table", { name: "Evidence submissions for MIT-001" });
  expect(within(table).getByText("Waiting")).toBeInTheDocument();
  expect(await screen.findByRole("textbox", { name: /^Evidence/ })).toHaveValue("");
  // A reference is plain text, never a link.
  expect(screen.queryByRole("link", { name: /example\.org/ })).not.toBeInTheDocument();

  app.refuseEvidence(409);
  await actor.type(
    screen.getByRole("textbox", { name: /^Evidence/ }),
    "A corrected statement.",
  );
  await actor.type(screen.getByLabelText("Reference 1"), "CHG-1042");
  await actor.click(screen.getByRole("button", { name: "Send evidence" }));
  const changed = await screen.findByRole("alert");
  expect(changed).toHaveTextContent("Evidence not sent");
  expect(changed).toHaveTextContent("MIT-001 changed after you opened it");
  expect(within(changed).getByRole("link", { name: /Open latest version/ })).toHaveAttribute(
    "href",
    "/safety-files/demo/mitigations/MIT-001/member",
  );
  expect(screen.getByRole("textbox", { name: /^Evidence/ })).toHaveValue(
    "A corrected statement.",
  );
  expect(screen.getByLabelText("Reference 1")).toHaveValue("CHG-1042");

  app.refuseEvidence(404);
  await actor.click(screen.getByRole("button", { name: "Send evidence" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("You no longer have access to MIT-001"),
  );
  expect(screen.getByRole("textbox", { name: /^Evidence/ })).toHaveValue(
    "A corrected statement.",
  );
  expect(screen.getByLabelText("Reference 1")).toHaveValue("CHG-1042");
});

it("the CSO finds a member's evidence in their inbox, returns it, and the member finds it returned", async () => {
  const app = server();

  let actor = app.as(person, "/safety-files/demo/mitigations/MIT-001");
  await actor.click(await screen.findByRole("button", { name: "Delegate to a member" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Delegate MIT-001" }));
  await actor.click(dialog.getByRole("combobox", { name: "Member" }));
  await actor.click(
    await screen.findByRole("option", { name: `${choice.name}, ${choice.email}` }),
  );
  await actor.type(dialog.getByRole("textbox", { name: "Delegation ask" }), "Evidence it.");
  await actor.click(dialog.getByRole("button", { name: "Delegate" }));
  expect(await screen.findByText("Delegated")).toBeInTheDocument();

  actor = app.as(member, "/safety-files/demo/mitigations/MIT-001/member");
  await actor.type(
    await screen.findByRole("textbox", { name: /^Evidence/ }),
    "Daily report switched on.",
  );
  await actor.click(screen.getByRole("button", { name: "Send evidence" }));
  expect(await screen.findByText("Evidence sent")).toBeInTheDocument();

  actor = app.as(person, "/inbox");
  const waiting = await screen.findByRole("table", { name: "Inbox" });
  expect(within(waiting).getByText(choice.name)).toBeInTheDocument();
  await actor.click(within(waiting).getByRole("button", { name: "To do: Verify evidence" }));
  const submissions = await screen.findByRole("table", {
    name: "Evidence submissions for MIT-001",
  });
  await actor.click(within(submissions).getByRole("button", { name: /actions/i }));
  await actor.click(await screen.findByRole("menuitem", { name: "Return" }));
  const returning = within(await screen.findByRole("dialog"));
  await actor.type(returning.getByRole("textbox", { name: /Reason/ }), "Name the test dates.");
  await actor.click(returning.getByRole("button", { name: "Return" }));
  expect(await screen.findByText(/can see your reason on their page/)).toBeInTheDocument();

  actor = app.as(member, "/inbox");
  const returned = await screen.findByRole("table", { name: "Inbox" });
  // The reason is on the member's page, not in the inbox.
  expect(within(returned).getByText(person.full_name)).toBeInTheDocument();
  expect(within(returned).queryByText("Name the test dates.")).not.toBeInTheDocument();
  await actor.click(
    within(returned).getByRole("button", { name: "To do: Give evidence again" }),
  );
  expect(await screen.findByRole("textbox", { name: /^Evidence/ })).toBeInTheDocument();
  expect(screen.getByText("Name the test dates.")).toBeInTheDocument();

  // Sending again turns the member's row to waiting, and puts it back on the CSO's.
  await actor.type(screen.getByRole("textbox", { name: /^Evidence/ }), "Tested on 1 December.");
  await actor.click(screen.getByRole("button", { name: "Send evidence" }));
  expect(await screen.findByText("Evidence sent")).toBeInTheDocument();
  app.as(member, "/inbox");
  expect(await screen.findByRole("button", { name: "Waiting for a CSO" })).toBeInTheDocument();
  actor = app.as(person, "/inbox");
  // The returned submission stays in the CSO's list, done, beside the one
  // sent again, which is to do until a CSO decides it, opened or not.
  await actor.click(await screen.findByRole("button", { name: "To do: Verify evidence" }));
  expect(
    await screen.findByRole("table", { name: "Evidence submissions for MIT-001" }),
  ).toBeInTheDocument();
  app.as(person, "/inbox");
  expect(
    await screen.findByRole("button", { name: "To do: Verify evidence" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Verify evidence")).toHaveStyle({ fontWeight: "800" });
  expect(screen.getByRole("button", { name: "Evidence returned" })).toBeInTheDocument();
  expect(screen.getByText("Evidence returned")).toHaveStyle({ fontWeight: "500" });
});

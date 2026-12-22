import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { App } from "../App";
import type { Hazard, Mitigation, MitigationDelegation, SafetyFile, User } from "../api/types";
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
  let seen = false;
  // What the CSO typed as the delegation ask, as the delegation record keeps it.
  let ask = "";
  const seenPosts: string[] = [];
  let signedIn: User = person;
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
        seen = true;
        seenPosts.push(url);
        return new Response(null, { status: 204 });
      }
      if (init.method === "POST") {
        // A new delegation is new again.
        seen = false;
        given = !url.endsWith("/take-back/");
        if (given) ask = (JSON.parse(String(init.body)) as { reason: string }).reason;
        removed = !given;
        return json({ delegations: working(), head_sha: head });
      }
      if (url.endsWith("/auth/session/")) return json({ user: signedIn, authenticated: true });
      if (url.endsWith("/inbox/")) {
        const count = signedIn === member && given && !seen ? 1 : 0;
        return json({
          total: count,
          sources: count ? [{ source: "delegation_notice", kind: "notice", count }] : [],
        });
      }
      if (url.endsWith("/mitigations/given-to-me/"))
        return json({
          mitigations:
            signedIn === member && given
              ? [
                  {
                    slug: "demo",
                    file_name: file.name,
                    mitigation_id: mitigation.id,
                    title: mitigation.title,
                    status: mitigation.status,
                    new: !seen,
                  },
                ]
              : [],
        });
      if (url.endsWith("/mitigations/MIT-001/as-member/"))
        return signedIn === member && given
          ? json({
              safety_file: { name: file.name, slug: "demo" },
              mitigation,
              ask,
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
  // The envelope counts the delegation, and the inbox marks it new.
  expect(await screen.findByRole("button", { name: "Inbox (1 waiting)" })).toBeInTheDocument();
  expect(await screen.findByText("New")).toBeInTheDocument();
  // The mitigation and its file, and nothing more: its status is on its own page.
  expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
    "Mitigation",
    "Safety file",
  ]);
  expect(screen.queryByText(/nothing else in its safety file/)).not.toBeInTheDocument();
  // The name and its badge are still the row's button, the keyboard's way in.
  const row = screen.getByRole("button", { name: `${mitigation.id}: ${mitigation.title} New` });
  row.focus();
  await actor.keyboard("{Enter}");
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: `${mitigation.id}: ${mitigation.title}`,
    }),
  ).toBeInTheDocument();
  expect(screen.getByText(/nothing else in the safety file/)).toBeInTheDocument();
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
  // Opening it marked it seen, so the envelope asks again and shows no number.
  await waitFor(() =>
    expect(app.seenPosts).toEqual([
      expect.stringMatching(/\/safety-files\/demo\/mitigations\/MIT-001\/as-member\/seen\/$/),
    ]),
  );
  expect(await screen.findByRole("button", { name: "Inbox" })).toBeInTheDocument();
  await actor.click(screen.getByRole("button", { name: "Inbox" }));
  expect(await screen.findByText(`${mitigation.id}: ${mitigation.title}`)).toBeInTheDocument();
  expect(screen.queryByText("New")).not.toBeInTheDocument();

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

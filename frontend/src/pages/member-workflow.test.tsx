import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { App } from "../App";
import type { Hazard, Mitigation, MitigationMember, SafetyFile, User } from "../api/types";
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
  let signedIn: User = person;
  const working = (): MitigationMember[] => (given ? [{ ...choice, current: true }] : []);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === "POST") {
        given = !url.endsWith("/take-back/");
        return json({ members: working(), head_sha: head });
      }
      if (url.endsWith("/auth/session/")) return json({ user: signedIn, authenticated: true });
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
                  },
                ]
              : [],
        });
      if (url.endsWith("/mitigations/MIT-001/as-member/"))
        return signedIn === member && given
          ? json({ safety_file: { name: file.name, slug: "demo" }, mitigation, head_sha: head })
          : json({ detail: "Not found." }, 404);
      if (url.endsWith("/mitigations/MIT-001/"))
        return signedIn === person
          ? json({
              safety_file: file,
              can_edit: true,
              can_give: true,
              members: working(),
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

it("gives a mitigation, the member reads it from the inbox, and taking it back refuses them", async () => {
  const app = server();

  let actor = app.as(person, "/safety-files/demo/mitigations/MIT-001");
  await actor.click(await screen.findByRole("combobox", { name: "Member" }));
  await actor.click(
    await screen.findByRole("option", { name: `${choice.name}, ${choice.email}` }),
  );
  await actor.type(screen.getByRole("textbox", { name: "Reason" }), "Runs the daily report.");
  await actor.click(screen.getByRole("button", { name: "Give mitigation" }));
  await screen.findByRole("button", { name: `Take back from ${choice.name}` });

  actor = app.as(member, "/inbox");
  await actor.click(await screen.findByText(`${mitigation.id}: ${mitigation.title}`));
  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: `${mitigation.id}: ${mitigation.title}`,
    }),
  ).toBeInTheDocument();
  expect(screen.getByText(/nothing else in the safety file/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: `${mitigation.id}, ${file.name}` })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.queryByRole("button", { name: /Edit mitigation/ })).not.toBeInTheDocument();

  actor = app.as(person, "/safety-files/demo/mitigations/MIT-001");
  await actor.click(
    await screen.findByRole("button", { name: `Take back from ${choice.name}` }),
  );
  await screen.findByText("Nobody has been given this mitigation.");

  app.as(member, "/safety-files/demo/mitigations/MIT-001/member");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "That mitigation was not given to you, or it has been taken back.",
  );
  app.as(member, "/inbox");
  expect(await screen.findByText("Nothing is waiting for you.")).toBeInTheDocument();
});

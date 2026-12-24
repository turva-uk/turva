import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { App } from "../App";
import type {
  InvitationPreview,
  FileTeam,
  FileTeamDetail,
  NotActivatedOrganisation,
  OrganisationDetail,
  OrganisationSummary,
  OrganisationMember,
  User,
} from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { SAMPLE_FILE, SAMPLE_FILE_DETAIL } from "../test/safetyFile";
import { expectDirectlyBelowTitle, expectNoMessageCard } from "../test/test-utils";

const person: User = {
  id: "person",
  email: "anita@riverbank.example.nhs.uk",
  first_name: "Anita",
  last_name: "Patel",
  full_name: "Anita Patel",
  organisation: "Fictional Riverbank Federation",
  job_role: "CSO",
  professional_regulator: "GMC",
  registration_number: "7654321",
  professional_registration: "GMC 7654321",
  registration_verified: false,
  is_cso: true,
  cso_declared_at: "2026-11-13T10:00:00Z",
  is_verified: true,
  is_staff: false,
  can_create_safety_file: true,
  can_add_organisations: false,
};
const self: OrganisationMember = {
  id: "self-member",
  user_id: person.id,
  name: person.full_name,
  email: person.email,
  active: true,
  is_administrator: true,
  is_cso: true,
  eligible_cso: true,
  profile_declared: true,
  revision: 4,
  appointment_id: "self-appointment",
};
const colleague: OrganisationMember = {
  ...self,
  id: "colleague-member",
  user_id: "colleague",
  name: "Fictional Joseph Okafor",
  email: "joseph@riverbank.example.nhs.uk",
  is_administrator: false,
  revision: 2,
  appointment_id: "colleague-appointment",
};
const organisation: OrganisationDetail = {
  id: "riverbank",
  name: "Fictional Riverbank Federation",
  standards: ["DCB0160", "DCB0129"],
  activated: true,
  membership: self,
  members: [self, colleague],
  invitations: [],
  files: [],
  events: [],
};
const head = "a".repeat(40);
const team: FileTeam = {
  organisation_id: organisation.id,
  organisation_name: organisation.name,
  accountable: {
    user_id: self.user_id,
    membership_id: self.id,
    appointment_id: self.appointment_id!,
    name: self.name,
    email: self.email,
  },
  collaborators: [
    {
      user_id: colleague.user_id,
      membership_id: colleague.id,
      appointment_id: colleague.appointment_id!,
      name: colleague.name,
      email: colleague.email,
    },
  ],
  members: [],
  reason: "Previous fictional team decision.",
};
const choices = [{ id: organisation.id, name: organisation.name, csos: [self, colleague] }];

const invitationPreview: InvitationPreview = {
  organisation_name: "Fictional Riverbank Federation",
  inviter_name: "Grace Okafor",
  email: person.email,
  expires_at: "2026-12-03T10:00:00Z",
  as_administrator: false,
};

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function start(
  route: string,
  {
    detail = organisation,
    teamDetail,
    write,
    orgList = [organisation],
    failRefresh = false,
    preview = () => json(invitationPreview),
    signedOut = false,
    user = person,
  }: {
    detail?: OrganisationDetail | NotActivatedOrganisation;
    teamDetail?: Partial<FileTeamDetail>;
    orgList?: OrganisationSummary[];
    write?: (path: string, payload: Record<string, unknown>) => Response;
    failRefresh?: boolean;
    preview?: () => Response;
    signedOut?: boolean;
    /** Who is signed in, when not the usual fictional CSO. */
    user?: User;
  } = {},
) {
  const writes: { path: string; method: string; payload: Record<string, unknown> }[] = [];
  const previews: Record<string, unknown>[] = [];
  let organisationReads = 0;
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    if (init.method !== "GET") {
      const payload = init.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : {};
      // Reading what an invitation is for changes nothing, so it is not a write.
      if (path.endsWith("/preview/")) {
        previews.push(payload);
        return preview();
      }
      writes.push({ path, method: String(init.method), payload });
      if (write) return write(path, payload);
      if (path.endsWith("/accept/")) return json({ organisation_id: organisation.id });
      if (path.endsWith("/invitations/")) return json({ email_sent: true }, 201);
      return json({ team, head_sha: "b".repeat(40) });
    }
    if (path.endsWith("/auth/session/"))
      return signedOut
        ? json({ user: null, authenticated: false })
        : json({ user, authenticated: true });
    if (path.endsWith("/organisations/")) return json(orgList);
    if (path.endsWith("/organisations/riverbank/")) {
      organisationReads += 1;
      return failRefresh && organisationReads > 1
        ? json({ detail: "View unavailable" }, 503)
        : json(detail);
    }
    if (path.endsWith("/safety-files/demo/team/"))
      return json({
        file_name: "Fictional deployment",
        slug: "demo",
        can_manage: true,
        team,
        head_sha: head,
        choices,
        members: [],
        can_take_back: true,
        ...teamDetail,
      });
    // The file's own page, where a saved team returns to.
    if (path.endsWith("/safety-files/demo/"))
      return json({
        ...SAMPLE_FILE_DETAIL,
        safety_file: { ...SAMPLE_FILE, slug: "demo", name: "Fictional deployment" },
      });
    if (path.endsWith("/safety-files/")) return json([]);
    throw new Error(`Unexpected request ${path}`);
  });
  vi.stubGlobal("fetch", fetcher);
  // A data router, as `main.tsx` uses: the shared `Form` guards leaving a
  // dirty form only inside one, and refuses to render outside it.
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
    { initialEntries: [route] },
  );
  render(
    <MantineProvider env="test">
      <RouterProvider router={router} />
    </MantineProvider>,
  );
  return { actor: userEvent.setup(), writes, previews, fetcher };
}

it("names the organisation under Organisations in the side bar, with no link back", async () => {
  start("/organisations/riverbank");

  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
  const sublink = await within(navigation).findByRole("link", { name: organisation.name });

  expect(sublink).toHaveAttribute("href", `/organisations/${organisation.id}`);
  expect(sublink).toHaveAttribute("aria-current", "page");
  expect(
    screen.queryByRole("link", { name: "Back to your organisations" }),
  ).not.toBeInTheDocument();
});

it("names the file and its team beneath Safety files in the side bar, with no link elsewhere", async () => {
  start("/safety-files/demo/team");

  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
  const team = await within(navigation).findByRole("link", { name: "Clinical safety team" });

  // The trail reads down the side bar: Safety files, the file, its team.
  expect(
    within(navigation)
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]),
  ).toEqual([
    ["Safety files", "/safety-files"],
    ["Fictional deployment", "/safety-files/demo"],
    ["Clinical safety team", "/safety-files/demo/team"],
    ["Settings", "/settings"],
    ["Guides", "/guides"],
    ["Organisations", "/organisations"],
  ]);
  expect(team).toHaveAttribute("aria-current", "page");
  expect(
    within(navigation).getByRole("link", { name: "Fictional deployment" }),
  ).not.toHaveAttribute("aria-current");
  expect(screen.queryByRole("link", { name: "Your organisations" })).not.toBeInTheDocument();
});

it("shows an honest empty organisation state without an invitation or file grant", async () => {
  const { writes } = start("/organisations", { orgList: [] });
  await screen.findByText(/You have no active organisation memberships/);
  expect(writes).toHaveLength(0);
});

/** The organisations table's row for the organisation with this name. */
async function rowOf(name: string): Promise<HTMLElement> {
  return (await screen.findByText(name)).closest("tr")!;
}

it("lists each organisation with your role and your CSO appointment, without its reference", async () => {
  const { writes } = start("/organisations");

  const row = await rowOf(organisation.name);

  expect(row).not.toHaveTextContent(organisation.id);
  expect(
    screen.queryByRole("columnheader", { name: /Organisation reference/ }),
  ).not.toBeInTheDocument();
  expect(row).toHaveTextContent("Organisation administrator");
  expect(row).toHaveTextContent("Appointed CSO");
  expect(writes).toHaveLength(0);
});

it("opens an organisation from anywhere on its row, which holds no link", async () => {
  const { actor } = start("/organisations");

  const row = await rowOf(organisation.name);
  expect(within(row).queryByRole("link")).not.toBeInTheDocument();
  await actor.click(within(row).getByText("Appointed CSO"));

  expect(
    await screen.findByRole("heading", { level: 1, name: organisation.name }),
  ).toBeInTheDocument();
});

/** An organisation the operator added, whose first administrator has not joined. */
const notActivated: NotActivatedOrganisation = {
  id: "meadow-lane",
  name: "Meadow Lane Fictional Surgery",
  activated: false,
  membership: null,
  administrator_invitation: null,
};

it("shows anyone but the operator only their memberships, with no Status column", async () => {
  start("/organisations", {
    orgList: [organisation, { ...notActivated, standards: ["DCB0160"] }],
  });

  await rowOf(organisation.name);

  expect(screen.queryByText(notActivated.name)).not.toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: /Status/ })).not.toBeInTheDocument();
});

it("filters the organisations list by your role in each", async () => {
  const other: OrganisationDetail = {
    ...organisation,
    id: "hillside",
    name: "Fictional Hillside Practice",
    membership: { ...self, is_administrator: false },
  };
  const { actor } = start("/organisations", { orgList: [organisation, other] });
  await rowOf(other.name);

  await actor.click(screen.getByRole("button", { name: "Filter organisations" }));
  await actor.click(screen.getByLabelText("Filter organisations", { selector: "input" }));
  await actor.click(await screen.findByRole("option", { name: "Member" }));

  expect(screen.getByText(other.name)).toBeInTheDocument();
  expect(screen.queryByText(organisation.name)).not.toBeInTheDocument();
});

it("filters an organisation's members by administration and sorts them by name", async () => {
  const { actor } = start("/organisations/riverbank", {
    detail: { ...organisation, membership: { ...self, is_administrator: false } },
  });
  const table = await screen.findByRole("table", { name: "Members of this organisation" });

  await actor.click(screen.getByRole("button", { name: "Sort by Person" }));
  await actor.click(screen.getByRole("button", { name: "Sort by Person" }));
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows[0]).toHaveTextContent(colleague.name);
  expect(rows[1]).toHaveTextContent(self.name);

  await actor.click(screen.getByRole("button", { name: "Filter members" }));
  await actor.click(screen.getByLabelText("Filter members", { selector: "input" }));
  await actor.click(await screen.findByRole("option", { name: "Administrator" }));
  expect(within(table).getAllByRole("row")).toHaveLength(2);
  expect(table).toHaveTextContent(self.name);
});

it("tells an ordinary member they see only themselves and the administrators", async () => {
  const member = {
    ...self,
    id: "member",
    is_administrator: false,
    is_cso: false,
    eligible_cso: false,
  };
  const administrator = { ...colleague, is_administrator: true, is_cso: false };
  start("/organisations/riverbank", {
    detail: { ...organisation, membership: member, members: [member, administrator] },
  });

  await screen.findByRole("table", { name: "Members of this organisation" });

  expect(
    screen.getByText(
      "You see yourself and the organisation's administrators. Ask an administrator about anyone else.",
    ),
  ).toBeInTheDocument();
});

it("does not tell a CSO their list is limited", async () => {
  start("/organisations/riverbank", {
    detail: { ...organisation, membership: { ...self, is_administrator: false } },
  });

  await screen.findByRole("table", { name: "Members of this organisation" });

  expect(
    screen.queryByText(/You see yourself and the organisation's administrators/),
  ).toBeNull();
});

it("filters invitations by where each stands", async () => {
  const pending = {
    id: "fictional-pending",
    email: "fictional-pending@example.org",
    created_at: "2026-11-13T10:00:00Z",
    expires_at: "2099-11-20T10:00:00Z",
    accepted_at: null,
    revoked_at: null,
  };
  const accepted = {
    ...pending,
    id: "fictional-accepted",
    email: "fictional-accepted@example.org",
    accepted_at: "2026-11-14T10:00:00Z",
  };
  const { actor } = start("/organisations/riverbank", {
    detail: { ...organisation, invitations: [pending, accepted] },
  });
  await screen.findByText(accepted.email);

  await actor.click(screen.getByRole("button", { name: "Filter invitations" }));
  await actor.click(screen.getByLabelText("Filter invitations", { selector: "input" }));
  await actor.click(await screen.findByRole("option", { name: "Accepted" }));

  expect(screen.getByText(accepted.email)).toBeInTheDocument();
  expect(screen.queryByText(pending.email)).not.toBeInTheDocument();
});

it("sends membership invitations only on deliberate save and reports failed delivery", async () => {
  const { actor, writes } = start("/organisations/riverbank", {
    write: () => json({ email_sent: false }, 201),
  });
  // With no invitations yet, inviting starts from the card in their place.
  expect(await screen.findByRole("heading", { name: "Invitations" })).toBeInTheDocument();
  await actor.click(screen.getByRole("button", { name: "Invite a member" }));
  const dialog = await screen.findByRole("dialog", { name: "Invite a member" });
  await actor.type(
    within(dialog).getByRole("textbox", { name: "Invitee's email address" }),
    "fictional-invitee@example.org",
  );
  expect(writes).toHaveLength(0);
  await actor.click(within(dialog).getByRole("button", { name: "Send membership invitation" }));
  // A recorded invitation whose email failed is a warning, never a plain success.
  await within(dialog).findByText("Invitation recorded, email not sent");
  expect(within(dialog).getByText(/email could not be sent/)).toBeInTheDocument();
  expect(writes[0]!.payload).toEqual({ email: "fictional-invitee@example.org" });
});

it("asks before taking a role away and keeps stale membership decisions", async () => {
  const { actor, writes } = start("/organisations/riverbank", {
    write: () =>
      json(
        {
          detail:
            "This membership changed after you opened it. Reload before making a new decision.",
        },
        409,
      ),
  });
  const member = await screen.findByRole("group", { name: colleague.name });
  // The email is the group's description, on its own line under the name.
  expect(member).toHaveAccessibleDescription(colleague.email);
  await actor.click(
    within(member).getByRole("checkbox", { name: "Appointed Clinical Safety Officer" }),
  );
  const save = within(member).getByRole("button", { name: `Save roles for ${colleague.name}` });

  // Taking a role away asks first, naming what is lost, and sends nothing
  // until the change is confirmed.
  await actor.click(save);
  const ask = await screen.findByRole("dialog", {
    name: `Change roles for ${colleague.name}?`,
  });
  expect(ask).toHaveTextContent(
    `${colleague.name} will lose their CSO appointment. Removing a CSO appointment removes private file access.`,
  );
  await actor.click(within(ask).getByRole("button", { name: "Keep current roles" }));
  expect(writes).toHaveLength(0);
  expect(
    within(member).getByRole("checkbox", { name: "Appointed Clinical Safety Officer" }),
  ).not.toBeChecked();

  await actor.click(save);
  await actor.click(
    within(
      await screen.findByRole("dialog", { name: `Change roles for ${colleague.name}?` }),
    ).getByRole("button", { name: "Save role changes" }),
  );
  // A refused save shows under the page's title, naming the member, and
  // says nothing was saved.
  const refused = await screen.findByText(/This membership changed after you opened it/);
  expect(refused).toBeVisible();
  expectDirectlyBelowTitle(screen.getByText(`Could not save roles for ${colleague.name}`));
  expect(screen.getByRole("alert")).toHaveFocus();
  expect(screen.queryByText(`Roles saved for ${colleague.name}`)).toBeNull();
  expect(
    within(member).getByRole("checkbox", { name: "Appointed Clinical Safety Officer" }),
  ).not.toBeChecked();
  expect(writes[0]!.payload).toEqual({
    expected_revision: colleague.revision,
    active: true,
    is_administrator: false,
    is_cso: false,
  });
  await actor.click(save);
  await actor.click(
    within(
      await screen.findByRole("dialog", { name: `Change roles for ${colleague.name}?` }),
    ).getByRole("button", { name: "Save role changes" }),
  );
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]!.payload.expected_revision).toBe(colleague.revision);
});

it("sends nothing when no role changed, and says nothing was saved under the title", async () => {
  const { actor, writes } = start("/organisations/riverbank", {
    detail: { ...organisation, members: [self, colleague] },
  });
  const member = await screen.findByRole("group", { name: colleague.name });

  // A box ticked and unticked again leaves the roles as they were.
  const administrator = within(member).getByRole("checkbox", {
    name: "Organisation administrator",
  });
  await actor.click(administrator);
  await actor.click(administrator);
  await actor.click(
    within(member).getByRole("button", { name: `Save roles for ${colleague.name}` }),
  );

  const nothing = await screen.findByRole("alert");
  expect(nothing).toHaveTextContent("Nothing saved");
  expect(nothing).toHaveTextContent(
    `No role was changed for ${colleague.name}, so there was nothing to save.`,
  );
  expectDirectlyBelowTitle(nothing);
  expect(nothing).toHaveFocus();
  expect(screen.queryByText(`Roles saved for ${colleague.name}`)).toBeNull();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(writes).toHaveLength(0);
});

it("saves a role being added straight away, without asking, and says so under the title", async () => {
  // The server records the change and moves the member's revision on, so the
  // reload rebuilds the member's form.
  const detail: OrganisationDetail = { ...organisation, members: [self, colleague] };
  const { actor, writes } = start("/organisations/riverbank", {
    detail,
    write: () => {
      detail.members = [self, { ...colleague, is_administrator: true, revision: 3 }];
      return json({});
    },
  });
  const member = await screen.findByRole("group", { name: colleague.name });

  await actor.click(
    within(member).getByRole("checkbox", { name: "Organisation administrator" }),
  );
  await actor.click(
    within(member).getByRole("button", { name: `Save roles for ${colleague.name}` }),
  );

  await waitFor(() => expect(writes).toHaveLength(1));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(writes[0]!.payload).toMatchObject({ is_administrator: true, is_cso: true });

  // One message, under the page's title, that outlives the form's rebuild.
  const saved = (
    await screen.findByText(`Roles saved for ${colleague.name}`)
  ).closest<HTMLElement>('[role="status"]');
  if (!saved) throw new Error("The roles message is not a status message");
  expect(saved).toHaveTextContent(`${colleague.name} is now an administrator.`);
  expectDirectlyBelowTitle(saved);
  expect(screen.getAllByText(`Roles saved for ${colleague.name}`)).toHaveLength(1);
  // A success is read out, not focused: only a failure takes focus.
  expect(saved).not.toContainElement(document.activeElement as HTMLElement | null);
  expect(
    within(await screen.findByRole("group", { name: colleague.name })).getByRole("checkbox", {
      name: "Organisation administrator",
    }),
  ).toBeChecked();
});

it("offers a card to send the first invitation, inside the Invitations card", async () => {
  const { actor, writes } = start("/organisations/riverbank");

  const card = await screen.findByRole("heading", { name: "No invitations sent yet" });
  const invitations = screen
    .getByRole("heading", { name: "Invitations" })
    .closest(".mantine-Card-root");
  expect(invitations).toContainElement(card);
  expect(screen.queryByText("No invitations recorded.")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Filter invitations" })).not.toBeInTheDocument();

  const invite = screen.getByRole("button", { name: "Invite a member" });
  expect(invite).toHaveTextContent("Invite a member");
  await actor.click(invite);

  expect(await screen.findByRole("dialog", { name: "Invite a member" })).toBeInTheDocument();
  expect(writes).toHaveLength(0);
});

it("says it could not load the invitations, not that none were sent, when they are missing", async () => {
  const withoutInvitations: OrganisationDetail = { ...organisation };
  delete withoutInvitations.invitations;
  start("/organisations/riverbank", { detail: withoutInvitations });

  expect(
    await screen.findByText(
      "Error loading data: Turva could not load this organisation's invitations. Reload the page to try again.",
    ),
  ).toBeInTheDocument();
  // The table's message shows under the page's title, and the table says so in place.
  const message = screen.getByText("Error loading data", { selector: "h2, h3, h4, p, div" });
  expectDirectlyBelowTitle(message);
  expect(screen.getByText("Not available.")).toBeInTheDocument();
  // A list that never arrived is not an empty one.
  expect(
    screen.queryByRole("heading", { name: "No invitations sent yet" }),
  ).not.toBeInTheDocument();
  // The table's own icon still invites: only the claim that none were sent goes.
  expect(
    screen.queryByText("Invite a member", { selector: "button *" }),
  ).not.toBeInTheDocument();
});

it("groups the invitations, the file teams and the history into a card each", async () => {
  // With one invitation, so the invitations table and its own bar are shown.
  start("/organisations/riverbank", {
    detail: {
      ...organisation,
      invitations: [
        {
          id: "fictional-invitation",
          email: "fictional-invitee@example.org",
          created_at: "2026-11-13T10:00:00Z",
          expires_at: "2099-11-20T10:00:00Z",
          accepted_at: null,
          revoked_at: null,
        },
      ],
    },
  });
  await screen.findByRole("heading", { name: "Invitations" });
  const cardOf = (name: string): HTMLElement => {
    const card = screen.getByRole("heading", { name }).closest(".mantine-Card-root");
    if (!(card instanceof HTMLElement)) throw new Error(`No card holds "${name}"`);

    return card;
  };

  const invitations = cardOf("Invitations");

  // The add button sits in the invitations table's own bar, inside its card:
  // an icon with no words.
  const invite = within(invitations).getByRole("button", { name: "Invite a member" });
  expect(invite).toHaveTextContent("");
  expect(invite.querySelector("svg.tabler-icon-mail-plus")).not.toBeNull();
  expect(
    new Set([
      invitations,
      cardOf("This organisation's safety files"),
      cardOf("Recent administration history"),
    ]).size,
  ).toBe(3);
});

it("names each of the administrator's tables for a screen reader", async () => {
  start("/organisations/riverbank", {
    detail: {
      ...organisation,
      invitations: [
        {
          id: "fictional-invitation",
          email: "fictional-invitee@example.org",
          created_at: "2026-11-13T10:00:00Z",
          expires_at: "2099-11-20T10:00:00Z",
          accepted_at: null,
          revoked_at: null,
        },
      ],
      events: [
        {
          created_at: "2026-11-13T10:00:00Z",
          action: "invitation sent",
          subject: "fictional-invitee@example.org",
          actor__email: self.email,
          subject_name: null,
          actor_name: self.name,
        },
      ],
    },
  });

  expect(await screen.findByRole("table", { name: "Invitations" })).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "Administration history" })).toBeInTheDocument();
  expect(screen.queryByText(/Up to 100/)).not.toBeInTheDocument();
});

it("names people in the administration history, and keeps the address for somebody only invited", async () => {
  start("/organisations/riverbank", {
    detail: {
      ...organisation,
      events: [
        {
          created_at: "2026-11-13T10:00:00Z",
          action: "membership.changed",
          subject: colleague.email,
          subject_name: colleague.name,
          actor__email: self.email,
          actor_name: self.name,
        },
        {
          created_at: "2026-11-12T10:00:00Z",
          action: "invitation.issued",
          subject: "fictional-invitee@example.org",
          subject_name: null,
          actor__email: self.email,
          actor_name: self.name,
        },
      ],
    },
  });

  const table = await screen.findByRole("table", { name: "Administration history" });
  const [changed, issued] = within(table).getAllByRole("row").slice(1);

  expect(changed).toHaveTextContent(colleague.name);
  expect(changed).not.toHaveTextContent(colleague.email);
  expect(changed).toHaveTextContent(self.name);
  expect(changed).not.toHaveTextContent(self.email);
  expect(issued).toHaveTextContent("fictional-invitee@example.org");
});

it("shows when each administration event happened to the minute, without seconds", async () => {
  start("/organisations/riverbank", {
    detail: {
      ...organisation,
      events: [
        {
          created_at: "2026-11-13T10:00:00Z",
          action: "invitation sent",
          subject: "fictional-invitee@example.org",
          actor__email: self.email,
          subject_name: null,
          actor_name: self.name,
        },
      ],
    },
  });

  const table = await screen.findByRole("table", { name: "Administration history" });
  const when = within(table).getAllByRole("cell")[0];

  expect(when?.textContent).toMatch(/^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/);
});

it("shows members but no administrative controls to an ordinary member", async () => {
  start("/organisations/riverbank", {
    detail: { ...organisation, membership: { ...self, is_administrator: false } },
  });
  await screen.findByRole("table", { name: "Members of this organisation" });
  expect(screen.queryByRole("button", { name: /Save roles/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Invite a member" })).not.toBeInTheDocument();
});

it("lists the adopted files in a table, each opening its file team", async () => {
  const { actor, fetcher } = start("/organisations/riverbank", {
    detail: {
      ...organisation,
      files: [
        { slug: "demo", name: "Fictional deployment", last_updated: "2026-11-21T09:15:00Z" },
      ],
    },
  });

  const table = await screen.findByRole("table", { name: "Adopted safety files" });
  expect(table).toHaveTextContent("Fictional deployment");
  await actor.click(
    within(table).getByRole("button", {
      name: "Fictional deployment",
    }),
  );

  await waitFor(() =>
    expect(
      fetcher.mock.calls.some(([url]) => String(url).endsWith("/safety-files/demo/team/")),
    ).toBe(true),
  );
});

it("says when each adopted file last changed, keeping the server's newest-first order", async () => {
  start("/organisations/riverbank", {
    detail: {
      ...organisation,
      files: [
        { slug: "newer", name: "Fictional newer", last_updated: "2026-11-21T09:15:00Z" },
        { slug: "older", name: "Fictional older", last_updated: "2026-11-01T09:15:00Z" },
        { slug: "unknown", name: "Fictional unknown", last_updated: null },
      ],
    },
  });

  const table = await screen.findByRole("table", { name: "Adopted safety files" });
  const rows = within(table).getAllByRole("row").slice(1);

  expect(within(table).getByRole("columnheader", { name: /Last updated/ })).toBeInTheDocument();
  expect(rows.map((row) => within(row).getAllByRole("cell")[0]?.textContent)).toEqual([
    "Fictional newer",
    "Fictional older",
    "Fictional unknown",
  ]);
  expect(within(rows[0]!).getAllByRole("cell")[1]?.textContent).toMatch(
    /^\d{2}\/\d{2}\/2026, \d{2}:\d{2}$/,
  );
  expect(rows[2]).toHaveTextContent("Not known");
});

it("requires explicit adoption and sends only opened CSO appointments on whole-team save", async () => {
  const { actor, writes } = start("/safety-files/demo/team", { teamDetail: { team: null } });
  const select = await screen.findByRole("combobox", { name: "Organisation for this file" });
  const save = screen.getByRole("button", { name: "Adopt file into this organisation" });
  expect(select).toHaveValue("");
  // The save button can be pressed with nothing chosen: the press sends
  // nothing, says what is missing beside each field, and moves focus to the
  // count directly below the title. The accountable CSO is not reported
  // too: the page fills it in once an organisation is chosen.
  expect(save).not.toHaveAttribute("aria-disabled", "true");
  await actor.click(save);
  expect(writes).toHaveLength(0);
  expect(await screen.findByText("Choose the organisation for this file")).toBeInTheDocument();
  expect(screen.getByText("Give a reason for this team decision")).toBeInTheDocument();
  expect(screen.queryByText("Choose the accountable CSO")).toBeNull();
  const problems = screen.getByTestId("form-status");
  expect(problems).toHaveTextContent("Please check the highlighted fields");
  expect(problems).toHaveTextContent("2 fields need attention.");
  expect(problems).toHaveFocus();
  expectDirectlyBelowTitle(problems);
  // The catalogue's select is a combobox: open it, then choose.
  await actor.click(select);
  await actor.click(
    await screen.findByRole("option", {
      name: `${organisation.name} (${organisation.id.slice(0, 8)})`,
    }),
  );
  expect(screen.getByRole("combobox", { name: "One accountable CSO" })).toHaveValue(
    `${self.name} (${self.email})`,
  );
  // The collaborators are one group, named for what choosing them does,
  // and described by what being chosen allows.
  const collaborators = screen.getByRole("group", {
    name: "Explicitly named CSO collaborators",
  });
  expect(collaborators).toHaveAccessibleDescription(
    "Every selected person can read and edit the whole file.",
  );
  // Each person is named by their name alone, with their email as the
  // checkbox's own description, as on the organisation's member cards.
  const colleagueBox = within(collaborators).getByRole("checkbox", { name: colleague.name });
  expect(colleagueBox).toHaveAccessibleDescription(colleague.email);
  await actor.click(colleagueBox);
  await actor.type(
    screen.getByRole("textbox", { name: "Reason for this team decision" }),
    "Explicit fictional adoption.",
  );
  expect(writes).toHaveLength(0);
  await actor.click(save);

  // Back on the file's own page, saying below its title what was saved,
  // in plain text: a link cannot be read on the message's green. Wait for
  // the title first: until the page loads, the layout shows the message on
  // its own, above the loading page.
  await screen.findByRole("heading", { level: 1, name: "Fictional deployment" });
  const saved = screen.getByText("Adopted into the organisation").closest("[role=status]");
  expect(saved).toHaveTextContent(
    `Fictional deployment is now in ${organisation.name}, with ${self.name} as its accountable CSO.`,
  );
  expect(within(saved as HTMLElement).queryByRole("link")).toBeNull();
  expectDirectlyBelowTitle(saved as HTMLElement);
  // A page message: the person closes it when they have read it.
  // Found afresh: the file's page draws itself again once its data loads.
  await actor.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(
    screen.queryByText(
      `Fictional deployment is now in ${organisation.name}, with ${self.name} as its accountable CSO.`,
    ),
  ).toBeNull();
  expect(writes[0]).toMatchObject({
    method: "PUT",
    payload: {
      organisation_id: organisation.id,
      accountable_id: self.id,
      collaborator_ids: [colleague.id],
      reason: "Explicit fictional adoption.",
      expected_head: head,
      expected_appointments: {
        [self.id]: self.appointment_id,
        [colleague.id]: colleague.appointment_id,
      },
    },
  });
});

/** Gives the team decision a new reason, so a save has something to record. */
async function giveANewReason(actor: ReturnType<typeof userEvent.setup>) {
  const reason = await screen.findByRole("textbox", { name: "Reason for this team decision" });
  await actor.clear(reason);
  await actor.type(reason, "Fictional team decision, reviewed again.");
}

it("returns to the file after saving a team change, naming the accountable CSO", async () => {
  const { actor, writes } = start("/safety-files/demo/team");

  await giveANewReason(actor);
  await actor.click(screen.getByRole("button", { name: "Save clinical safety team" }));

  // The form says "Clinical safety team saved" too, for a moment, so wait for the file
  // page's title, and then its words. Until the page loads, the layout shows
  // the message on its own, above the loading page.
  await screen.findByRole("heading", { level: 1, name: "Fictional deployment" });
  const saved = screen
    .getByText(
      `${self.name} is the accountable CSO for Fictional deployment, in ${organisation.name}.`,
    )
    .closest("[role=status]");
  expect(saved).toHaveTextContent(/^Clinical safety team saved/);
  expectDirectlyBelowTitle(saved as HTMLElement);
  expect(screen.getAllByText("Clinical safety team saved")).toHaveLength(1);
  expect(writes).toHaveLength(1);
  expect(screen.queryByRole("heading", { name: "Your safety files" })).toBeNull();
});

// #217: the page says what the team is and what saving it does, without
// disclaimers. Each of these was removed on purpose; none should come back.
const REMOVED_DISCLAIMERS = [
  /not a clinical judgement/,
  /not proof of current appointment/,
  /review their personnel details/,
  /delegate a single mitigation/,
  /grant no access/,
  /remains owner-controlled/,
  /Opening version/,
  /makes this draft stale/,
  /Nothing changes until you save/,
  /Select an organisation deliberately/,
];

it("adopts a file with one sentence and no disclaimers", async () => {
  start("/safety-files/demo/team", { teamDetail: { team: null } });
  await screen.findByRole("heading", {
    level: 1,
    name: "Clinical safety team: Fictional deployment",
  });

  expect(
    screen.getByText("Adopting this file names you as its first accountable CSO."),
  ).toBeVisible();
  expect(screen.queryByTestId("guidance-note")).toBeNull();
  expect(screen.getByRole("combobox", { name: "Organisation for this file" })).toHaveAttribute(
    "placeholder",
    "Select an organisation",
  );
  for (const words of REMOVED_DISCLAIMERS) {
    expect(document.body).not.toHaveTextContent(words);
  }
});

it("shows a recorded team without disclaimers or the opening version", async () => {
  start("/safety-files/demo/team");
  await screen.findByText(/Accountable CSO:/);

  expect(screen.queryByText(head.slice(0, 8))).toBeNull();
  for (const words of REMOVED_DISCLAIMERS) {
    expect(document.body).not.toHaveTextContent(words);
  }
});

const SUPPLIER_MEMBER = {
  membership_id: "supplier-member",
  name: "Fictional Sam Whitlock",
  email: "sam@supplier.example.com",
  mitigations: ["MIT-001", "MIT-002"],
  current: true,
};

it("lists the mitigation members in a table and flags one who has left", async () => {
  start("/safety-files/demo/team", {
    teamDetail: {
      can_take_back: false,
      members: [SUPPLIER_MEMBER, { ...SUPPLIER_MEMBER, membership_id: "gone", current: false }],
    },
  });

  expect(await screen.findByRole("heading", { name: "Mitigation members" })).toBeVisible();
  const table = screen.getByRole("table", { name: "Mitigation members" });
  const [, current, gone] = within(table).getAllByRole("row");
  expect(current).toHaveTextContent("Fictional Sam Whitlock");
  expect(current).toHaveTextContent("MIT-001, MIT-002");
  expect(current).toHaveTextContent("Active");
  expect(gone).toHaveTextContent("Left organisation");
  expect(screen.queryByRole("button", { name: /Actions for/ })).toBeNull();
});

it("lets someone who may remove access do it here, one mitigation at a time", async () => {
  const { actor, writes } = start("/safety-files/demo/team", {
    teamDetail: { can_take_back: true, members: [SUPPLIER_MEMBER] },
    write: () => json({ head_sha: "b".repeat(40) }),
  });

  await actor.click(
    await screen.findByRole("button", { name: "Actions for Fictional Sam Whitlock" }),
  );
  await actor.click(await screen.findByRole("menuitem", { name: "Remove access to MIT-002" }));
  const dialog = await screen.findByRole("dialog", { name: "Remove access to MIT-002?" });
  expect(writes).toHaveLength(0);
  await actor.click(within(dialog).getByRole("button", { name: "Remove access" }));

  // Said under the page's title, once the team has been read again.
  const removed = (await screen.findByText("Access removed")).closest<HTMLElement>(
    '[role="status"]',
  );
  if (!removed) throw new Error("The removal message is not a status message");
  expect(removed).toHaveTextContent(
    "Fictional Sam Whitlock can no longer read MIT-002. They stay on this file's team.",
  );
  expectDirectlyBelowTitle(removed);

  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]?.path).toContain(
    "/safety-files/demo/mitigations/MIT-002/members/supplier-member/take-back/",
  );
  expect(writes[0]?.payload).toEqual({
    reason: "Access removed for Fictional Sam Whitlock on the Clinical safety team page.",
    expected_head: head,
  });
});

it("asks for an appointment without saying nothing has changed", async () => {
  start("/safety-files/demo/team", { teamDetail: { team: null, choices: [] } });

  const noAppointment = await screen.findByText("No eligible organisation appointment");
  expect(noAppointment).toBeVisible();
  // Directly under the title, above the page's introduction.
  expectDirectlyBelowTitle(noAppointment);
  for (const words of REMOVED_DISCLAIMERS) {
    expect(document.body).not.toHaveTextContent(words);
  }
});

it("retains a rejected team draft and never refreshes its opened version or appointments", async () => {
  const { actor, writes, fetcher } = start("/safety-files/demo/team", {
    write: () =>
      json(
        {
          detail:
            "A selected CSO appointment changed after this form opened. Nothing was saved.",
        },
        409,
      ),
  });
  const reason = await screen.findByRole("textbox", { name: "Reason for this team decision" });
  await actor.clear(reason);
  await actor.type(reason, "Unsaved fictional team decision.");
  await actor.click(screen.getByRole("button", { name: "Save clinical safety team" }));
  await screen.findByText(/CSO appointment changed after this form opened/);
  expect(reason).toHaveValue("Unsaved fictional team decision.");
  const error = screen.getByRole("alert");
  const latest = screen.getByRole("link", { name: /Open the latest team in another tab/ });
  expectDirectlyBelowTitle(error);
  expect(error.nextElementSibling).toBe(latest);
  expect(latest).toHaveAttribute("target", "_blank");
  await actor.click(screen.getByRole("button", { name: "Save clinical safety team" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes.every((request) => request.payload.expected_head === head)).toBe(true);
  expect(
    fetcher.mock.calls.filter(
      ([path, init]) => path.endsWith("/team/") && init.method === "GET",
    ),
  ).toHaveLength(1);
});

it("shows a refused collaborator choice and retains the selected team", async () => {
  const { actor, writes } = start("/safety-files/demo/team", {
    write: () => json({ collaborator_ids: ["That appointment is no longer current."] }, 400),
  });
  await giveANewReason(actor);
  await actor.click(screen.getByRole("button", { name: "Save clinical safety team" }));

  expect(await screen.findByText(/That appointment is no longer current\./)).toBeVisible();
  expect(screen.getByRole("checkbox", { name: colleague.name })).toBeChecked();
  expect(writes).toHaveLength(1);
  expect(writes[0]?.payload.expected_head).toBe(head);
});

it("sends nothing when the team was not changed, and says nothing was saved under the title", async () => {
  const { actor, writes } = start("/safety-files/demo/team");

  await actor.click(await screen.findByRole("button", { name: "Save clinical safety team" }));

  const nothing = (await screen.findByText("Nothing saved")).closest<HTMLElement>(
    '[role="alert"]',
  );
  if (!nothing) throw new Error("Nothing saved is not an alert");
  expect(nothing).toHaveTextContent(
    /^Nothing savedThe team was not changed, so there was nothing to save\.$/,
  );
  expectDirectlyBelowTitle(nothing);
  await waitFor(() => expect(nothing).toHaveFocus());
  expect(writes).toHaveLength(0);
  // Still on the team page: nothing was saved to go back to the file with.
  expect(
    screen.getByRole("heading", {
      level: 1,
      name: "Clinical safety team: Fictional deployment",
    }),
  ).toBeVisible();
});

describe("a team with two collaborators", () => {
  const deputy: OrganisationMember = {
    ...colleague,
    id: "deputy-member",
    user_id: "deputy",
    name: "Fictional Sarah Whitlock",
    email: "sarah@riverbank.example.nhs.uk",
    appointment_id: "deputy-appointment",
  };
  const twoCollaborators = {
    team: {
      ...team,
      collaborators: [
        ...team.collaborators,
        {
          user_id: deputy.user_id,
          membership_id: deputy.id,
          appointment_id: deputy.appointment_id!,
          name: deputy.name,
          email: deputy.email,
        },
      ],
    },
    choices: [{ ...choices[0]!, csos: [self, colleague, deputy] }],
  };

  it("counts a collaborator unticked and ticked again as unchanged, and sends nothing", async () => {
    const { actor, writes } = start("/safety-files/demo/team", {
      teamDetail: twoCollaborators,
    });

    // Ticked again, the colleague would come after the deputy in the list.
    const again = await screen.findByRole("checkbox", { name: colleague.name });
    await actor.click(again);
    await actor.click(again);
    await actor.click(screen.getByRole("button", { name: "Save clinical safety team" }));

    const nothing = (await screen.findByText("Nothing saved")).closest<HTMLElement>(
      '[role="alert"]',
    );
    if (!nothing) throw new Error("Nothing saved is not an alert");
    expectDirectlyBelowTitle(nothing);
    expect(writes).toHaveLength(0);
  });

  it("still sends a real change, with the collaborators in the order they are recorded", async () => {
    // Only the colleague is recorded; the deputy is added.
    const { actor, writes } = start("/safety-files/demo/team", {
      teamDetail: { choices: twoCollaborators.choices },
    });

    const colleagueBox = await screen.findByRole("checkbox", { name: colleague.name });
    await actor.click(colleagueBox);
    await actor.click(screen.getByRole("checkbox", { name: deputy.name }));
    await actor.click(colleagueBox);
    await giveANewReason(actor);
    await actor.click(screen.getByRole("button", { name: "Save clinical safety team" }));

    // Ticked last, the colleague is still sent first.
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.payload.collaborator_ids).toEqual([colleague.id, deputy.id]);
    expect(screen.queryByText("Nothing saved")).toBeNull();
  });
});

it("sends an untouched team whose expired appointment the form left out", async () => {
  const { actor, writes } = start("/safety-files/demo/team", {
    teamDetail: {
      choices: [
        {
          ...choices[0]!,
          csos: [self, { ...colleague, appointment_id: "renewed-appointment" }],
        },
      ],
    },
  });

  await screen.findByText("Some recorded appointments are no longer current");
  await actor.click(screen.getByRole("button", { name: "Save clinical safety team" }));

  // Leaving the expired appointment out changes the team, so it is sent.
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]?.payload.collaborator_ids).toEqual([]);
  expect(screen.queryByText("Nothing saved")).toBeNull();
});

it("does not preselect a renewed appointment as though an old grant was still current", async () => {
  start("/safety-files/demo/team", {
    teamDetail: {
      choices: [
        {
          ...choices[0]!,
          csos: [self, { ...colleague, appointment_id: "renewed-appointment" }],
        },
      ],
    },
  });
  // Written beside the team's fields, shown directly under the title.
  expectDirectlyBelowTitle(
    await screen.findByText("Some recorded appointments are no longer current"),
  );
  expect(screen.getByRole("checkbox", { name: colleague.name })).not.toBeChecked();
});

it("accepts an invitation only on click and never sends the fragment token in a URL", async () => {
  const { actor, writes, previews, fetcher } = start(
    "/organisations/invitations/fictional-invitation#fictional-secret-token",
  );
  const accept = await screen.findByRole("button", { name: "Accept invitation" });
  expect(writes).toHaveLength(0);
  expect(previews).toEqual([{ token: "fictional-secret-token" }]);
  await actor.click(accept);
  await screen.findByText("Membership accepted");
  expect(writes[0]!.payload).toEqual({ token: "fictional-secret-token" });
  expect(
    screen.getByText(/^You are now a member of Fictional Riverbank Federation\. /),
  ).toBeInTheDocument();
  expectDirectlyBelowTitle(screen.getByText("Membership accepted"));
  expect(screen.getByRole("link", { name: "Open your organisation" })).toHaveAttribute(
    "href",
    expect.stringMatching(/^\/organisations\//),
  );
  expect(fetcher.mock.calls.every(([url]) => !url.includes("fictional-secret-token"))).toBe(
    true,
  );
});

it("shows a refused invitation directly below the title, above what it is for", async () => {
  const { actor } = start(
    "/organisations/invitations/fictional-invitation#fictional-secret-token",
    { write: () => json({ detail: "This invitation is no longer available." }, 400) },
  );

  await actor.click(await screen.findByRole("button", { name: "Accept invitation" }));

  const error = await screen.findByRole("alert");
  expect(error).toHaveTextContent("This invitation is no longer available.");
  expectDirectlyBelowTitle(error);
  expect(screen.getAllByText(/has invited you to join/)).toHaveLength(1);
});

describe("the standards an organisation works to", () => {
  it("are changed by an administrator, sending what the form showed, and said under the title", async () => {
    const detail: OrganisationDetail = { ...organisation };
    const { actor, writes } = start("/organisations/riverbank", {
      detail,
      write: () => {
        detail.standards = ["DCB0160"];
        return json({ standards: ["DCB0160"] });
      },
    });

    const group = await screen.findByRole("group", {
      name: "Standards this organisation works to",
    });
    expect(group).toHaveAccessibleDescription(
      "Its members see the guides for these standards. A safety file keeps its own standard whatever is chosen here.",
    );
    await actor.click(
      within(group).getByRole("checkbox", { name: "DCB0129 - manufacturing a system" }),
    );
    await actor.click(within(group).getByRole("button", { name: "Save standards" }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      path: expect.stringMatching(/\/organisations\/riverbank\/standards\/$/),
      method: "PUT",
      payload: { expected_standards: ["DCB0160", "DCB0129"], standards: ["DCB0160"] },
    });
    const saved = (await screen.findByText("Standards saved")).closest<HTMLElement>(
      '[role="status"]',
    );
    if (!saved) throw new Error("The standards message is not a status message");
    expect(saved).toHaveTextContent("This organisation uses DCB0160 - deploying a system.");
    expectDirectlyBelowTitle(saved);
    expect(
      await screen.findByRole("checkbox", { name: "DCB0129 - manufacturing a system" }),
    ).not.toBeChecked();
  });

  it("says a refused save under the title, far from the form, and moves focus to it", async () => {
    const { actor } = start("/organisations/riverbank", {
      write: () => json({ detail: "The standards changed after you opened them." }, 409),
    });

    const group = await screen.findByRole("group", {
      name: "Standards this organisation works to",
    });
    await actor.click(
      within(group).getByRole("checkbox", { name: "DCB0129 - manufacturing a system" }),
    );
    await actor.click(within(group).getByRole("button", { name: "Save standards" }));

    const refused = await screen.findByRole("alert");
    expect(refused).toHaveTextContent("Could not save the standards");
    expectDirectlyBelowTitle(refused);
    expect(group).not.toContainElement(refused);
    expect(refused).toHaveFocus();
  });

  it("refuses to save none, sending nothing", async () => {
    const { actor, writes } = start("/organisations/riverbank");

    await actor.click(
      await screen.findByRole("checkbox", { name: "DCB0160 - deploying a system" }),
    );
    await actor.click(
      screen.getByRole("checkbox", { name: "DCB0129 - manufacturing a system" }),
    );
    await actor.click(screen.getByRole("button", { name: "Save standards" }));

    expect(await screen.findByText("Choose at least one standard")).toBeVisible();
    expect(writes).toHaveLength(0);
  });

  it("sends nothing when no standard changed, and says nothing was saved under the title", async () => {
    const { actor, writes } = start("/organisations/riverbank");

    const group = await screen.findByRole("group", {
      name: "Standards this organisation works to",
    });
    await actor.click(within(group).getByRole("button", { name: "Save standards" }));

    const nothing = await screen.findByRole("alert");
    expect(nothing).toHaveTextContent("Nothing saved");
    expect(nothing).toHaveTextContent("No standard was changed, so there was nothing to save.");
    expectDirectlyBelowTitle(nothing);
    expect(nothing).toHaveFocus();
    expect(screen.queryByText("Standards saved")).toBeNull();
    expect(writes).toHaveLength(0);
  });

  it("keeps the draft when someone else changed them first", async () => {
    const { actor } = start("/organisations/riverbank", {
      write: () =>
        json(
          {
            detail:
              "This organisation's standards changed after you opened them. Reload before choosing again.",
          },
          409,
        ),
    });

    await actor.click(
      await screen.findByRole("checkbox", { name: "DCB0129 - manufacturing a system" }),
    );
    await actor.click(screen.getByRole("button", { name: "Save standards" }));

    expect(
      await screen.findByText(/This organisation's standards changed after you opened them/),
    ).toBeVisible();
    expect(screen.queryByText("Standards saved")).toBeNull();
    expect(
      screen.getByRole("checkbox", { name: "DCB0129 - manufacturing a system" }),
    ).not.toBeChecked();
  });

  it("are read, not changed, by a member who is not an administrator", async () => {
    start("/organisations/riverbank", {
      detail: {
        ...organisation,
        standards: ["DCB0160"],
        activated: true,
        membership: { ...self, is_administrator: false },
      },
    });

    expect(
      await screen.findByText(
        "This organisation uses DCB0160 - deploying a system. Its members see the guides for these standards.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Save standards" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: "DCB0160 - deploying a system" }),
    ).not.toBeInTheDocument();
  });
});

describe("the invitation page names the organisation", () => {
  it("before the accept button", async () => {
    start("/organisations/invitations/fictional-invitation#fictional-secret-token");

    const accept = await screen.findByRole("button", { name: "Accept invitation" });
    const details = screen.getByText(
      "Grace Okafor has invited you to join Fictional Riverbank Federation. The invitation expires on 3 December 2026.",
    );

    expect(
      details.compareDocumentPosition(accept) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The card says "you"; the address is given once, below it.
    expect(details).not.toHaveTextContent(person.email);
    expect(
      screen.getByText(
        new RegExp(`You are signed in to this Turva installation as ${person.email}`),
      ),
    ).toHaveTextContent(
      "Choose Accept invitation to join Fictional Riverbank Federation with this account.",
    );
  });

  it("to a signed-out visitor, beside the welcome panel, with no accept button", async () => {
    start("/organisations/invitations/fictional-invitation#fictional-secret-token", {
      signedOut: true,
    });

    expect(
      await screen.findByText(
        "Grace Okafor has invited you to join Fictional Riverbank Federation. The invitation expires on 3 December 2026.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId("welcome-panel")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in to this Turva" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(
      screen.getByRole("link", { name: "Create an account on this Turva" }),
    ).toHaveAttribute("href", "/register");
    expect(
      screen.getByText(new RegExp(`First, sign in here as ${person.email}`)),
    ).toBeVisible();
    expect(screen.getByText(/Your account belongs to this Turva installation/)).toBeVisible();
    expect(
      screen.getByText(
        "If you are new to Turva, once you confirm your email, Turva shows you this invitation. If you already have an account, sign in, then open this link again. Signing in or creating an account does not accept the invitation.",
      ),
    ).toBeVisible();
    // Confirming the email brings a new joiner to the invitation, so only
    // someone who already has an account is sent back to the link.
    expect(screen.queryByText(/reopen this invitation link/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nothing happens until/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept invitation" })).not.toBeInTheDocument();
  });

  it("or says the invitation cannot be used, and offers nothing to accept", async () => {
    start("/organisations/invitations/fictional-invitation#wrong-token", {
      preview: () =>
        json(
          { non_field_errors: ["This invitation is invalid, expired or no longer available."] },
          400,
        ),
    });

    const alert = await screen.findByRole("alert");

    expect(within(alert).getByText("This invitation cannot be used")).toBeInTheDocument();
    // Signed in, the page is full width and keeps its card.
    expect(within(alert).getByTestId("state-message")).toBeInTheDocument();
    expect(screen.queryByTestId("mini-state-message")).not.toBeInTheDocument();
    expect(screen.queryByText(/Fictional Riverbank Federation/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept invitation" })).not.toBeInTheDocument();
  });

  it("says an unusable invitation in a line, not a card, when signed out", async () => {
    start("/organisations/invitations/fictional-invitation#wrong-token", {
      signedOut: true,
      preview: () =>
        json(
          { non_field_errors: ["This invitation is invalid, expired or no longer available."] },
          400,
        ),
    });

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveAttribute("data-testid", "mini-state-message");
    expect(alert).toHaveTextContent("This invitation cannot be used");
    expect(within(alert).getByTestId("mini-state-message-title").style.border).toMatch(
      /solid var\(--error-color\)$/,
    );
    expect(alert).toHaveTextContent("Ask whoever invited you to send a new invitation.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expectNoMessageCard();
    expect(
      screen.queryByRole("link", { name: "Sign in to this Turva" }),
    ).not.toBeInTheDocument();
  });

  it("says a link with no token in a line, not a card, when signed out", async () => {
    const { writes } = start("/organisations/invitations/fictional-invitation", {
      signedOut: true,
    });

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveAttribute("data-testid", "mini-state-message");
    expect(alert).toHaveTextContent("The invitation token is missing");
    expect(within(alert).getByTestId("mini-state-message-title").style.border).toMatch(
      /solid var\(--error-color\)$/,
    );
    expect(alert).toHaveTextContent("Reopen the complete link from the email.");
    expectNoMessageCard();
    expect(writes).toHaveLength(0);
  });

  it("says a link with no token in a card when signed in, where the page is full width", async () => {
    const { writes } = start("/organisations/invitations/fictional-invitation");

    const alert = await screen.findByRole("alert");

    expect(within(alert).getByTestId("state-message")).toHaveTextContent(
      "The invitation token is missing",
    );
    expect(alert).toHaveTextContent("Reopen the complete link from the email.");
    expectDirectlyBelowTitle(alert);
    expect(screen.queryByTestId("mini-state-message")).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("and asks for the email address to be confirmed first, with the way to do it", async () => {
    start("/organisations/invitations/fictional-invitation#fictional-secret-token", {
      user: { ...person, is_verified: false },
    });

    const confirm = await screen.findByText("Confirm your email address first");
    expectDirectlyBelowTitle(confirm);
    const link = screen.getByRole("link", { name: "Confirm your email" });
    expect(confirm.closest('[data-testid="page-state-message"]')).toContainElement(link);
    expect(screen.queryByRole("button", { name: "Accept invitation" })).not.toBeInTheDocument();
  });

  it("and will not accept one sent to another address", async () => {
    const { writes } = start(
      "/organisations/invitations/fictional-invitation#fictional-secret-token",
      { preview: () => json({ ...invitationPreview, email: "someone.else@example.org" }) },
    );

    expectDirectlyBelowTitle(await screen.findByText("This invitation is for another address"));
    expect(screen.queryByRole("button", { name: "Accept invitation" })).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });
});

it("does not invent an eligible organisation or silently change an owner-controlled file", async () => {
  const { writes } = start("/safety-files/demo/team", {
    teamDetail: { team: null, choices: [] },
  });
  await screen.findByText("No eligible organisation appointment");
  expect(
    screen.queryByRole("button", { name: "Adopt file into this organisation" }),
  ).not.toBeInTheDocument();
  // With no form to cancel, the way back is a button to the file itself.
  expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Back to the safety file" })).toBeInTheDocument();
  expect(writes).toHaveLength(0);
});

it("cancels a team decision with a button beside the save, back to the file", async () => {
  const { actor, writes, fetcher } = start("/safety-files/demo/team", {
    teamDetail: { team: null },
  });
  const save = await screen.findByRole("button", { name: "Adopt file into this organisation" });
  const cancel = screen.getByRole("button", { name: "Cancel" });

  // The two sit together, as a form's actions do, and nothing else offers a way out.
  expect(save.parentElement).toBe(cancel.parentElement);
  expect(screen.queryByRole("link", { name: /Cancel and return/ })).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Back to the safety file" }),
  ).not.toBeInTheDocument();

  await actor.click(cancel);

  await waitFor(() =>
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringMatching(/\/safety-files\/demo\/$/),
      expect.anything(),
    ),
  );
  expect(writes).toHaveLength(0);
});

it("does not claim an already recorded change failed when its follow-up read is unavailable", async () => {
  const { actor, writes } = start("/organisations/riverbank", { failRefresh: true });
  await actor.click(await screen.findByRole("button", { name: "Invite a member" }));
  await actor.type(
    await screen.findByRole("textbox", { name: "Invitee's email address" }),
    "fictional-new-member@example.org",
  );
  await actor.click(screen.getByRole("button", { name: "Send membership invitation" }));
  const stale = await screen.findByText("Change recorded; view not refreshed");
  expectDirectlyBelowTitle(stale);
  expect(
    screen.getByText("The invitation email has been sent. It expires in seven days."),
  ).toBeInTheDocument();
  expect(screen.queryByText("Could not invite this member")).not.toBeInTheDocument();
  const latest = screen.getByRole("link", {
    name: /Open the latest organisation in another tab/,
  });
  expect(latest).toHaveAttribute("target", "_blank");
  // The way to recover comes straight after the message, outside its card.
  expect(stale.closest('[data-testid="page-state-message"]')).toContainElement(latest);
  expect(writes).toHaveLength(1);
});

it("requires a separate confirmation before revoking an invitation", async () => {
  const invitation = {
    id: "fictional-invitation",
    email: "fictional-invitee@example.org",
    created_at: "2026-11-13T10:00:00Z",
    expires_at: "2099-11-20T10:00:00Z",
    accepted_at: null,
    revoked_at: null,
  };
  const { actor, writes } = start("/organisations/riverbank", {
    detail: { ...organisation, invitations: [invitation] },
  });
  const revokeButton = await screen.findByRole("button", {
    name: `Revoke invitation to ${invitation.email}`,
  });
  expect(revokeButton).toHaveTextContent(/^Revoke$/);
  // Starts at the cell's left edge, under the "Action" heading, rather than
  // pushed to the right by a group.
  expect(revokeButton.closest("td")?.querySelector(".mantine-Group-root")).toBeNull();
  await actor.click(revokeButton);
  expect(writes).toHaveLength(0);
  await actor.click(await screen.findByRole("button", { name: "Keep invitation" }));
  expect(writes).toHaveLength(0);
  await actor.click(
    screen.getByRole("button", { name: `Revoke invitation to ${invitation.email}` }),
  );
  await actor.click(await screen.findByRole("button", { name: "Revoke invitation" }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]!.path).toBe(
    "/api/v1/organisations/riverbank/invitations/fictional-invitation/revoke/",
  );
});

it("says under the page's title that an invitation was revoked, without taking focus", async () => {
  const invitation = {
    id: "fictional-invitation",
    email: "fictional-invitee@example.org",
    created_at: "2026-11-13T10:00:00Z",
    expires_at: "2099-11-20T10:00:00Z",
    accepted_at: null,
    revoked_at: null,
  };
  // The reload still shows the invitation pending, with its Revoke button,
  // as a stale view would: the button the dialog hands focus back to.
  const { actor } = start("/organisations/riverbank", {
    detail: { ...organisation, invitations: [invitation] },
  });
  const revokeButton = await screen.findByRole("button", {
    name: `Revoke invitation to ${invitation.email}`,
  });

  await actor.click(revokeButton);
  await actor.click(await screen.findByRole("button", { name: "Revoke invitation" }));

  const revoked = (await screen.findByText("Invitation revoked")).closest<HTMLElement>(
    '[role="status"]',
  );
  if (!revoked) throw new Error("The revoke message is not a status message");
  expect(revoked).toHaveTextContent(
    `The invitation to ${invitation.email} can no longer be accepted. It does not remove an existing membership.`,
  );
  expectDirectlyBelowTitle(revoked);
  expect(screen.getAllByText("Invitation revoked")).toHaveLength(1);
  expect(screen.queryByText("Could not revoke invitation")).not.toBeInTheDocument();

  // A success is read out, not focused. Once the confirm dialog has closed,
  // focus goes back to the Revoke button that opened it, not to the message.
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: `Revoke invitation to ${invitation.email}` }),
    ).toHaveFocus(),
  );
  expect(revoked).not.toContainElement(document.activeElement as HTMLElement | null);
});

it("says a refused revoke under the title, with its reason beside the table too, and no revoked message", async () => {
  const invitation = {
    id: "fictional-invitation",
    email: "fictional-invitee@example.org",
    created_at: "2026-11-13T10:00:00Z",
    expires_at: "2099-11-20T10:00:00Z",
    accepted_at: null,
    revoked_at: null,
  };
  const { actor } = start("/organisations/riverbank", {
    detail: { ...organisation, invitations: [invitation] },
    write: () => json({ detail: "This invitation has already been accepted." }, 409),
  });

  await actor.click(
    await screen.findByRole("button", { name: `Revoke invitation to ${invitation.email}` }),
  );
  await actor.click(await screen.findByRole("button", { name: "Revoke invitation" }));

  expectDirectlyBelowTitle(await screen.findByText("Could not revoke invitation"));
  // The reason is said twice: in the card, and in red beside the table.
  expect(screen.getAllByText("This invitation has already been accepted.")).toHaveLength(2);
  expect(screen.queryByText("Invitation revoked")).not.toBeInTheDocument();
});

describe("adding an organisation", () => {
  const operator: User = { ...person, can_add_organisations: true };
  const added = {
    id: "meadow-lane",
    name: "Meadow Lane Fictional Surgery",
    administrator_email: "s.okafor@meadowlane.example.nhs.uk",
  };

  /** Opens the pop-up from the Organisations page, as the operator. */
  async function open(actor: ReturnType<typeof userEvent.setup>) {
    await actor.click(await screen.findByRole("button", { name: "Add organisation" }));

    return screen.findByRole("dialog", { name: "Add organisation" });
  }

  async function fill(actor: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
    await actor.type(
      within(dialog).getByRole("textbox", { name: /Organisation name/ }),
      added.name,
    );
    await actor.type(
      within(dialog).getByRole("textbox", { name: /Administrator's email/ }),
      added.administrator_email,
    );
  }

  it("opens a pop-up from the operator's Add organisation icon above the table", async () => {
    const { actor } = start("/organisations", { user: operator });

    // Above the table, beside its filter, and after the page's introduction.
    const button = await screen.findByRole("button", { name: "Add organisation" });
    // The icon shows at once; the filter only once the list has loaded.
    const filter = await screen.findByRole("button", { name: "Filter organisations" });
    const introduction = screen.getByText(/^These are your organisation memberships/);
    expect(
      button.compareDocumentPosition(filter) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      introduction.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const dialog = await open(actor);

    expect(
      within(dialog).getByText(
        "Add an organisation and invite its first administrator. It is activated when they accept. They can then invite members and appoint CSOs.",
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("textbox", { name: /Organisation name/ })).toHaveFocus();
    expect(
      screen.getByRole("heading", { level: 1, name: "Your organisations" }),
    ).toBeInTheDocument();
  });

  it("offers no button to anyone else, and says to ask the operator", async () => {
    start("/organisations", { orgList: [] });

    await screen.findByText(
      "You have no active organisation memberships. Accept an invitation from an organisation administrator, or ask the operator to add your organisation.",
    );

    expect(screen.queryByRole("button", { name: "Add organisation" })).not.toBeInTheDocument();
  });

  it("sends nothing from an empty form and shows each problem beside its field", async () => {
    const { actor, writes } = start("/organisations", { user: operator });
    const dialog = await open(actor);

    await actor.click(within(dialog).getByRole("button", { name: "Add organisation" }));

    expect(await within(dialog).findByTestId("form-status-narrow")).toHaveTextContent(
      "Please check the highlighted fields. 2 fields need attention.",
    );
    expect(within(dialog).getByText("Enter the organisation's name")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Enter the email address of its first administrator"),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("shows a refused name beside its field and keeps the entries", async () => {
    const { actor, writes } = start("/organisations", {
      user: operator,
      write: () =>
        json({ name: [`Another organisation is already called ${added.name}.`] }, 400),
    });
    const dialog = await open(actor);
    await fill(actor, dialog);

    await actor.click(within(dialog).getByRole("button", { name: "Add organisation" }));

    const field = within(dialog).getByRole("textbox", { name: /Organisation name/ });
    await waitFor(() =>
      expect(field).toHaveAccessibleDescription(
        expect.stringContaining(`Another organisation is already called ${added.name}.`),
      ),
    );
    expect(field).toHaveValue(added.name);
    expect(within(dialog).getByRole("textbox", { name: /Administrator's email/ })).toHaveValue(
      added.administrator_email,
    );
    expect(writes[0]).toMatchObject({
      path: expect.stringMatching(/\/organisations\/$/),
      payload: { name: added.name, administrator_email: added.administrator_email },
    });
  });

  it("closes, and says below the title that the invitation was sent", async () => {
    const { actor } = start("/organisations", {
      user: operator,
      write: () => json({ ...added, invitation_sent: true }, 201),
    });
    const dialog = await open(actor);
    await fill(actor, dialog);

    await actor.click(within(dialog).getByRole("button", { name: "Add organisation" }));

    const done = await screen.findByText("Organisation added");
    expectDirectlyBelowTitle(done);
    expect(
      screen.getByText(
        `${added.name} was added and an invitation was sent to ${added.administrator_email}. It is activated when they accept.`,
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("says in the pop-up when the invitation was not sent", async () => {
    const { actor } = start("/organisations", {
      user: operator,
      write: () => json({ ...added, invitation_sent: false }, 201),
    });
    const dialog = await open(actor);
    await fill(actor, dialog);

    await actor.click(within(dialog).getByRole("button", { name: "Add organisation" }));

    expect(
      await within(dialog).findByText("Organisation added, invitation not sent"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        `${added.name} was added, but the invitation email could not be sent. Send it again from the organisation's page.`,
      ),
    ).toBeInTheDocument();

    await actor.click(within(dialog).getByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("an administrator invitation", () => {
  const preview = () =>
    json({
      ...invitationPreview,
      organisation_name: "Meadow Lane Fictional Surgery",
      inviter_name: "Olu Adeyemi",
      as_administrator: true,
    });

  it("says it makes the person administrator, and what that grants", async () => {
    start("/organisations/invitations/fictional-invitation#fictional-secret-token", {
      preview,
    });

    expect(
      await screen.findByText(
        /^Olu Adeyemi has invited you to be the administrator of Meadow Lane Fictional Surgery\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Being its administrator lets you invite members and appoint CSOs. It is not a CSO appointment and gives no access to safety evidence.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/has invited you to join/)).not.toBeInTheDocument();
  });

  it("tells someone signed out to come back to this link, since confirming an email does not show it", async () => {
    start("/organisations/invitations/fictional-invitation#fictional-secret-token", {
      preview,
      signedOut: true,
    });

    expect(
      await screen.findByText(
        "Then reopen this invitation link from your email to review and accept being the administrator of Meadow Lane Fictional Surgery. Signing in or creating an account does not accept the invitation.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/If you are new to Turva/)).not.toBeInTheDocument();
  });

  it("says the person is now its administrator once accepted", async () => {
    const { actor } = start(
      "/organisations/invitations/fictional-invitation#fictional-secret-token",
      { preview },
    );

    await actor.click(await screen.findByRole("button", { name: "Accept invitation" }));

    expect(
      await screen.findByText(
        "You are now the administrator of Meadow Lane Fictional Surgery.",
      ),
    ).toBeInTheDocument();
  });

  it("leaves a member invitation worded as before", async () => {
    start("/organisations/invitations/fictional-invitation#fictional-secret-token");

    expect(
      await screen.findByText(/^Grace Okafor has invited you to join Fictional Riverbank/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Joining this organisation grants membership only, not a CSO appointment or access to safety evidence.",
      ),
    ).toBeInTheDocument();
  });
});

describe("the operator's organisations not activated yet", () => {
  const operator: User = { ...person, can_add_organisations: true };
  const sent = {
    id: "admin-invitation",
    email: "s.okafor@meadowlane.example.nhs.uk",
    created_at: "2026-12-23T10:00:00Z",
    expires_at: "2026-12-30T10:00:00Z",
    state: "outstanding" as const,
  };
  const waiting: NotActivatedOrganisation = {
    ...notActivated,
    id: "riverbank",
    administrator_invitation: sent,
  };

  it("lists each with a Not activated badge, Operator as the role, and a Status filter", async () => {
    const { actor } = start("/organisations", {
      user: operator,
      orgList: [organisation, { ...notActivated, standards: ["DCB0160"] }],
    });

    const row = await rowOf(notActivated.name);

    expect(within(row).getByText("Not activated")).toBeInTheDocument();
    expect(row).toHaveTextContent("Operator");
    expect(row).toHaveTextContent("No CSO appointment");
    expect(within(await rowOf(organisation.name)).getByText("Active")).toHaveClass(
      "mantine-Badge-label",
    );
    expect(screen.getByRole("columnheader", { name: /Status/ })).toBeInTheDocument();
    await actor.click(screen.getByRole("button", { name: "Filter organisations" }));
    await actor.click(screen.getByLabelText("Filter organisations", { selector: "input" }));
    await actor.click(await screen.findByRole("option", { name: "Not activated" }));

    expect(screen.getByText(notActivated.name)).toBeInTheDocument();
    expect(screen.queryByText(organisation.name)).not.toBeInTheDocument();
  });

  it.each([
    ["outstanding", "It expires on 30 December 2026."],
    ["expired", "It expired on 30 December 2026."],
    ["withdrawn", "It was withdrawn."],
  ] as const)("says where a %s invitation stands", async (state, words) => {
    start("/organisations/riverbank", {
      user: operator,
      detail: { ...waiting, administrator_invitation: { ...sent, state } },
    });

    expect(
      await screen.findByText(
        `An invitation was sent to ${sent.email} on 23 December 2026. ${words}`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: notActivated.name }),
    ).toBeInTheDocument();
    expect(screen.getByText("Not activated")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Withdraw invitation" }) !== null).toBe(
      state === "outstanding",
    );
  });

  it("puts each action on a card of its own, two by two, with withdrawing in red", async () => {
    start("/organisations/riverbank", { user: operator, detail: waiting });

    const titles = ["Send again", "Send to a different email", "Withdraw invitation", "Rename"];
    for (const title of titles) {
      expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    }
    expect(
      screen.getByText(
        `Send the invitation to ${sent.email} again. The earlier link stops working.`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `The invitation to ${sent.email} stops working. The organisation stays, not activated.`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Withdraw invitation" }).getAttribute("style"),
    ).toContain("var(--alert-color)");
  });

  it("offers only a different email and Rename when no invitation has been sent", async () => {
    start("/organisations/riverbank", {
      user: operator,
      detail: { ...waiting, administrator_invitation: null },
    });

    expect(
      await screen.findByRole("button", { name: "Send to a different email" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rename" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send again" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Withdraw invitation" }),
    ).not.toBeInTheDocument();
  });

  it("sends the invitation again to the same email and says so below the title", async () => {
    const { actor, writes } = start("/organisations/riverbank", {
      user: operator,
      detail: waiting,
      write: () => json({ administrator_invitation: sent, email_sent: true }, 201),
    });

    await actor.click(await screen.findByRole("button", { name: "Send again" }));

    const done = await screen.findByText("Invitation sent again");
    expectDirectlyBelowTitle(done);
    expect(writes[0]).toMatchObject({
      path: expect.stringMatching(/\/organisations\/riverbank\/administrator-invitation\/$/),
      payload: { email: sent.email },
    });
  });

  it("says beside Send again why it was refused", async () => {
    const { actor } = start("/organisations/riverbank", {
      user: operator,
      detail: waiting,
      write: () =>
        json({ detail: "This address was invited within the last ten minutes." }, 409),
    });

    await actor.click(await screen.findByRole("button", { name: "Send again" }));

    expect(
      await screen.findByText("This address was invited within the last ten minutes."),
    ).toBeInTheDocument();
  });

  it("sends to a different email from its pop-up", async () => {
    const other = "other@meadowlane.example.nhs.uk";
    const { actor, writes } = start("/organisations/riverbank", {
      user: operator,
      detail: waiting,
      write: () =>
        json({ administrator_invitation: { ...sent, email: other }, email_sent: true }, 201),
    });

    await actor.click(await screen.findByRole("button", { name: "Send to a different email" }));
    const dialog = await screen.findByRole("dialog", { name: "Send to a different email" });
    await actor.type(
      within(dialog).getByRole("textbox", { name: /Administrator's email/ }),
      other,
    );
    await actor.click(within(dialog).getByRole("button", { name: "Send invitation" }));

    expect(await within(dialog).findByText("Invitation sent")).toBeInTheDocument();
    expect(writes[0]!.payload).toEqual({ email: other });
  });

  it("withdraws the invitation after its pop-up confirms", async () => {
    const { actor, writes } = start("/organisations/riverbank", {
      user: operator,
      detail: waiting,
      write: () => json({ administrator_invitation: { ...sent, state: "withdrawn" } }),
    });

    await actor.click(await screen.findByRole("button", { name: "Withdraw invitation" }));
    const dialog = await screen.findByRole("dialog", { name: "Withdraw this invitation?" });
    expect(writes).toHaveLength(0);
    await actor.click(within(dialog).getByRole("button", { name: "Withdraw invitation" }));

    expect(await within(dialog).findByText("Invitation withdrawn")).toBeInTheDocument();
    expect(writes[0]!.path).toMatch(/\/administrator-invitation\/withdraw\/$/);
  });

  it("reloads when the organisation was activated meanwhile, and is then not found", async () => {
    let activated = false;
    const { actor, fetcher } = start("/organisations/riverbank", {
      user: operator,
      detail: waiting,
      write: () => {
        activated = true;
        return json(
          {
            detail: "This organisation is activated, so its administrators invite people now.",
          },
          409,
        );
      },
    });
    const reads = () =>
      fetcher.mock.calls.filter(([url]) => String(url).endsWith("/organisations/riverbank/"))
        .length;

    await actor.click(await screen.findByRole("button", { name: "Send again" }));

    await waitFor(() => expect(activated).toBe(true));
    await waitFor(() => expect(reads()).toBe(2));
  });
});

describe("renaming an organisation", () => {
  const operator: User = { ...person, can_add_organisations: true };
  const renamed = "Fictional Riverside Federation";
  const waiting: NotActivatedOrganisation = { ...notActivated, id: "riverbank" };

  /** The operator, on the page of an organisation not activated yet. */
  function startWaiting(write?: (path: string, payload: Record<string, unknown>) => Response) {
    return start("/organisations/riverbank", { user: operator, detail: waiting, write });
  }

  it("offers no Rename to an administrator of an activated organisation", async () => {
    start("/organisations/riverbank");

    await screen.findByRole("heading", { level: 1, name: organisation.name });
    expect(screen.queryByRole("button", { name: "Rename" })).not.toBeInTheDocument();
  });

  it("offers no Rename to a member who is not an administrator", async () => {
    start("/organisations/riverbank", {
      detail: { ...organisation, membership: { ...self, is_administrator: false } },
    });

    await screen.findByRole("heading", { level: 1, name: organisation.name });
    expect(screen.queryByRole("button", { name: "Rename" })).not.toBeInTheDocument();
  });

  it("offers Rename to the operator before it is activated, on a card of its own", async () => {
    startWaiting();

    const button = await screen.findByRole("button", { name: "Rename" });
    expect(
      screen.getByText(
        "Change the organisation's name. It cannot be renamed once it is activated.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rename" })).toBeInTheDocument();
    expect(button).toBeInTheDocument();
  });

  it("sends the name it opened with, then shows the new name below the title", async () => {
    const { actor, writes } = startWaiting((_path, payload) =>
      json({ id: waiting.id, name: String(payload.name) }),
    );
    await actor.click(await screen.findByRole("button", { name: "Rename" }));
    const dialog = await screen.findByRole("dialog", { name: "Rename organisation" });
    expect(
      within(dialog).getByText("An organisation cannot be renamed once it is activated."),
    ).toBeInTheDocument();
    const field = within(dialog).getByRole("textbox", { name: /Organisation name/ });
    expect(field).toHaveValue(waiting.name);
    await actor.clear(field);
    await actor.type(field, renamed);
    await actor.click(within(dialog).getByRole("button", { name: "Rename" }));

    const done = await screen.findByText("Organisation renamed");
    expectDirectlyBelowTitle(done);
    expect(writes[0]).toMatchObject({
      path: expect.stringMatching(/\/organisations\/riverbank\/name\/$/),
      method: "PUT",
      payload: { expected: waiting.name, name: renamed },
    });
    expect(screen.getByText(`It is now called ${renamed}.`)).toBeInTheDocument();
  });

  it("keeps the draft and says to reload when it was renamed since", async () => {
    const { actor } = startWaiting(() =>
      json(
        {
          detail:
            "This organisation was renamed after you opened it. Reload before renaming it.",
        },
        409,
      ),
    );

    await actor.click(await screen.findByRole("button", { name: "Rename" }));
    const dialog = await screen.findByRole("dialog", { name: "Rename organisation" });
    const field = within(dialog).getByRole("textbox", { name: /Organisation name/ });
    await actor.clear(field);
    await actor.type(field, renamed);
    await actor.click(within(dialog).getByRole("button", { name: "Rename" }));

    expect(
      await within(dialog).findByText(
        /This organisation was renamed after you opened it\. Reload before renaming it\./,
      ),
    ).toBeInTheDocument();
    expect(field).toHaveValue(renamed);
  });
});

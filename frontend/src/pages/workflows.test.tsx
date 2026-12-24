import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { App } from "../App";
import type { OrganisationSummary, User } from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import { cssVariablesResolver, theme } from "../theme";

const person: User = {
  id: "demo-user",
  email: "a.patel@riverbank.example.nhs.uk",
  first_name: "Anita",
  last_name: "Patel",
  full_name: "Anita Patel",
  organisation: "Riverbank Health Federation",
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

/** One organisation the person may create files in, and one they may not. */
function membership(organisation: string, eligible: boolean): OrganisationSummary {
  return {
    id: `${organisation}-id`,
    name: organisation,
    standards: ["DCB0160", "DCB0129"],
    activated: true,
    membership: {
      id: `${organisation}-membership`,
      user_id: person.id,
      name: person.full_name,
      email: person.email,
      active: true,
      is_administrator: !eligible,
      is_cso: eligible,
      eligible_cso: eligible,
      appointment_id: eligible ? `${organisation}-appointment` : null,
      profile_declared: true,
      revision: 1,
    },
  };
}

const ORGANISATIONS = [
  membership("Riverbank Health Federation", true),
  membership("Hillside Fictional Practice", false),
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function start(
  path: string,
  mutate: (url: string, init: RequestInit) => Promise<Response>,
  who: User = person,
) {
  const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (init.method !== "GET") return mutate(url, init);
    if (url.endsWith("/auth/session/")) return json({ user: who, authenticated: true });
    // The person's organisations, which choose the files they may create in and the guides they see.
    if (url.endsWith("/organisations/")) return json(ORGANISATIONS);
    if (url.endsWith("/profile/options/"))
      return json({
        regulators: [{ value: "GMC", label: "General Medical Council (GMC)" }],
        cso_criteria:
          "I hold current professional registration, have been trained in clinical risk management, am organisationally independent, and have authority to influence or halt deployment.",
      });
    if (url.endsWith("/safety-files/new-file/"))
      return json({
        safety_file: {
          name: "Demo deployment",
          standard_display: "DCB0160",
          organisation: person.organisation,
        },
        repository_missing: false,
        hazards: [],
        history: [],
      });
    throw new Error(`Unexpected request: ${url}`);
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
    { initialEntries: [path] },
  );
  render(
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
      <RouterProvider router={router} />
    </MantineProvider>,
  );
  return { fetcher, actor: userEvent.setup() };
}

describe("profile editing", () => {
  it("steps through identity, registration and declaration, then saves every field", async () => {
    const writes: Record<string, unknown>[] = [];
    const { actor } = start("/settings/profile", async (_, init) => {
      writes.push(JSON.parse(String(init.body)));
      return json(person);
    });

    const job = await screen.findByRole("textbox", { name: "Job role" });
    expect(screen.queryByRole("button", { name: "Save profile" })).not.toBeInTheDocument();
    await actor.clear(job);
    await actor.type(job, "Lead CSO");
    await actor.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText(/Not verified by Turva/)).toBeInTheDocument();
    await actor.click(screen.getByRole("button", { name: "Next" }));

    expect(
      await screen.findByRole("checkbox", {
        name: "I meet the criteria for a Clinical Safety Officer",
      }),
    ).toBeChecked();
    expect(writes).toHaveLength(0);
    await actor.click(screen.getByRole("button", { name: "Save profile" }));

    // Back on Settings, as Cancel goes, saying there what was saved.
    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    const saved = await screen.findByRole("status");
    expect(saved).toHaveTextContent("Profile saved");
    expect(saved).toHaveTextContent(
      "Your details have been saved. A CSO declaration is self-declared; Turva does not confer the role or check the public register.",
    );
    expectDirectlyBelowTitle(saved);
    expect(screen.getAllByText("Profile saved")).toHaveLength(1);
    expect(screen.queryByRole("heading", { level: 1, name: "Your profile" })).toBeNull();

    expect(writes).toEqual([
      expect.objectContaining({
        job_role: "Lead CSO",
        professional_regulator: "GMC",
        registration_number: "7654321",
        is_cso: true,
        confirm_cso_criteria: true,
      }),
    ]);
  });

  it("sends nothing when no detail changed, and says nothing was saved under the title", async () => {
    const writes: Record<string, unknown>[] = [];
    const { actor } = start("/settings/profile", async (_, init) => {
      writes.push(JSON.parse(String(init.body)));
      return json(person);
    });

    await actor.click(await screen.findByRole("button", { name: "Next" }));
    await actor.click(await screen.findByRole("button", { name: "Next" }));
    await actor.click(await screen.findByRole("button", { name: "Save profile" }));

    const nothing = await screen.findByRole("alert");
    expect(nothing).toHaveTextContent("Nothing saved");
    expect(nothing).toHaveTextContent("No detail was changed, so there was nothing to save.");
    expectDirectlyBelowTitle(nothing);
    expect(nothing).toHaveFocus();
    expect(writes).toHaveLength(0);
    // It stays on the profile: nothing was saved to go back and report.
    expect(screen.getByRole("heading", { level: 1, name: "Your profile" })).toBeVisible();
  });

  it("stays on Identity while a required name is missing", async () => {
    const { actor } = start("/settings/profile", async () => json(person));

    await actor.clear(await screen.findByRole("textbox", { name: "First name" }));
    await actor.click(screen.getByRole("button", { name: "Next" }));

    expect(await screen.findByText("Enter your first name")).toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: "Registration number" }),
    ).not.toBeInTheDocument();
  });

  it("opens the step a refused field is on, keeping the draft beside the message", async () => {
    const { actor } = start("/settings/profile", async () =>
      json({ registration_number: ["That registration cannot be recorded."] }, 400),
    );

    await actor.click(await screen.findByRole("button", { name: "Next" }));
    const number = await screen.findByRole("textbox", { name: "Registration number" });
    await actor.clear(number);
    await actor.type(number, "new-number");
    await actor.click(screen.getByRole("button", { name: "Next" }));
    await actor.click(await screen.findByRole("button", { name: "Save profile" }));
    expectDirectlyBelowTitle(await screen.findByRole("alert"));

    const reopened = await screen.findByRole("textbox", { name: "Registration number" });
    expect(reopened).toHaveValue("new-number");
    await waitFor(() => expect(reopened).toHaveAttribute("aria-invalid", "true"));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    // A refused save stays on the profile, with the draft kept.
    expect(screen.getByRole("heading", { level: 1, name: "Your profile" })).toBeVisible();
  });

  it("goes back to Settings from Cancel on the first step", async () => {
    const { actor } = start("/settings/profile", async () => json(person));

    await actor.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
  });

  it("sends the profile's old address to its new one", async () => {
    start("/profile", async () => json(person));

    expect(await screen.findByRole("heading", { name: "Your profile" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Your profile" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

describe("settings", () => {
  it("offers Your profile and Dark mode as cards", async () => {
    start("/settings", async () => json(person));

    expect(await screen.findByRole("heading", { name: "Your profile" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Dark mode" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit your profile" })).toHaveAttribute(
      "href",
      "/settings/profile",
    );
  });

  it("opens the profile's first step from its card", async () => {
    const { actor } = start("/settings", async () => json(person));

    await actor.click(await screen.findByRole("link", { name: "Edit your profile" }));

    expect(await screen.findByRole("textbox", { name: "First name" })).toBeInTheDocument();
  });

  it("switches to dark mode and back, showing which is on", async () => {
    const { actor } = start("/settings", async () => json(person));

    const toggle = await screen.findByRole("switch", { name: "Dark mode" });
    expect(toggle).not.toBeChecked();

    await actor.click(toggle);
    await waitFor(() =>
      expect(document.documentElement).toHaveAttribute("data-mantine-color-scheme", "dark"),
    );
    expect(screen.getByRole("switch", { name: "Dark mode" })).toBeChecked();

    await actor.click(screen.getByRole("switch", { name: "Dark mode" }));
    await waitFor(() =>
      expect(document.documentElement).toHaveAttribute("data-mantine-color-scheme", "light"),
    );
  });
});

describe("withdrawing the CSO declaration", () => {
  it("hides the criteria and sends is_cso false, with the regulator kept", async () => {
    const writes: Record<string, unknown>[] = [];
    const { actor } = start("/settings/profile", async (_, init) => {
      writes.push(JSON.parse(String(init.body)));
      return json({ ...person, is_cso: false, cso_declared_at: null });
    });

    await actor.click(await screen.findByRole("button", { name: /Declaration/ }));
    const role = await screen.findByRole("checkbox", {
      name: "I act as a Clinical Safety Officer",
    });
    await actor.click(role);

    expect(
      screen.queryByRole("checkbox", {
        name: "I meet the criteria for a Clinical Safety Officer",
      }),
    ).not.toBeInTheDocument();

    await actor.click(screen.getByRole("button", { name: "Save profile" }));
    await screen.findByRole("status");

    expect(writes).toEqual([
      expect.objectContaining({ is_cso: false, professional_regulator: "GMC" }),
    ]);
  });
});

/** Choose the one organisation the person may create files in. */
async function chooseOrganisation(actor: ReturnType<typeof userEvent.setup>) {
  const organisation = await screen.findByRole("combobox", { name: "Organisation" });

  await waitFor(() => expect(organisation).toBeEnabled());
  await actor.click(organisation);
  await actor.click(await screen.findByRole("option", { name: "Riverbank Health Federation" }));
}

/** Give the reason for the new file's team decision. */
async function giveReason(actor: ReturnType<typeof userEvent.setup>) {
  await actor.type(
    screen.getByRole("textbox", { name: "Reason for this team decision" }),
    "The deploying organisation's CSO is accountable.",
  );
}

describe("safety file creation", () => {
  it("shows the not-found page to a person with no CSO appointment", async () => {
    start("/safety-files/new", async () => json({}, 201), {
      ...person,
      can_create_safety_file: false,
    });

    expect(await screen.findByText("That page does not exist.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "System name" })).not.toBeInTheDocument();
  });

  it("cancels with a button beside the create button, back to the list", async () => {
    const writes: unknown[] = [];
    const { actor } = start("/safety-files/new", async (_, init) => {
      writes.push(init.body);
      return json({}, 201);
    });
    const create = await screen.findByRole("button", { name: "Create safety file" });
    const cancel = screen.getByRole("button", { name: "Cancel" });

    expect(create.parentElement).toBe(cancel.parentElement);
    expect(screen.queryByRole("link", { name: /Cancel and return/ })).not.toBeInTheDocument();

    await actor.click(cancel);

    expect(
      await screen.findByRole("heading", { name: "Your safety files" }),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("says whose name the file is recorded in, as a quiet note with a button to check the profile", async () => {
    start("/safety-files/new", async () => json({}, 201));

    const note = (
      await screen.findByText(`Recorded in your name: ${person.full_name}`)
    ).closest<HTMLElement>('[data-testid="guidance-note"]');
    if (!note) throw new Error("The recorded name is not in a guidance note");
    // A link drawn as an outline button, so it can open in a new tab and
    // "Create safety file" keeps the filled one.
    const check = within(note).getByRole("link", { name: "Check your profile" });
    expect(check).toHaveAttribute("href", "/settings/profile");
    expect(check).toHaveAttribute("data-variant", "outline");
    expect(
      screen.queryByRole("link", { name: "Check your profile and CSO declaration" }),
    ).not.toBeInTheDocument();
  });

  it("links the create page to its guide, which opens beneath Guides", async () => {
    const { actor } = start("/safety-files/new", async () => json({}, 201));

    const link = await screen.findByRole("link", { name: "Guide: create a safety file" });
    expect(link).toHaveAttribute("href", "/guides/create-a-safety-file");

    await actor.click(link);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Create a safety file" }),
    ).toBeVisible();
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    expect(
      within(navigation).getByRole("link", { name: "Create a safety file" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("lists the guides at /guides", async () => {
    start("/guides", async () => json({}));

    expect(await screen.findByRole("heading", { level: 1, name: "Guides" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Read the guide" })).toHaveAttribute(
      "href",
      "/guides/create-a-safety-file",
    );
  });

  it("names the page Create beneath Safety files in the side bar", async () => {
    start("/safety-files/new", async () => json({}, 201));

    const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
    const create = await within(navigation).findByRole("link", { name: "Create" });

    expect(
      within(navigation)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Safety files", "Create", "Settings", "Guides", "Organisations"]);
    expect(create).toHaveAttribute("href", "/safety-files/new");
    expect(create).toHaveAttribute("aria-current", "page");
    expect(within(navigation).getByRole("link", { name: "Safety files" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("offers only the organisations with a CSO appointment, with nothing chosen", async () => {
    const { actor } = start("/safety-files/new", async () => json({}, 201));
    const organisation = await screen.findByRole("combobox", { name: "Organisation" });

    // Nothing typed: the profile's organisation is not copied in.
    expect(organisation).toHaveValue("");
    await waitFor(() => expect(organisation).toBeEnabled());
    await actor.click(organisation);

    expect(
      await screen.findByRole("option", { name: "Riverbank Health Federation" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "Hillside Fictional Practice" }),
    ).not.toBeInTheDocument();
  });

  it("will not send the form until an organisation is chosen", async () => {
    const writes: unknown[] = [];
    const { actor } = start("/safety-files/new", async (_, init) => {
      writes.push(init.body);
      return json({ slug: "new-file" }, 201);
    });
    await actor.type(await screen.findByRole("textbox", { name: "System name" }), "Demo");
    await actor.type(
      screen.getByRole("textbox", { name: "Intended use" }),
      "Fictional remote monitoring.",
    );
    const organisation = screen.getByRole("combobox", { name: "Organisation" });
    await waitFor(() => expect(organisation).toBeEnabled());

    // The button can be pressed, but the form sends nothing and says why.
    await actor.click(screen.getByRole("button", { name: "Create safety file" }));
    expect(await screen.findByText("Please check the highlighted fields")).toBeInTheDocument();
    expect(screen.getByText("Choose the organisation")).toBeInTheDocument();

    await chooseOrganisation(actor);
    expect(screen.queryByText("Choose the organisation")).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("says so when the session is out of date and no organisation can be chosen", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/session/")) return json({ user: person, authenticated: true });
      if (url.endsWith("/organisations/"))
        return json([membership("Hillside Fictional Practice", false)]);
      throw new Error(`Unexpected request: ${url}`);
    });
    start("/safety-files/new", async () => json({}));
    vi.stubGlobal("fetch", fetcher);

    expect(
      await screen.findByText(
        "You do not hold a current CSO appointment in any organisation, so you cannot create a safety file. Reload the page.",
      ),
    ).toBeInTheDocument();
  });

  it("drops the create button once the session says the appointment has ended", async () => {
    const { actor } = start("/safety-files/new", async () => json({}));
    const cancel = await screen.findByRole("button", { name: "Cancel" });
    // The appointment is withdrawn while the form is open. The app read the
    // session when it loaded, so only a fresh read can say so.
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/session/"))
        return json({
          user: { ...person, can_create_safety_file: false },
          authenticated: true,
        });
      if (url.endsWith("/safety-files/")) return json([]);
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetcher);

    await actor.click(cancel);

    expect(await screen.findByText("No safety files yet")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Create safety file" }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("heading", { name: "You have no safety files yet" }),
    ).not.toBeInTheDocument();
    expect(fetcher.mock.calls.some(([url]) => url.endsWith("/auth/session/"))).toBe(true);
  });

  it("says beside the field when the organisations cannot be loaded", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith("/auth/session/")) return json({ user: person, authenticated: true });
      if (url.endsWith("/organisations/"))
        return json({ detail: "Turva is unavailable." }, 503);
      throw new Error(`Unexpected request: ${url}`);
    });
    start("/safety-files/new", async () => json({}));
    vi.stubGlobal("fetch", fetcher);

    expect(
      await screen.findByText(
        /Could not load your organisations\. .*Reload the page to try again\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Organisation" })).toBeDisabled();
  });

  it("sends the chosen organisation, waits for a successful save, then opens the file", async () => {
    const writes: Record<string, unknown>[] = [];
    const { actor } = start("/safety-files/new", async (_, init) => {
      writes.push(JSON.parse(String(init.body)));
      return json({ slug: "new-file", organisation: "Riverbank Health Federation" }, 201);
    });
    await chooseOrganisation(actor);
    await giveReason(actor);
    await actor.type(screen.getByRole("textbox", { name: "System name" }), "Demo deployment");
    await actor.type(
      screen.getByRole("textbox", { name: "Intended use" }),
      "Fictional remote monitoring.",
    );
    await actor.click(screen.getByRole("button", { name: "Create safety file" }));
    await screen.findByRole("heading", { level: 1, name: "Demo deployment" });
    // The new file's page says it was created, directly below its title.
    const created = (await screen.findByText("Safety file created")).closest<HTMLElement>(
      '[role="status"]',
    );
    if (!created) throw new Error("The created message is not a status message");
    // In the words the team page uses when it adopts a file.
    expect(created).toHaveTextContent(
      "Demo deployment is created in Riverbank Health Federation, with Anita Patel as its accountable CSO.",
    );
    expectDirectlyBelowTitle(created);
    expect(writes).toEqual([
      {
        name: "Demo deployment",
        standard: "DCB0160",
        organisation_id: "Riverbank Health Federation-id",
        intended_use: "Fictional remote monitoring.",
        // The appointment the form showed, so a changed one is refused.
        expected_appointment: "Riverbank Health Federation-appointment",
        reason: "The deploying organisation's CSO is accountable.",
      },
    ]);
    // The new file opens on its overview, which counts no hazards yet.
    expect(
      await screen.findByText("0 hazards, 0 open, 0 blocking go-live."),
    ).toBeInTheDocument();
  });

  it("says the file becomes theirs for good and asks why, before it is sent", async () => {
    const writes: unknown[] = [];
    const { actor } = start("/safety-files/new", async (_, init) => {
      writes.push(init.body);
      return json({}, 201);
    });
    await chooseOrganisation(actor);
    await actor.type(screen.getByRole("textbox", { name: "System name" }), "Demo");
    await actor.type(
      screen.getByRole("textbox", { name: "Intended use" }),
      "Fictional remote monitoring.",
    );

    expect(
      screen.getByText(
        "Turva does not move a safety file between organisations. You become its accountable CSO, and can add colleagues on its clinical safety team page.",
      ),
    ).toBeInTheDocument();
    await actor.click(screen.getByRole("textbox", { name: "Reason for this team decision" }));
    await actor.tab();
    expect(await screen.findByText("Give a reason for this team decision")).toBeInTheDocument();
    await actor.click(screen.getByRole("button", { name: "Create safety file" }));
    expect(await screen.findByText("Please check the highlighted fields")).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it("keeps the draft when the appointment changed after the form opened", async () => {
    const { actor } = start("/safety-files/new", async () =>
      json(
        {
          detail:
            "Your CSO appointment in this organisation changed after this form opened. Nothing was saved. Reload the page to see your organisations.",
        },
        409,
      ),
    );
    const name = await screen.findByRole("textbox", { name: "System name" });
    await chooseOrganisation(actor);
    await giveReason(actor);
    await actor.type(name, "My draft");
    await actor.type(
      screen.getByRole("textbox", { name: "Intended use" }),
      "Fictional remote monitoring.",
    );
    await actor.click(screen.getByRole("button", { name: "Create safety file" }));

    const refused = await screen.findByRole("alert");
    expectDirectlyBelowTitle(refused);
    expect(refused).toHaveTextContent(/changed after this form opened\. Nothing was saved\./);
    expect(name).toHaveValue("My draft");
  });

  it("retains entries after a storage failure and allows retry", async () => {
    let attempts = 0;
    const { actor } = start("/safety-files/new", async () => {
      attempts++;
      return json({ detail: "Storage is unavailable. Try again." }, 503);
    });
    const name = await screen.findByRole("textbox", { name: "System name" });
    await chooseOrganisation(actor);
    await giveReason(actor);
    await actor.type(name, "My draft");
    // Every required field, so the form sends and the server refuses it.
    await actor.type(
      screen.getByRole("textbox", { name: "Intended use" }),
      "Fictional remote monitoring.",
    );
    await actor.click(screen.getByRole("button", { name: "Create safety file" }));
    expectDirectlyBelowTitle(await screen.findByRole("alert"));
    expect(name).toHaveValue("My draft");
    await actor.click(screen.getByRole("button", { name: "Create safety file" }));
    await waitFor(() => expect(attempts).toBe(2));
  });

  it("warns that the manufacture template is not implemented", async () => {
    const { actor } = start("/safety-files/new", async () => json({}));
    // The catalogue's select is a combobox: open it, then choose.
    await actor.click(await screen.findByRole("combobox", { name: "Standard" }));
    await actor.click(
      await screen.findByRole("option", {
        name: "DCB0129 - manufacturing a system (template not yet available)",
      }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("This is not a DCB0129 document set");
    // A guidance note, not a filled warning card.
    expect(within(screen.getByRole("alert")).getByTestId("guidance-note")).toBeInTheDocument();
  });
});

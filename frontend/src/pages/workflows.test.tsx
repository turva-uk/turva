import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { App } from "../App";
import type { User } from "../api/types";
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
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function start(path: string, mutate: (url: string, init: RequestInit) => Promise<Response>) {
  const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (init.method !== "GET") return mutate(url, init);
    if (url.endsWith("/auth/session/")) return json({ user: person, authenticated: true });
    // The person's organisations, which choose the guides they see.
    if (url.endsWith("/organisations/"))
      return json([{ id: "riverbank", name: "Riverbank", standards: ["DCB0160", "DCB0129"] }]);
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

describe("safety file creation", () => {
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

    expect(
      await screen.findByText(`Recorded in your name: ${person.full_name}`),
    ).toBeInTheDocument();
    const note = screen.getByTestId("guidance-note");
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

  it("prefills the organisation, waits for a successful save, then opens the file", async () => {
    const writes: Record<string, unknown>[] = [];
    const { actor } = start("/safety-files/new", async (_, init) => {
      writes.push(JSON.parse(String(init.body)));
      return json({ slug: "new-file" }, 201);
    });
    await screen.findByRole("textbox", { name: "System name" });
    expect(screen.getByRole("textbox", { name: "Organisation" })).toHaveValue(
      person.organisation,
    );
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
    expect(created).toHaveTextContent("Demo deployment is created.");
    expectDirectlyBelowTitle(created);
    expect(writes).toEqual([
      {
        name: "Demo deployment",
        standard: "DCB0160",
        organisation: person.organisation,
        intended_use: "Fictional remote monitoring.",
      },
    ]);
    // The new file opens on its overview, which counts no hazards yet.
    expect(
      await screen.findByText("0 hazards, 0 open, 0 blocking go-live."),
    ).toBeInTheDocument();
  });

  it("retains entries after a storage failure and allows retry", async () => {
    let attempts = 0;
    const { actor } = start("/safety-files/new", async () => {
      attempts++;
      return json({ detail: "Storage is unavailable. Try again." }, 503);
    });
    const name = await screen.findByRole("textbox", { name: "System name" });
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

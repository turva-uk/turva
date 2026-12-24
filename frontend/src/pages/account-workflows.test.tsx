import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { App } from "../App";
import type { User } from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { expectDirectlyBelowTitle, expectNoMessageCard } from "../test/test-utils";

const person: User = {
  id: "demo-user",
  email: "new@riverbank.example.nhs.uk",
  first_name: "Sarah",
  last_name: "Whitlock",
  full_name: "Sarah Whitlock",
  organisation: "Riverbank",
  job_role: "",
  professional_regulator: "",
  registration_number: "",
  professional_registration: "",
  registration_verified: false,
  is_cso: false,
  cso_declared_at: null,
  is_verified: false,
  is_staff: false,
  can_create_safety_file: true,
  can_add_organisations: false,
};
const password = "fictional-test-password-82";
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function start(
  path: string,
  initial: User | null = null,
  write?: (url: string, init: RequestInit) => Response | undefined,
  waiting: () => unknown[] = () => [],
) {
  let current = initial;
  const writes: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === "GET") {
        if (url.endsWith("/auth/session/"))
          return json({ authenticated: !!current, user: current });
        if (url.endsWith("/safety-files/")) return json([]);
        if (url.endsWith("/inbox/")) return json({ total: 0, sources: [] });
        if (url.endsWith("/invitations/waiting/")) return json({ invitations: waiting() });
        throw new Error(`Unexpected GET ${url}`);
      }
      writes.push(url);
      const answer = write?.(url, init);
      if (answer) return answer;
      if (url.endsWith("/auth/register/")) {
        current = person;
        return json(
          { authenticated: true, user: current, confirmation_email_sent: false },
          201,
        );
      }
      if (url.endsWith("/auth/verify/")) {
        current = { ...person, is_verified: true };
        return json({ detail: "Email confirmed.", invitations_waiting: waiting().length > 0 });
      }
      if (url.endsWith("/auth/verify/resend/"))
        return json({ detail: "Wait ten minutes before requesting another email." }, 429);
      if (url.endsWith("/auth/password-reset/"))
        return json(
          { detail: "If an active account exists, a password reset email will be sent." },
          202,
        );
      if (url.endsWith("/auth/password-reset/confirm/")) {
        current = null;
        return json({ detail: "Password changed." });
      }
      throw new Error(`Unexpected write ${url}`);
    }),
  );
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
    <MantineProvider>
      <RouterProvider router={router} />
    </MantineProvider>,
  );
  return { actor: userEvent.setup(), writes, router };
}

it("registers, preserves the new session and reports failed email delivery honestly", async () => {
  const { actor, writes } = start("/register");
  await actor.type(await screen.findByRole("textbox", { name: "Email address" }), person.email);
  await actor.type(screen.getByRole("textbox", { name: "First name" }), person.first_name);
  await actor.type(screen.getByRole("textbox", { name: "Last name" }), person.last_name);
  await actor.type(screen.getByLabelText(/^Password/, { selector: "input" }), password);
  await actor.type(screen.getByLabelText(/^Confirm password/, { selector: "input" }), password);
  await actor.click(screen.getByRole("button", { name: "Create account" }));
  await screen.findByRole("heading", { name: "Confirm your email address" });
  // A warning for somebody to act on later, read out politely: nothing on
  // the page failed for them to fix.
  expect(
    screen
      .getAllByRole("status")
      .some((status) =>
        status.textContent?.includes("Account created, but email delivery failed"),
      ),
  ).toBe(true);
  expectDirectlyBelowTitle(screen.getByText("Account created, but email delivery failed"));
  expect(writes).toHaveLength(1);
  await actor.click(screen.getByRole("button", { name: "Resend confirmation email" }));
  expect(
    await screen.findByText(/Wait ten minutes before requesting another email/),
  ).toBeInTheDocument();
  const alert = screen.getByRole("alert");
  expectDirectlyBelowTitle(alert);
  // One red line, focused, in place of a card, and the line about
  // registration's own email gives way to it.
  expect(alert).toHaveAttribute("data-testid", "mini-state-message");
  expect(alert).toHaveFocus();
  expect(
    screen.queryByText("Account created, but email delivery failed"),
  ).not.toBeInTheDocument();
  expectNoMessageCard();
});

it("says a resent confirmation email was sent in a line, in place of registration's", async () => {
  const { actor } = start("/register", null, (url) => {
    if (url.endsWith("/auth/register/")) {
      return json({ authenticated: true, user: person, confirmation_email_sent: true }, 201);
    }
    if (url.endsWith("/auth/verify/resend/")) {
      return json({ detail: "A new confirmation email is on its way." });
    }
    throw new Error(`Unexpected write ${url}`);
  });
  await actor.type(await screen.findByRole("textbox", { name: "Email address" }), person.email);
  await actor.type(screen.getByRole("textbox", { name: "First name" }), person.first_name);
  await actor.type(screen.getByRole("textbox", { name: "Last name" }), person.last_name);
  await actor.type(screen.getByLabelText(/^Password/, { selector: "input" }), password);
  await actor.type(screen.getByLabelText(/^Confirm password/, { selector: "input" }), password);
  await actor.click(screen.getByRole("button", { name: "Create account" }));
  await screen.findByRole("heading", { name: "Confirm your email address" });
  expect(screen.getByText("A confirmation email was sent")).toBeInTheDocument();

  await actor.click(screen.getByRole("button", { name: "Resend confirmation email" }));

  const sent = await screen.findByText("Email sent");
  const line = sent.closest("[data-testid='mini-state-message']");
  expect(line).toHaveAttribute("role", "status");
  expect(line).toHaveTextContent("A new confirmation email is on its way.");
  expect(screen.queryByText("A confirmation email was sent")).not.toBeInTheDocument();
  expect(screen.getAllByTestId("mini-state-message")).toHaveLength(1);
  expectNoMessageCard();
});

it("gates an unverified account before fetching safety evidence", async () => {
  start("/safety-files", person);
  await screen.findByRole("heading", { name: "Confirm your email address" });
  expect(
    vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/safety-files/")),
  ).toBe(false);
});

it("only confirms an email after an explicit action, not just opening the link", async () => {
  const { actor, writes } = start("/accounts/verify/demo-user/token/", person);
  const button = await screen.findByRole("button", { name: "Confirm email address" });
  expect(writes).toHaveLength(0);
  await actor.click(button);
  expect(
    await screen.findByRole("heading", { name: "Email address confirmed" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(
    "Your account can now open and create safety files.",
  );
  expect(writes).toEqual(["/api/v1/auth/verify/"]);
});

it.each([
  ["/verify-email", "Confirm your email address", "Sign in"],
  ["/register", "You are already signed in", "Create your account"],
])("signs out from %s with the page's own button", async (path, title, after) => {
  const { actor, writes, router } = start(path, person, (url) =>
    url.endsWith("/auth/logout/")
      ? json({ authenticated: false, user: null })
      : json({ detail: "Unexpected" }, 500),
  );
  const page = await screen.findByRole("main");
  await screen.findByRole("heading", { name: title });

  // The page's own button, not the side bar's.
  const pageButtons = within(page).getAllByRole("button", { name: "Sign out" });
  expect(pageButtons).toHaveLength(1);
  await actor.click(pageButtons[0]!);

  expect(await screen.findByRole("heading", { name: after })).toBeInTheDocument();
  expect(writes).toEqual(["/api/v1/auth/logout/"]);
  // Signing out on purpose keeps no page to return to after the next sign-in.
  expect(router.state.location.state).toBeFalsy();
});

it("shows the non-enumerating reset request response", async () => {
  const { actor } = start("/password-reset");
  await actor.type(
    await screen.findByRole("textbox", { name: "Email address" }),
    "unknown@example.org",
  );
  await actor.click(screen.getByRole("button", { name: "Request password reset" }));
  const status = await screen.findByRole("status");
  expect(status).toHaveTextContent("Request sent");
  expect(status).toHaveTextContent("If an active account exists");
  expect(status).toHaveAttribute("data-testid", "mini-state-message");
  expect(within(status).getByTestId("mini-state-message-title").style.border).toMatch(
    /solid var\(--success-text-color\)$/,
  );
  expectNoMessageCard();
});

it("checks matching passwords and completes a password reset without automatic login", async () => {
  const { actor, writes } = start("/accounts/password-reset/encoded-user/token/");
  await actor.type(
    await screen.findByLabelText(/^New password/, { selector: "input" }),
    password,
  );
  const confirm = screen.getByLabelText(/^Confirm new password/, { selector: "input" });
  await actor.type(confirm, "different");
  await actor.click(screen.getByRole("button", { name: "Change password" }));
  expect(writes).toHaveLength(0);
  expect(screen.getByText("The passwords do not match.")).toBeInTheDocument();
  await actor.clear(confirm);
  await actor.type(confirm, password);
  await actor.click(screen.getByRole("button", { name: "Change password" }));
  const status = await screen.findByRole("status");
  expect(status).toHaveTextContent("Password changed");
  expect(status).toHaveAttribute("data-testid", "mini-state-message");
  expect(within(status).getByTestId("mini-state-message-title").style.border).toMatch(
    /solid var\(--success-text-color\)$/,
  );
  expectNoMessageCard();
  expect(screen.getByRole("link", { name: "Sign in with your new password" })).toHaveAttribute(
    "href",
    "/login",
  );
});

it("says a used reset link in a red bordered line, keeping the new password typed", async () => {
  const { actor } = start("/accounts/password-reset/encoded-user/token/", null, () =>
    json({ non_field_errors: ["This reset link is invalid or has expired."] }, 400),
  );
  const first = await screen.findByLabelText(/^New password/, { selector: "input" });
  await actor.type(first, password);
  await actor.type(
    screen.getByLabelText(/^Confirm new password/, { selector: "input" }),
    password,
  );
  await actor.click(screen.getByRole("button", { name: "Change password" }));

  const alert = await screen.findByRole("alert");
  const title = within(alert).getByTestId("mini-state-message-title");
  expectDirectlyBelowTitle(alert);
  expect(title).toHaveTextContent(/^Could not change your password$/);
  expect(title.style.border).toMatch(/solid var\(--error-color\)$/);
  expect(alert).toHaveTextContent("Your entries have not been cleared.");
  expect(first).toHaveValue(password);
  expectNoMessageCard();
});

it("does not pretend to sign out when the server logout fails", async () => {
  const { actor } = start("/safety-files", { ...person, is_verified: true }, () =>
    json({ detail: "Network unavailable. Try again." }, 503),
  );
  await screen.findByRole("heading", { name: "Your safety files" });
  await actor.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("You have not been signed out");
  expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Sign in" })).not.toBeInTheDocument();
});

describe("signing in", () => {
  it("states Turva's intended use beside the form, outside the welcome panel", async () => {
    start("/login");

    const intendedUse = await screen.findByText(
      "Turva manages clinical safety evidence. It does not make clinical decisions and does not replace a Clinical Safety Officer.",
    );
    const panel = screen.getByTestId("welcome-panel");

    // The panel is hidden on a narrow screen, and this line must show at
    // every width, so it must never be inside the panel.
    expect(panel).not.toContainElement(intendedUse);
    expect(panel).toHaveClass("mantine-visible-from-md");
  });

  it("sends the email and password to the same endpoint, then opens the safety files", async () => {
    const bodies: unknown[] = [];
    const { actor } = start("/login", null, (url, init) => {
      bodies.push([url, JSON.parse(String(init.body))]);
      return json({ authenticated: true, user: { ...person, is_verified: true } });
    });

    await actor.type(
      await screen.findByRole("textbox", { name: "Email address" }),
      person.email,
    );
    await actor.type(screen.getByLabelText(/^Password/, { selector: "input" }), password);
    await actor.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByRole("heading", { name: /safety files/i });
    expect(bodies).toEqual([
      [expect.stringMatching(/\/auth\/login\/$/), { email: person.email, password }],
    ]);
  });

  it("shows a refused sign-in and keeps what was typed", async () => {
    const { actor } = start("/login", null, () =>
      json({ detail: "Unable to sign in with those details." }, 400),
    );

    const email = await screen.findByRole("textbox", { name: "Email address" });
    await actor.type(email, person.email);
    await actor.type(screen.getByLabelText(/^Password/, { selector: "input" }), password);
    await actor.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to sign in with those details.",
    );
    expect(email).toHaveValue(person.email);
  });
});

it("shows the server's message for a registration field under that field", async () => {
  const { actor } = start("/register", null, () =>
    json({ email: ["A user with that email address already exists."] }, 400),
  );

  await actor.type(await screen.findByRole("textbox", { name: "Email address" }), person.email);
  await actor.type(screen.getByRole("textbox", { name: "First name" }), person.first_name);
  await actor.type(screen.getByRole("textbox", { name: "Last name" }), person.last_name);
  await actor.type(screen.getByLabelText(/^Password/, { selector: "input" }), password);
  await actor.type(screen.getByLabelText(/^Confirm password/, { selector: "input" }), password);
  await actor.click(screen.getByRole("button", { name: "Create account" }));

  const email = screen.getByRole("textbox", { name: "Email address" });
  await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"));
  expect(
    screen.getAllByText("A user with that email address already exists.").length,
  ).toBeGreaterThan(0);
  expect(screen.getByRole("alert")).toHaveTextContent("Your entries have not been cleared.");
  expectDirectlyBelowTitle(screen.getByRole("alert"));
});

describe("the email confirmation pages", () => {
  it.each([
    ["/verify-email", "Confirm your email address"],
    ["/accounts/verify/demo-user/token/", "Confirm the email address in this link"],
  ])("centre their column on %s, as the other account pages do", async (path, title) => {
    start(path, person);

    const heading = await screen.findByRole("heading", { name: title });
    const column = heading.closest<HTMLElement>('[style*="max-width"]');

    expect(column).not.toBeNull();
    expect(column?.style.marginInline).toBe("auto");
  });
});

describe("joining an organisation after confirming an email", () => {
  const invitation = {
    id: "riverbank-invitation",
    organisation_name: "Fictional Riverbank Federation",
    inviter_name: "Grace Okafor",
    expires_at: "2026-12-30T10:00:00Z",
  };

  it("registers, confirms and lands on the invitation, then accepts it", async () => {
    let joined = false;
    const { actor, writes, router } = start(
      "/register",
      null,
      (url) => {
        if (!url.endsWith("/accept-waiting/")) return undefined;
        joined = true;
        return json({ organisation_id: "riverbank", membership: {} });
      },
      () => (joined ? [] : [invitation]),
    );
    await actor.type(
      await screen.findByRole("textbox", { name: "Email address" }),
      person.email,
    );
    await actor.type(screen.getByRole("textbox", { name: "First name" }), person.first_name);
    await actor.type(screen.getByRole("textbox", { name: "Last name" }), person.last_name);
    await actor.type(screen.getByLabelText(/^Password/, { selector: "input" }), password);
    await actor.type(
      screen.getByLabelText(/^Confirm password/, { selector: "input" }),
      password,
    );
    await actor.click(screen.getByRole("button", { name: "Create account" }));
    await screen.findByRole("heading", { name: "Confirm your email address" });

    // The link from the confirmation email, opened in the same tab.
    await router.navigate("/accounts/verify/demo-user/token/");
    await actor.click(await screen.findByRole("button", { name: "Confirm email address" }));

    expect(
      await screen.findByRole("heading", { name: "Your invitations" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/organisations/invitations");
    await actor.click(await screen.findByRole("button", { name: "Accept invitation" }));

    expect(await screen.findByText("Membership accepted")).toBeInTheDocument();
    expect(writes).toEqual([
      "/api/v1/auth/register/",
      "/api/v1/auth/verify/",
      "/api/v1/invitations/riverbank-invitation/accept-waiting/",
    ]);
  });

  it("confirms while signed out, then signing in lands on the invitation", async () => {
    const { actor, router } = start(
      "/accounts/verify/demo-user/token/",
      null,
      (url) => {
        // Confirming does not sign anybody in, so the session stays empty.
        if (url.endsWith("/auth/verify/"))
          return json({ detail: "Email confirmed.", invitations_waiting: true });
        if (url.endsWith("/auth/login/"))
          return json({ authenticated: true, user: { ...person, is_verified: true } });
        return undefined;
      },
      () => [invitation],
    );

    await actor.click(await screen.findByRole("button", { name: "Confirm email address" }));
    await actor.click(await screen.findByRole("link", { name: "Sign in" }));
    await actor.type(
      await screen.findByRole("textbox", { name: "Email address" }),
      person.email,
    );
    await actor.type(screen.getByLabelText(/^Password/, { selector: "input" }), password);
    await actor.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByRole("heading", { name: "Your invitations" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/organisations/invitations");
    expect(
      await screen.findByRole("heading", { name: "Fictional Riverbank Federation" }),
    ).toBeInTheDocument();
  });
});

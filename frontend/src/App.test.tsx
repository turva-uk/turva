import fs from "node:fs";
import path from "node:path";

import { MantineProvider } from "@mantine/core";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";
import type { User } from "./api/types";
import { SessionProvider } from "./auth/SessionProvider";
import { useSession } from "./auth/useSession";
import { cssVariablesResolver, theme } from "./theme";

vi.mock("./pages/ProfilePage", () => ({
  ProfilePage: function DraftProbe() {
    const { refresh } = useSession();
    return (
      <>
        <label>
          Draft
          <input />
        </label>
        <button onClick={() => void refresh()}>Check session</button>
      </>
    );
  },
}));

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

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

/** Render the whole app at a path, with the session call answered by `session`. */
function start(path: string, session: () => Promise<Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.endsWith("/auth/session/")) return session();

      return json({ results: [], safety_files: [] });
    }),
  );

  // A data router, as `main.tsx` uses: the shared `Form` refuses to render
  // outside one.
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
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver}>
      <RouterProvider router={router} />
    </MantineProvider>,
  );
  return router;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the app shell", () => {
  it("keeps a failed initial session check at the requested URL, not login", async () => {
    const router = start("/settings/profile?from=test#details", async () => {
      throw new TypeError("Offline");
    });
    expect(await screen.findByText("Turva is unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/settings/profile");
    expect(router.state.location.search).toBe("?from=test");
    expect(router.state.location.hash).toBe("#details");
    expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Draft")).not.toBeInTheDocument();
  });

  it.each(["no user", "401"])("still redirects to login for %s", async (kind) => {
    const router = start("/settings/profile", async () =>
      kind === "401"
        ? new Response("{}", { status: 401 })
        : json({ user: null, authenticated: false }),
    );
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
    // A session that ended on its own keeps the page asked for.
    expect(router.state.location.state).toMatchObject({
      from: { pathname: "/settings/profile" },
    });
  });

  it("forgets the page when the person signs out on purpose", async () => {
    const router = start("/settings/profile", async () =>
      json({ user: person, authenticated: true }),
    );
    await screen.findByLabelText("Draft");
    const fetchStub = vi.mocked(fetch);
    const answer = fetchStub.getMockImplementation()!;
    fetchStub.mockImplementation(async (url, init) =>
      String(url).endsWith("/auth/logout/")
        ? json({ user: null, authenticated: false })
        : answer(url, init),
    );

    fireEvent.click(screen.getAllByRole("button", { name: "Sign out" })[0]!);

    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/login");
    expect(router.state.location.state).toBeFalsy();
  });

  it("returns to the page asked for after signing in", async () => {
    const router = start("/settings/profile?from=test#details", async () =>
      json({ user: null, authenticated: false }),
    );
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    const fetchStub = vi.mocked(fetch);
    const answer = fetchStub.getMockImplementation()!;
    fetchStub.mockImplementation(async (url, init) =>
      String(url).endsWith("/auth/login/")
        ? json({ user: person, authenticated: true })
        : answer(url, init),
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Email address" }), {
      target: { value: person.email },
    });
    fireEvent.change(screen.getByLabelText(/^Password/, { selector: "input" }), {
      target: { value: "fictional-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    // Through the real `/login` route and the real page together, so
    // whichever redirects first, both land in the same place.
    expect(await screen.findByLabelText("Draft")).toBeInTheDocument();
    expect(
      router.state.location.pathname +
        router.state.location.search +
        router.state.location.hash,
    ).toBe("/settings/profile?from=test#details");
  });

  it("opens the safety files list from the sign-in page when already signed in", async () => {
    const router = start("/login", async () => json({ user: person, authenticated: true }));

    await act(async () => {});

    expect(router.state.location.pathname).toBe("/safety-files");
  });

  it("manual retry opens the requested page without changing its address", async () => {
    const session = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Offline"))
      .mockResolvedValue(json({ user: person, authenticated: true }));
    const router = start("/settings/profile?from=test#details", session);
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText("Draft")).toBeInTheDocument();
    expect(
      router.state.location.pathname +
        router.state.location.search +
        router.state.location.hash,
    ).toBe("/settings/profile?from=test#details");
  });

  it("recovers automatically without asking the person to sign in again", async () => {
    vi.useFakeTimers();
    const session = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Offline"))
      .mockResolvedValue(json({ user: person, authenticated: true }));
    const router = start("/settings/profile", session);
    await act(async () => {});
    expect(screen.getByText("Turva is unavailable")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(screen.getByLabelText("Draft")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/settings/profile");
  });

  it("retains a mounted draft through a failed refresh and its retry", async () => {
    const session = vi
      .fn()
      .mockResolvedValueOnce(json({ user: person, authenticated: true }))
      .mockRejectedValueOnce(new TypeError("Offline"))
      .mockResolvedValue(json({ user: person, authenticated: true }));
    start("/settings/profile", session);
    const draft = await screen.findByLabelText("Draft");
    fireEvent.change(draft, { target: { value: "Unsaved fictional assessment" } });
    fireEvent.click(screen.getByRole("button", { name: "Check session" }));
    expect(await screen.findByText("Turva is unavailable")).toBeInTheDocument();
    expect(screen.getByLabelText("Draft")).toBe(draft);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await act(async () => {});
    expect(screen.queryByText("Turva is unavailable")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Draft")).toHaveValue("Unsaved fictional assessment");
  });

  it("shows the page spinner while it checks the session", () => {
    start("/settings/profile", () => new Promise<Response>(() => undefined));

    expect(screen.getByRole("status")).toHaveTextContent("Checking your session");
  });

  it("has a skip link that reaches the main content", () => {
    start("/login", async () => json({ user: null, authenticated: false }));

    const skip = screen.getByRole("link", { name: "Skip to content" });

    expect(skip).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
  });

  it("shows the main navigation once somebody is signed in", async () => {
    start("/settings/profile", async () => json({ user: person, authenticated: true }));

    expect(
      await screen.findByRole("navigation", { name: "Main navigation" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });
});

/**
 * Every page drawn with `WelcomeLayout`, and the address of each state that
 * uses it. `signedIn` names the title a signed-in person sees there, or is
 * left out where the page leaves the welcome layout for someone signed in:
 * sign-in sends them on, and an invitation is shown to them in the
 * signed-in view.
 */
const WELCOME_PAGES = [
  { file: "LoginPage.tsx", path: "/login", signedOut: "Sign in" },
  {
    file: "RegistrationPage.tsx",
    path: "/register",
    signedOut: "Create your account",
    signedIn: "You are already signed in",
  },
  {
    file: "VerificationPage.tsx",
    path: "/verify-email",
    signedOut: "Sign in",
    signedIn: "Confirm your email address",
    unconfirmedOnly: true,
  },
  {
    file: "VerificationPage.tsx",
    path: "/accounts/verify/fictional-user/fictional-token",
    signedOut: "Confirm the email address in this link",
    signedIn: "Confirm the email address in this link",
  },
  {
    file: "PasswordResetPage.tsx",
    path: "/password-reset",
    signedOut: "Reset your password",
    signedIn: "Reset your password",
  },
  {
    file: "PasswordResetPage.tsx",
    path: "/accounts/password-reset/fictional-user/fictional-token",
    signedOut: "Choose a new password",
    signedIn: "Choose a new password",
  },
  {
    file: "InvitationPage.tsx",
    path: "/organisations/invitations/fictional-invitation",
    signedOut: "Join an organisation",
  },
] as const;

/** The public view: the welcome panel, keyboard help and no signed-in frame. */
function expectPublicView() {
  expect(screen.getByTestId("welcome-panel")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Keyboard shortcuts" })).toBeInTheDocument();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open navigation" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Inbox" })).not.toBeInTheDocument();
  expect(screen.queryByText(/^Signed in as/)).not.toBeInTheDocument();
}

describe("the welcome pages", () => {
  const unconfirmed: User = { ...person, is_verified: false };

  describe.each([
    ["an unconfirmed account", unconfirmed],
    ["a confirmed account", person],
  ])("signed in as %s", (_label, user) => {
    const pages = WELCOME_PAGES.filter(
      (page) => "signedIn" in page && !(user.is_verified && "unconfirmedOnly" in page),
    );

    it.each(pages)("shows the public view on $path", async (page) => {
      start(page.path, async () => json({ user, authenticated: true }));

      expect(
        await screen.findByRole("heading", { name: "signedIn" in page ? page.signedIn : "" }),
      ).toBeInTheDocument();
      expectPublicView();
    });
  });

  it.each(WELCOME_PAGES)(
    "shows the public view on $path to somebody signed out",
    async (page) => {
      start(page.path, async () => json({ user: null, authenticated: false }));

      expect(await screen.findByRole("heading", { name: page.signedOut })).toBeInTheDocument();
      expectPublicView();
    },
  );

  it("covers every page that uses WelcomeLayout", () => {
    const pagesFolder = path.join(import.meta.dirname, "pages");
    const users = fs
      .readdirSync(pagesFolder)
      .filter(
        (file) =>
          file.endsWith(".tsx") && !file.includes(".test.") && !file.includes(".stories."),
      )
      .filter((file) =>
        /\bWelcomeLayout\b/.test(fs.readFileSync(path.join(pagesFolder, file), "utf8")),
      );
    const covered = new Set<string>(WELCOME_PAGES.map((page) => page.file));

    expect(users.length).toBeGreaterThan(0);
    expect(users.filter((file) => !covered.has(file))).toEqual([]);
  });
});

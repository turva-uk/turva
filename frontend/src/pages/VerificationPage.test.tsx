import { fireEvent, render, screen, within } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { RouterProvider, createMemoryRouter, useLocation } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { User } from "../api/types";
import { SessionContext, type SessionValue } from "../auth/sessionContext";
import {
  createMockResponse,
  expectDirectlyBelowTitle,
  expectNoMessageCard,
  renderWithRouter,
} from "../test/test-utils";
import { theme } from "../theme";
import { VerificationConfirmPage, VerificationNoticePage } from "./VerificationPage";

const unconfirmed: User = {
  id: "fictional-user",
  email: "j.doe@example.org",
  first_name: "Jo",
  last_name: "Doe",
  full_name: "Jo Doe",
  organisation: "Fictional Health",
  job_role: "Developer",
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

/** A session for one test, with every operation a mock. */
function session(overrides: Partial<SessionValue> = {}): SessionValue {
  return {
    user: unconfirmed,
    loading: false,
    status: "ready",
    unavailable: false,
    checking: false,
    signIn: vi.fn(),
    register: vi.fn(),
    signOut: vi.fn(async () => undefined),
    signOutError: null,
    signingOut: false,
    signedOut: false,
    refresh: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
    ...overrides,
  };
}

function showNotice(value: SessionValue) {
  return renderWithRouter(
    <SessionContext.Provider value={value}>
      <VerificationNoticePage />
    </SessionContext.Provider>,
    { routePath: "/verify-email", initialRoute: "/verify-email" },
  );
}

/** The notice as registration opens it, saying whether its email was sent. */
function showNoticeAfterRegistering(value: SessionValue, emailSent: boolean) {
  return renderWithRouter(
    <SessionContext.Provider value={value}>
      <VerificationNoticePage />
    </SessionContext.Provider>,
    { routePath: "/verify-email", initialRoute: "/verify-email", initialState: { emailSent } },
  );
}

function showConfirm(value: SessionValue) {
  return renderWithRouter(
    <SessionContext.Provider value={value}>
      <VerificationConfirmPage />
    </SessionContext.Provider>,
    {
      routePath: "/accounts/verify/:userId/:token",
      initialRoute: "/accounts/verify/fictional-user/fictional-token",
    },
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("VerificationNoticePage", () => {
  it("signs the person out from its own Sign out button", () => {
    const value = session();
    showNotice(value);

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(value.signOut).toHaveBeenCalledOnce();
  });

  it("puts Sign out below the check again button", () => {
    showNotice(session());

    const check = screen.getByRole("button", {
      name: "I have confirmed my email - check again",
    });
    const signOut = screen.getByRole("button", { name: "Sign out" });

    expect(
      check.compareDocumentPosition(signOut) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("says it is signing out and ignores a second press while it does", () => {
    const value = session({ signingOut: true });
    showNotice(value);

    const button = screen.getByRole("button", { name: "Signing out…" });
    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(value.signOut).not.toHaveBeenCalled();
  });

  it("says who is signed in, and that their address is not confirmed yet, under the title", () => {
    showNotice(session());

    expect(
      screen.getByText(
        "You are signed in as j.doe@example.org. Your email address is not confirmed yet.",
      ),
    ).toBeInTheDocument();
  });

  it("names the signed-in address once, in the subtitle", () => {
    showNotice(session());

    expect(screen.getAllByText(/j\.doe@example\.org/)).toHaveLength(1);
    expect(
      screen.getByText(
        "Check your inbox and follow the confirmation link before opening or creating safety files. You can still edit your profile.",
      ),
    ).toBeInTheDocument();
  });

  it("says a resent email was sent in a status line, not a card", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        createMockResponse({ detail: "A new confirmation email is on its way." }),
      ),
    );
    showNotice(session());

    await userEvent.click(screen.getByRole("button", { name: "Resend confirmation email" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveAttribute("data-testid", "mini-state-message");
    expect(status).toHaveTextContent("Email sent");
    expect(status).toHaveTextContent("A new confirmation email is on its way.");
    expect(within(status).getByTestId("mini-state-message-title").style.border).toMatch(
      /solid var\(--success-text-color\)$/,
    );
    expectNoMessageCard();
  });

  it("says registration's email was sent in a green bordered line", () => {
    showNoticeAfterRegistering(session(), true);

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("data-testid", "mini-state-message");
    expect(within(status).getByTestId("mini-state-message-title")).toHaveTextContent(
      "A confirmation email was sent",
    );
    expect(within(status).getByTestId("mini-state-message-title").style.border).toMatch(
      /solid var\(--success-text-color\)$/,
    );
    expectNoMessageCard();
  });

  it("says registration's email did not send in an amber bordered line", () => {
    showNoticeAfterRegistering(session(), false);

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("data-testid", "mini-state-message");
    expect(within(status).getByTestId("mini-state-message-title")).toHaveTextContent(
      "Account created, but email delivery failed",
    );
    expect(within(status).getByTestId("mini-state-message-title").style.border).toMatch(
      /solid var\(--warning-text-color\)$/,
    );
    expectNoMessageCard();
  });

  it("says a failed resend in a red bordered line below the title, and focuses it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        createMockResponse(
          { detail: "Wait ten minutes before requesting another email." },
          { status: 429 },
        ),
      ),
    );
    showNotice(session());

    await userEvent.click(screen.getByRole("button", { name: "Resend confirmation email" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveAttribute("data-testid", "mini-state-message");
    const title = within(alert).getByTestId("mini-state-message-title");
    expect(title).toHaveTextContent(/^Could not send confirmation$/);
    expect(title.style.border).toMatch(/solid var\(--error-color\)$/);
    expect(alert).toHaveTextContent("Wait ten minutes before requesting another email.");
    expect(alert).toHaveFocus();
    expectDirectlyBelowTitle(alert);
    expect(screen.queryByText("Email sent")).not.toBeInTheDocument();
    expectNoMessageCard();
  });

  it("takes away an earlier Email sent line when a later resend fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(createMockResponse({ detail: "On its way." }))
        .mockResolvedValueOnce(
          createMockResponse(
            { detail: "Wait ten minutes before requesting another email." },
            { status: 429 },
          ),
        ),
    );
    showNotice(session());

    const button = screen.getByRole("button", { name: "Resend confirmation email" });
    await userEvent.click(button);
    await screen.findByText("Email sent");
    await userEvent.click(button);

    await screen.findByRole("alert");
    expect(screen.queryByText("Email sent")).not.toBeInTheDocument();
  });

  it("leaves the resend limits to the messages that need them", () => {
    showNotice(session());

    expect(screen.queryByText(/Requests are limited/)).not.toBeInTheDocument();
    expect(screen.queryByText(/eight-hour/)).not.toBeInTheDocument();
  });
});

describe("VerificationConfirmPage", () => {
  it("changes its title once the address is confirmed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => createMockResponse({})),
    );
    showConfirm(session());

    expect(
      screen.getByRole("heading", { name: "Confirm the email address in this link" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Confirm email address" }));

    expect(
      await screen.findByRole("heading", { name: "Email address confirmed" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Confirm the email address in this link" }),
    ).not.toBeInTheDocument();
    // The title says it once: the line below explains, and does not repeat it.
    expect(screen.getAllByText("Email address confirmed")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Your account can now open and create safety files.",
    );
    expect(screen.getByRole("link", { name: "Open your safety files" })).toHaveAttribute(
      "href",
      "/safety-files",
    );
  });

  it("offers Sign in to someone signed out once confirmed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => createMockResponse({})),
    );
    showConfirm(session({ user: null }));

    await userEvent.click(screen.getByRole("button", { name: "Confirm email address" }));

    expect(
      await screen.findByRole("heading", { name: "Email address confirmed" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it("keeps its first title when the link cannot be confirmed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        createMockResponse({ detail: "This link has expired." }, { status: 400 }),
      ),
    );
    showConfirm(session());

    await userEvent.click(screen.getByRole("button", { name: "Confirm email address" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveAttribute("data-testid", "mini-state-message");
    const title = within(alert).getByTestId("mini-state-message-title");
    expect(title).toHaveTextContent(/^Could not confirm this address$/);
    expect(title.style.border).toMatch(/solid var\(--error-color\)$/);
    expect(alert).toHaveTextContent("This link has expired.");
    expectDirectlyBelowTitle(alert);
    expectNoMessageCard();
    expect(
      screen.getByRole("heading", { name: "Confirm the email address in this link" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Email address confirmed" }),
    ).not.toBeInTheDocument();
  });
});

describe("VerificationConfirmPage with an invitation waiting", () => {
  /** The confirm page in a router with somewhere to land, so a move can be seen. */
  function showConfirmAndLanding(value: SessionValue) {
    function Landed() {
      return <p>Landed with {JSON.stringify(useLocation().state)}</p>;
    }
    const router = createMemoryRouter(
      [
        { path: "/accounts/verify/:userId/:token", element: <VerificationConfirmPage /> },
        { path: "/organisations/invitations", element: <p>Your invitations page</p> },
        { path: "/login", element: <Landed /> },
      ],
      { initialEntries: ["/accounts/verify/fictional-user/fictional-token"] },
    );
    render(
      <MantineProvider theme={theme}>
        <SessionContext.Provider value={value}>
          <RouterProvider router={router} />
        </SessionContext.Provider>
      </MantineProvider>,
    );

    return router;
  }

  function replyWith(invitationsWaiting: boolean) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        createMockResponse({
          detail: "Email address confirmed.",
          invitations_waiting: invitationsWaiting,
        }),
      ),
    );
  }

  it("goes straight to the invitations for the account just confirmed", async () => {
    replyWith(true);
    const router = showConfirmAndLanding(session());

    await userEvent.click(screen.getByRole("button", { name: "Confirm email address" }));

    expect(await screen.findByText("Your invitations page")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/organisations/invitations");
    // Replaced, so Back does not return to a spent confirmation link.
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("stays on the confirmed page when nothing is waiting", async () => {
    replyWith(false);
    const router = showConfirmAndLanding(session());

    await userEvent.click(screen.getByRole("button", { name: "Confirm email address" }));

    expect(
      await screen.findByRole("heading", { name: "Email address confirmed" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(
      "/accounts/verify/fictional-user/fictional-token",
    );
    expect(screen.getByRole("link", { name: "Open your safety files" })).toBeInTheDocument();
  });

  it("leaves someone else who is signed in where they are", async () => {
    replyWith(true);
    const router = showConfirmAndLanding(
      session({ user: { ...unconfirmed, id: "someone-else", is_verified: true } }),
    );

    await userEvent.click(screen.getByRole("button", { name: "Confirm email address" }));

    expect(
      await screen.findByRole("heading", { name: "Email address confirmed" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(
      "/accounts/verify/fictional-user/fictional-token",
    );
  });

  it("sends a signed-out person to sign in, then to the invitations", async () => {
    replyWith(true);
    showConfirmAndLanding(session({ user: null }));

    await userEvent.click(screen.getByRole("button", { name: "Confirm email address" }));
    await userEvent.click(await screen.findByRole("link", { name: "Sign in" }));

    expect(
      await screen.findByText(
        'Landed with {"from":{"pathname":"/organisations/invitations","search":"","hash":""}}',
      ),
    ).toBeInTheDocument();
  });

  it("sends a signed-out person with nothing waiting to sign in as before", async () => {
    replyWith(false);
    showConfirmAndLanding(session({ user: null }));

    await userEvent.click(screen.getByRole("button", { name: "Confirm email address" }));
    await userEvent.click(await screen.findByRole("link", { name: "Sign in" }));

    expect(await screen.findByText("Landed with null")).toBeInTheDocument();
  });
});

import { MantineProvider } from "@mantine/core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import type { User } from "@/api/types";
import { SessionContext } from "@/auth/sessionContext";
import { testSession, testUser } from "@/test/session";
import { cssVariablesResolver, theme } from "@/theme";

import { LoginPage } from "./LoginPage";

function Landed() {
  const location = useLocation();

  return <p data-testid="landed">{location.pathname + location.search + location.hash}</p>;
}

/**
 * Render the sign-in page alone, with `state` as its history state, and a
 * catch-all page that shows where it navigated. The `/login` route's own
 * redirect in `App` is left out, so this proves the page's own decision.
 */
function start(
  state: unknown,
  user: User = testUser(),
  signIn: () => Promise<User> = vi.fn(async () => user),
) {
  const router = createMemoryRouter(
    [
      { path: "/login", element: <LoginPage /> },
      { path: "*", element: <Landed /> },
    ],
    { initialEntries: ["/elsewhere", { pathname: "/login", state }], initialIndex: 1 },
  );
  render(
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
      <SessionContext value={testSession(null, { signIn })}>
        <RouterProvider router={router} />
      </SessionContext>
    </MantineProvider>,
  );

  return { actor: userEvent.setup(), router, signIn };
}

async function signIn(actor: ReturnType<typeof userEvent.setup>) {
  await actor.type(
    await screen.findByRole("textbox", { name: "Email address" }),
    "j.doe@example.org",
  );
  await actor.type(
    screen.getByLabelText(/^Password/, { selector: "input" }),
    "fictional-password",
  );
  await actor.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("LoginPage", () => {
  it("returns to the page the person was sent from, with its search and hash", async () => {
    const { actor, router } = start({
      from: { pathname: "/safety-files/demo/hazards/HAZ-001/edit", search: "?a=1", hash: "#b" },
    });

    await signIn(actor);

    expect(await screen.findByTestId("landed")).toHaveTextContent(
      "/safety-files/demo/hazards/HAZ-001/edit?a=1#b",
    );
    // Replaced, so Back does not return to the sign-in form.
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it("opens the safety files list when the sign-in page was opened directly", async () => {
    const { actor } = start(null);

    await signIn(actor);

    expect(await screen.findByTestId("landed")).toHaveTextContent(/^\/safety-files$/);
  });

  it("follows no page outside Turva", async () => {
    const { actor } = start({ from: { pathname: "//evil.example/", search: "", hash: "" } });

    await signIn(actor);

    expect(await screen.findByTestId("landed")).toHaveTextContent(/^\/safety-files$/);
  });

  it("sends a person who has not confirmed their email to confirm it first", async () => {
    const { actor } = start(
      { from: { pathname: "/settings/profile", search: "", hash: "" } },
      testUser({ is_verified: false }),
    );

    await signIn(actor);

    expect(await screen.findByTestId("landed")).toHaveTextContent(/^\/verify-email$/);
  });

  it("says a refused sign-in in a red bordered line, with the reason beneath", async () => {
    const { actor } = start(
      null,
      testUser(),
      vi.fn(async () => {
        throw new ApiError(400, "Email address or password is incorrect.");
      }),
    );

    await signIn(actor);

    const alert = await screen.findByRole("alert");
    const title = within(alert).getByTestId("mini-state-message-title");

    expect(alert).toHaveAttribute("data-testid", "mini-state-message");
    expect(alert).toHaveFocus();
    expect(title).toHaveTextContent(/^Could not sign you in$/);
    expect(title.style.border).toMatch(/solid var\(--error-color\)$/);
    expect(alert).toHaveTextContent("Email address or password is incorrect.");
  });
});

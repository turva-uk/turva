import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { App } from "../App";
import type { User, WaitingInvitation } from "../api/types";
import { SessionProvider } from "../auth/SessionProvider";
import { expectDirectlyBelowTitle } from "../test/test-utils";

const joiner: User = {
  id: "joiner",
  email: "new.joiner@example.org",
  first_name: "Nadia",
  last_name: "Brook",
  full_name: "Nadia Brook",
  organisation: "",
  job_role: "",
  professional_regulator: "",
  registration_number: "",
  professional_registration: "",
  registration_verified: false,
  is_cso: false,
  cso_declared_at: null,
  is_verified: true,
  is_staff: false,
  can_create_safety_file: false,
  can_add_organisations: false,
};

const riverbank: WaitingInvitation = {
  id: "riverbank-invitation",
  organisation_name: "Fictional Riverbank Federation",
  inviter_name: "Grace Okafor",
  expires_at: "2026-12-30T10:00:00Z",
};

const hillside: WaitingInvitation = {
  id: "hillside-invitation",
  organisation_name: "Fictional Hillside Practice",
  inviter_name: "Omar Shah",
  expires_at: "2026-12-29T10:00:00Z",
};

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * The whole app on "Your invitations", with the server answering from the
 * lists given: the first read gets `lists[0]`, the next `lists[1]`, and so on.
 */
function start({
  lists = [[riverbank]],
  accept = () => json({ organisation_id: "riverbank", membership: {} }),
  user = joiner,
  failList = false,
}: {
  lists?: unknown[];
  accept?: () => Response | Promise<Response>;
  user?: User;
  failList?: boolean;
} = {}) {
  const accepts: string[] = [];
  let reads = 0;
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    if (init.method !== "GET") {
      if (path.endsWith("/accept-waiting/")) {
        accepts.push(path);
        return accept();
      }
      throw new Error(`Unexpected write ${path}`);
    }
    if (path.endsWith("/auth/session/")) return json({ user, authenticated: true });
    if (path.endsWith("/invitations/waiting/")) {
      if (failList) return json({ detail: "Invitations are unavailable." }, 503);
      const list = lists[Math.min(reads, lists.length - 1)];
      reads += 1;
      return json(Array.isArray(list) ? { invitations: list } : list);
    }
    if (path.endsWith("/inbox/")) return json({ total: 0, sources: [] });
    if (path.endsWith("/organisations/")) return json([]);
    throw new Error(`Unexpected request ${path}`);
  });
  vi.stubGlobal("fetch", fetcher);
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
    { initialEntries: ["/organisations/invitations"] },
  );
  render(
    <MantineProvider env="test">
      <RouterProvider router={router} />
    </MantineProvider>,
  );

  return { actor: userEvent.setup(), accepts, router, reads: () => reads };
}

afterEach(() => vi.unstubAllGlobals());

it("shows each invitation as a card at the normal width, with Accept invitation", async () => {
  start({ lists: [[riverbank, hillside]] });

  const title = await screen.findByRole("heading", { name: riverbank.organisation_name });
  expect(
    screen.getByRole("heading", { level: 1, name: "Your invitations" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: hillside.organisation_name })).toBeInTheDocument();
  expect(
    screen.getByText("Grace Okafor invited you. The invitation expires on 30 December 2026."),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      "These organisations have invited new.joiner@example.org to join them. Joining any of them grants membership only, not a CSO appointment or access to safety evidence.",
    ),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Accept invitation" })).toHaveLength(2);
  // An action card keeps its limit: no page stretches one across the page.
  // Mantine writes it scaled, as calc(37.05rem * var(--mantine-scale)).
  const card = title.closest<HTMLElement>(".mantine-Card-root");
  expect(card?.style.maxWidth).toContain("37.05rem");
});

it("speaks of one organisation when one invitation is waiting", async () => {
  start({ lists: [[riverbank]] });

  expect(
    await screen.findByText(
      "This organisation has invited new.joiner@example.org to join it. Joining this organisation grants membership only, not a CSO appointment or access to safety evidence.",
    ),
  ).toBeInTheDocument();
});

it("names itself under Organisations in the side bar", async () => {
  start();

  const navigation = await screen.findByRole("navigation", { name: "Main navigation" });
  const sublink = await within(navigation).findByRole("link", { name: "Your invitations" });

  expect(sublink).toHaveAttribute("href", "/organisations/invitations");
  expect(sublink).toHaveAttribute("aria-current", "page");
  expect(within(navigation).getByRole("link", { name: "Organisations" })).not.toHaveAttribute(
    "aria-current",
  );
});

it("accepts an invitation and offers the organisation it joined", async () => {
  const { actor, accepts, reads } = start({ lists: [[riverbank], []] });

  await actor.click(await screen.findByRole("button", { name: "Accept invitation" }));

  const accepted = await screen.findByText("Membership accepted");
  expect(accepts).toEqual(["/api/v1/invitations/riverbank-invitation/accept-waiting/"]);
  expect(
    screen.getByText(/You are now a member of Fictional Riverbank Federation\./),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open your organisation" })).toHaveAttribute(
    "href",
    "/organisations/riverbank",
  );
  expectDirectlyBelowTitle(accepted.closest("[role='status'], [role='alert']") as HTMLElement);
  // The list is read again, and with nothing left, says so only once the
  // success has been shown: the page does not also say nothing is waiting.
  await waitFor(() => expect(reads()).toBe(2));
  expect(screen.queryByText("No invitations are waiting for you.")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Accept invitation" })).not.toBeInTheDocument();
});

it("sends one acceptance however quickly Accept invitation is pressed twice", async () => {
  let release: () => void = () => undefined;
  const { actor, accepts } = start({
    lists: [[riverbank], []],
    accept: () =>
      new Promise<Response>((resolve) => {
        release = () => resolve(json({ organisation_id: "riverbank", membership: {} }));
      }),
  });

  const button = await screen.findByRole("button", { name: "Accept invitation" });
  await actor.click(button);
  await actor.click(screen.getByRole("button", { name: "Accepting…" }));
  release();

  await screen.findByText("Membership accepted");
  expect(accepts).toHaveLength(1);
});

it("says why an invitation could not be accepted, directly below the title", async () => {
  const { actor, reads } = start({
    lists: [[riverbank], []],
    accept: () =>
      json(
        {
          non_field_errors: [
            "This invitation is invalid, expired or no longer available for this verified account.",
          ],
        },
        400,
      ),
  });

  await actor.click(await screen.findByRole("button", { name: "Accept invitation" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Could not accept the invitation");
  expect(alert).toHaveTextContent("no longer available for this verified account");
  expectDirectlyBelowTitle(alert);
  // Read again, so an invitation cancelled meanwhile leaves the page.
  await waitFor(() => expect(reads()).toBe(2));
  expect(await screen.findByText("No invitations are waiting for you.")).toBeInTheDocument();
});

it("says when nothing is waiting, with a way on to the organisations", async () => {
  start({ lists: [[]] });

  expect(await screen.findByText("No invitations are waiting for you.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open your organisations" })).toHaveAttribute(
    "href",
    "/organisations",
  );
});

it("says the invitations could not be loaded, rather than that none are waiting", async () => {
  start({ failList: true });

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Could not load your invitations");
  expect(screen.queryByText("No invitations are waiting for you.")).not.toBeInTheDocument();
});

it("refuses a reply that is not a list of invitations, rather than showing none", async () => {
  start({ lists: [{ invitations: [{ id: 3 }] }] });

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Could not load your invitations");
  expect(screen.queryByText("No invitations are waiting for you.")).not.toBeInTheDocument();
});

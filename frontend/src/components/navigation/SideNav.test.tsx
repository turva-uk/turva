import fs from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { testUser } from "@/test/session";
import WithSession from "@/test/WithSession";
import { renderWithRouter } from "@/test/test-utils";
import LogoutNavLink from "./LogoutNavLink";
import SideNav from "./SideNav";
import NavSublinkProvider from "./NavSublinkProvider";
import { isWithin, NAVIGATION } from "./navItems";
import { usePageSublink } from "./pageSublink";

/** A page that names its own sublink, as the organisation page does. */
function OrganisationPageStandIn() {
  usePageSublink({
    parent: "/organisations",
    to: "/organisations/riverbank",
    label: "Riverbank Health Federation",
  });

  return null;
}

/** A guide, beneath Guides, as the guide page names itself. */
function GuidePageStandIn() {
  usePageSublink({
    parent: "/guides",
    to: "/guides/create-a-safety-file",
    label: "Create a safety file",
  });

  return null;
}

/** A page two deep, as the clinical safety team page is: the file, then its team. */
function FileTeamPageStandIn() {
  usePageSublink([
    { parent: "/safety-files", to: "/safety-files/demo", label: "BP@Home" },
    {
      parent: "/safety-files/demo",
      to: "/safety-files/demo/team",
      label: "Clinical safety team",
    },
  ]);

  return null;
}

/** A page three deep, as a hazard is: the file, its hazards, then the hazard. */
function HazardPageStandIn() {
  usePageSublink([
    { parent: "/safety-files", to: "/safety-files/demo", label: "BP@Home" },
    { parent: "/safety-files/demo", to: "/safety-files/demo/hazards", label: "Hazards" },
    {
      parent: "/safety-files/demo/hazards",
      to: "/safety-files/demo/hazards/HAZ-001",
      label: "HAZ-001",
    },
  ]);

  return null;
}

/** A page four deep, as a supplier item is: the file, its documents, the document, then the item. */
function SupplierItemPageStandIn() {
  usePageSublink([
    { parent: "/safety-files", to: "/safety-files/demo", label: "BP@Home" },
    {
      parent: "/safety-files/demo",
      to: "/safety-files/demo/sources",
      label: "Supplier documents",
    },
    {
      parent: "/safety-files/demo/sources",
      to: "/safety-files/demo/sources/SRC-001",
      label: "SRC-001",
    },
    {
      parent: "/safety-files/demo/sources/SRC-001",
      to: "/safety-files/demo/sources/SRC-001/extractions/EXT-001/U-001",
      label: "U-001",
    },
  ]);

  return null;
}

describe("SideNav", () => {
  it("names the main navigation and lists its four links in order", () => {
    renderWithRouter(<SideNav onSignOut={() => undefined} />);

    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    const links = within(navigation).getAllByRole("link");

    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Safety files", "/safety-files"],
      ["Settings", "/settings"],
      ["Guides", "/guides"],
      ["Organisations", "/organisations"],
    ]);
  });

  it("shows a page's own sublink beneath its parent, marked as current", async () => {
    renderWithRouter(
      <NavSublinkProvider>
        <SideNav onSignOut={() => undefined} />
        <OrganisationPageStandIn />
      </NavSublinkProvider>,
      { initialRoute: "/organisations/riverbank" },
    );

    const organisation = await screen.findByRole("link", {
      name: "Riverbank Health Federation",
    });
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    expect(
      within(navigation)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Safety files",
      "Settings",
      "Guides",
      "Organisations",
      "Riverbank Health Federation",
    ]);
    expect(organisation).toHaveAttribute("href", "/organisations/riverbank");
    expect(organisation).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Organisations" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("shows a page's trail two deep, marking only the deepest as current", async () => {
    renderWithRouter(
      <NavSublinkProvider>
        <SideNav onSignOut={() => undefined} />
        <FileTeamPageStandIn />
      </NavSublinkProvider>,
      { initialRoute: "/safety-files/demo/team" },
    );

    const team = await screen.findByRole("link", { name: "Clinical safety team" });
    const file = screen.getByRole("link", { name: "BP@Home" });
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    expect(
      within(navigation)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Safety files",
      "BP@Home",
      "Clinical safety team",
      "Settings",
      "Guides",
      "Organisations",
    ]);
    expect(team).toHaveAttribute("aria-current", "page");
    expect(file).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Safety files" })).not.toHaveAttribute(
      "aria-current",
    );
    // Each level is indented further than the one above it.
    expect(file.className).toMatch(/nested/);
    expect(file.className).not.toMatch(/nestedTwice/);
    expect(team.className).toMatch(/nestedTwice/);
  });

  it("shows a page's trail three deep, marking only the deepest as current", async () => {
    renderWithRouter(
      <NavSublinkProvider>
        <SideNav onSignOut={() => undefined} />
        <HazardPageStandIn />
      </NavSublinkProvider>,
      { initialRoute: "/safety-files/demo/hazards/HAZ-001" },
    );

    const hazard = await screen.findByRole("link", { name: "HAZ-001" });
    const hazards = screen.getByRole("link", { name: "Hazards" });
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    expect(
      within(navigation)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Safety files",
      "BP@Home",
      "Hazards",
      "HAZ-001",
      "Settings",
      "Guides",
      "Organisations",
    ]);
    expect(hazard).toHaveAttribute("aria-current", "page");
    expect(hazards).not.toHaveAttribute("aria-current");
    expect(hazards.className).toMatch(/nestedTwice/);
    expect(hazard.className).toMatch(/nestedThrice/);
  });

  it("shows a page's trail four deep, marking only the deepest as current", async () => {
    renderWithRouter(
      <NavSublinkProvider>
        <SideNav onSignOut={() => undefined} />
        <SupplierItemPageStandIn />
      </NavSublinkProvider>,
      { initialRoute: "/safety-files/demo/sources/SRC-001/extractions/EXT-001/U-001" },
    );

    const item = await screen.findByRole("link", { name: "U-001" });
    const document = screen.getByRole("link", { name: "SRC-001" });
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    expect(
      within(navigation)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Safety files",
      "BP@Home",
      "Supplier documents",
      "SRC-001",
      "U-001",
      "Settings",
      "Guides",
      "Organisations",
    ]);
    expect(item).toHaveAttribute("aria-current", "page");
    expect(document).not.toHaveAttribute("aria-current");
    expect(document.className).toMatch(/nestedThrice/);
    expect(item.className).toMatch(/nestedFourTimes/);
  });

  it("shows an open guide beneath Guides, marked as current", async () => {
    renderWithRouter(
      <NavSublinkProvider>
        <SideNav onSignOut={() => undefined} />
        <GuidePageStandIn />
      </NavSublinkProvider>,
      { initialRoute: "/guides/create-a-safety-file" },
    );

    const guide = await screen.findByRole("link", { name: "Create a safety file" });
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    expect(
      within(navigation)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Safety files", "Settings", "Guides", "Create a safety file", "Organisations"]);
    expect(guide).toHaveAttribute("href", "/guides/create-a-safety-file");
    expect(guide).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Guides" })).not.toHaveAttribute("aria-current");
  });

  it("shows no page sublink outside a provider", () => {
    renderWithRouter(<SideNav onSignOut={() => undefined} />, {
      initialRoute: "/organisations/riverbank",
    });

    expect(
      screen.queryByRole("link", { name: "Riverbank Health Federation" }),
    ).not.toBeInTheDocument();
  });

  it("shows Your profile beneath Settings on a settings page, marked as current", () => {
    renderWithRouter(<SideNav onSignOut={() => undefined} />, {
      initialRoute: "/settings/profile",
    });

    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    const links = within(navigation).getAllByRole("link");
    const profile = screen.getByRole("link", { name: "Your profile" });

    expect(links.map((link) => link.textContent)).toEqual([
      "Safety files",
      "Settings",
      "Your profile",
      "Guides",
      "Organisations",
    ]);
    expect(profile).toHaveAttribute("href", "/settings/profile");
    expect(profile).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Settings" })).not.toHaveAttribute("aria-current");
  });

  it("marks Settings on its own page, without the sublink its cards already offer", () => {
    renderWithRouter(<SideNav onSignOut={() => undefined} />, { initialRoute: "/settings" });

    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.queryByRole("link", { name: "Your profile" })).not.toBeInTheDocument();
  });

  it("indents a sublink and leaves out its icon", () => {
    renderWithRouter(<SideNav onSignOut={() => undefined} />, {
      initialRoute: "/settings/profile",
    });

    const settings = screen.getByRole("link", { name: "Settings" });
    const profile = screen.getByRole("link", { name: "Your profile" });

    expect(settings.querySelector("svg")).not.toBeNull();
    expect(profile.querySelector("svg")).toBeNull();
    expect(profile.className).toMatch(/nested/);
  });

  it("puts Sign out at the foot, inside the navigation", () => {
    renderWithRouter(<SideNav onSignOut={() => undefined} />);

    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    expect(within(navigation).getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("marks the current section, including a page beneath it", () => {
    renderWithRouter(<SideNav onSignOut={() => undefined} />, {
      initialRoute: "/safety-files/demo-bp-at-home/hazards/HAZ-001",
    });

    expect(screen.getByRole("link", { name: "Safety files" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.queryByRole("link", { name: "Your profile" })).not.toBeInTheDocument();
  });

  it("calls onNavigate when a link is followed, so the drawer can close", async () => {
    const onNavigate = vi.fn();
    renderWithRouter(<SideNav onSignOut={() => undefined} onNavigate={onNavigate} />);

    await userEvent.setup().click(screen.getByRole("link", { name: "Organisations" }));

    expect(onNavigate).toHaveBeenCalledOnce();
  });
});

describe("SideNav for an account whose email is not confirmed", () => {
  const unconfirmed = testUser({ is_verified: false });

  it("leaves out Safety files and Organisations, and keeps Settings, Your profile and Sign out", () => {
    renderWithRouter(
      <WithSession user={unconfirmed}>
        <SideNav onSignOut={() => undefined} />
      </WithSession>,
      { initialRoute: "/settings/profile" },
    );

    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    expect(within(navigation).queryByRole("link", { name: "Safety files" })).toBeNull();
    expect(within(navigation).queryByRole("link", { name: "Organisations" })).toBeNull();
    expect(within(navigation).queryByRole("link", { name: "Guides" })).toBeNull();
    expect(within(navigation).getByRole("link", { name: "Settings" })).toBeInTheDocument();
    expect(within(navigation).getByRole("link", { name: "Your profile" })).toBeInTheDocument();
    expect(within(navigation).getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("says to confirm the email address, first, with a link to the confirm page", () => {
    renderWithRouter(
      <WithSession user={unconfirmed}>
        <SideNav onSignOut={() => undefined} />
      </WithSession>,
    );

    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    const note = within(navigation).getByText(/to open safety files\./);
    const link = within(note).getByRole("link", { name: "Confirm your email address" });

    expect(note).toHaveTextContent("Confirm your email address to open safety files.");
    expect(link).toHaveAttribute("href", "/verify-email");
    expect(within(navigation).getAllByRole("link")[0]).toBe(link);
  });

  it("calls onNavigate when the note's link is followed, so the drawer can close", async () => {
    const onNavigate = vi.fn();
    renderWithRouter(
      <WithSession user={unconfirmed}>
        <SideNav onSignOut={() => undefined} onNavigate={onNavigate} />
      </WithSession>,
    );

    await userEvent
      .setup()
      .click(screen.getByRole("link", { name: "Confirm your email address" }));

    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it("shows every link and no note once the email is confirmed", () => {
    renderWithRouter(
      <WithSession user={testUser({ is_verified: true })}>
        <SideNav onSignOut={() => undefined} />
      </WithSession>,
    );

    expect(screen.getByRole("link", { name: "Safety files" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Organisations" })).toBeInTheDocument();
    expect(screen.queryByText(/to open safety files/)).toBeNull();
  });

  it("shows every link and no note with no session to read, as in a story or another component's test", () => {
    renderWithRouter(<SideNav onSignOut={() => undefined} />);

    expect(screen.getByRole("link", { name: "Safety files" })).toBeInTheDocument();
    expect(screen.queryByText(/to open safety files/)).toBeNull();
  });
});

describe("NAVIGATION", () => {
  it("marks the links that need a confirmed email, and leaves Settings open to everyone", () => {
    expect(
      NAVIGATION.map(({ label, confirmedOnly }) => [label, confirmedOnly === true]),
    ).toEqual([
      ["Safety files", true],
      ["Settings", false],
      ["Guides", true],
      ["Organisations", true],
    ]);
  });
});

describe("isWithin", () => {
  it.each([
    ["/safety-files", "/safety-files", true],
    ["/safety-files/demo", "/safety-files", true],
    ["/safety-files-archive", "/safety-files", false],
    ["/profile", "/safety-files", false],
  ])("reads %s as within %s: %s", (pathname, to, expected) => {
    expect(isWithin(pathname, to)).toBe(expected);
  });
});

describe("LogoutNavLink", () => {
  it("signs out when pressed", async () => {
    const onSignOut = vi.fn();
    renderWithRouter(<LogoutNavLink onSignOut={onSignOut} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "Sign out" }));

    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("says it is signing out, and cannot be pressed again meanwhile", async () => {
    const onSignOut = vi.fn();
    renderWithRouter(<LogoutNavLink onSignOut={onSignOut} signingOut />);

    const button = screen.getByRole("button", { name: "Signing out…" });
    await userEvent.setup().click(button);

    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(onSignOut).not.toHaveBeenCalled();
  });
});

describe("SideNav.module.css", () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, "SideNav.module.css"), "utf-8");

  // The current link's purple wash is under 3:1 for the ordinary icon
  // grey, so without this rule its icon would quietly fail.
  it("gives the current link's icon the darker side bar grey", () => {
    expect(css).toMatch(
      /\.link:where\(\[data-active\], \[aria-current="page"\]\)\s*\{\s*--nav-icon-color: var\(--nav-icon-current-color\);\s*\}/,
    );
  });
});

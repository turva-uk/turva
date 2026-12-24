import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { User } from "../api/types";
import { SessionContext, type SessionValue } from "../auth/sessionContext";
import { renderWithRouter } from "../test/test-utils";
import { RegistrationPage } from "./RegistrationPage";

const signedIn: User = {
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

function session(overrides: Partial<SessionValue> = {}): SessionValue {
  return {
    user: signedIn,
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

function show(value: SessionValue) {
  return renderWithRouter(
    <SessionContext.Provider value={value}>
      <RegistrationPage />
    </SessionContext.Provider>,
    { routePath: "/register", initialRoute: "/register" },
  );
}

describe("RegistrationPage, signed in", () => {
  it("signs the person out from its own Sign out button", () => {
    const value = session();
    show(value);

    expect(
      screen.getByRole("heading", { name: "You are already signed in" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(value.signOut).toHaveBeenCalledOnce();
  });

  it("says it is signing out and ignores a second press while it does", () => {
    const value = session({ signingOut: true });
    show(value);

    const button = screen.getByRole("button", { name: "Signing out…" });
    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-busy", "true");
    expect(value.signOut).not.toHaveBeenCalled();
  });

  it("still leads into the account", () => {
    show(session());

    expect(screen.getByRole("link", { name: "Open your account" })).toHaveAttribute(
      "href",
      "/verify-email",
    );
  });
});

describe("RegistrationPage, signed out", () => {
  it("goes from its title straight to the form, with no notice about the account", () => {
    show(session({ user: null }));

    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
    expect(screen.queryByText(/Turva installation/)).not.toBeInTheDocument();
  });
});

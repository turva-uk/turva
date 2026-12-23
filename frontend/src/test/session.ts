/**
 * A fictional signed-in session for tests of components that read
 * `SessionContext`, such as the side bar, with every operation a mock.
 */

import { vi } from "vitest";

import type { User } from "@/api/types";
import type { SessionValue } from "@/auth/sessionContext";

/** A fictional person, confirmed unless the test says otherwise. */
export function testUser(overrides: Partial<User> = {}): User {
  return {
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
    is_verified: true,
    is_staff: false,
    can_create_safety_file: true,
    can_add_organisations: false,
    ...overrides,
  };
}

/** A settled session for `user`, with every operation a mock. */
export function testSession(
  user: User | null,
  overrides: Partial<SessionValue> = {},
): SessionValue {
  return {
    user,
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

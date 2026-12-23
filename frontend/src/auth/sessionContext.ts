import { createContext } from "react";

import type { RegistrationInput, User } from "../api/types";

export interface SessionValue {
  user: User | null;
  /** True until the first `auth/session/` call resolves. Rendering routes
   *  before this settles would flash the login screen at a signed-in user. */
  loading: boolean;
  /** An initial failed check is not evidence that the person is signed out. */
  status: "loading" | "unavailable" | "ready";
  /** Also shown after a failed refresh, without unmounting an open draft. */
  unavailable: boolean;
  checking: boolean;
  /** Resolves to the person signed in, so the sign-in page can choose where
   *  to send them without waiting for the session to re-render. */
  signIn: (email: string, password: string) => Promise<User>;
  register: (details: RegistrationInput) => Promise<boolean>;
  signOut: () => Promise<void>;
  signOutError: string | null;
  signingOut: boolean;
  /** True once the person has signed out on purpose, until someone signs in
   *  again. The page guard then forgets the page they were on, so the next
   *  person to sign in on a shared computer does not land on it. */
  signedOut: boolean;
  /** Re-read the user after a profile change, so the header and the CSO
   *  status do not go stale. Always a new read: one already running may have
   *  started before the change, and would show the old session. */
  refresh: () => Promise<void>;
  /** Try the session check again after it could not be reached. Joins a
   *  check already running rather than sending a second one. */
  retry: () => Promise<void>;
}

/**
 * In its own module, holding no component, so that `SessionProvider.tsx`
 * exports only a component and React Fast Refresh can replace it during
 * development without losing state.
 */
export const SessionContext = createContext<SessionValue | null>(null);

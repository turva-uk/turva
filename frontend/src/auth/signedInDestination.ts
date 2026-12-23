/**
 * Where a person goes once they are signed in and on the sign-in page.
 *
 * The page guard, `RequireSession` in `App.tsx`, keeps the page someone
 * asked for in the router's history state, as `from`, when it sends them to
 * sign in. The sign-in page and the `/login` route both use this one answer,
 * so whichever redirects first sends the person to the same place.
 *
 * `from` lives in the browser tab's own history, never in the address, so a
 * link from another site cannot set it. It is still checked here: only a path
 * inside Turva is followed, and anything else falls back to the safety files
 * list.
 */

import type { User } from "../api/types";

export const SIGNED_IN_HOME = "/safety-files";

const VERIFY_EMAIL = "/verify-email";

// eslint-disable-next-line no-control-regex -- matching them is the point.
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

interface SavedLocation {
  pathname: string;
  search: string;
  hash: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The part of `value` that names a page, when it is a location inside Turva. */
function savedLocation(value: unknown): SavedLocation | null {
  if (!isRecord(value)) return null;

  const { pathname, search = "", hash = "" } = value;
  if (typeof pathname !== "string" || typeof search !== "string" || typeof hash !== "string") {
    return null;
  }

  // A single leading slash only: a browser reads "//host" and "/\host" as
  // another site. It also drops tabs and newlines before reading an address,
  // so "/<tab>/host" is another site too: refuse any control character.
  if (!pathname.startsWith("/") || pathname.startsWith("//") || pathname.startsWith("/\\")) {
    return null;
  }
  if (CONTROL_CHARACTER.test(pathname + search + hash)) return null;
  if (pathname === "/login" || pathname.startsWith("/login/")) return null;
  if (search !== "" && !search.startsWith("?")) return null;
  if (hash !== "" && !hash.startsWith("#")) return null;

  return { pathname, search, hash };
}

/**
 * The address to send a signed-in person to from the sign-in page.
 *
 * Someone who still needs to confirm their email goes to confirm it first,
 * whatever page they asked for: some pages, such as the profile, do not need a
 * confirmed email, and following `from` to one would skip the step. The page
 * asked for is not kept through confirming.
 *
 * @param user - The person now signed in.
 * @param state - The router's history state on the sign-in page.
 * @returns A path inside Turva, with any search and hash it was asked with.
 *
 * @example
 * signedInDestination(user, { from: { pathname: "/safety-files/demo", search: "", hash: "" } });
 * // "/safety-files/demo"
 */
export function signedInDestination(user: User, state: unknown): string {
  if (!user.is_verified) return VERIFY_EMAIL;

  const from = isRecord(state) ? savedLocation(state.from) : null;
  if (!from) return SIGNED_IN_HOME;

  return from.pathname + from.search + from.hash;
}

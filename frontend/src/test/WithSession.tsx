import type { ReactNode } from "react";

import type { User } from "@/api/types";
import { SessionContext } from "@/auth/sessionContext";
import { testSession } from "./session";

/** `children` inside a fictional session signed in as `user`, for a test. */
export default function WithSession({
  user,
  children,
}: {
  user: User | null;
  children: ReactNode;
}) {
  return (
    <SessionContext.Provider value={testSession(user)}>{children}</SessionContext.Provider>
  );
}

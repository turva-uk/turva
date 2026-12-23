/**
 * Who is signed in, for the whole application.
 *
 * The session lives on the server, in a cookie Django owns. This provider
 * holds only what the server last told us, and asks it on boot.
 *
 * That is a deliberate change from the frontend this replaces, which cached
 * the user in `localStorage` and trusted it. Two problems with that, and the
 * second is the serious one: the cached copy survives the session expiring, so
 * the interface shows a signed-in user who is not; and `localStorage` is
 * readable by any script on the origin, so a cached clinical safety identity
 * sits there for anything that gets injected. Asking the server costs one
 * request at startup.
 *
 * The same answer says which set of risk colours the deployment draws in,
 * which the provider puts on the page (`lib/riskColourSet.ts`). A failed
 * read leaves the set the page already has.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { ApiError, api } from "../api/client";
import { applyRiskColourSet, riskColourSetFrom } from "../lib/riskColourSet";
import type { RegistrationInput, Session, User } from "../api/types";
import { SessionContext } from "./sessionContext";
import type { SessionValue } from "./sessionContext";

const RETRY_DELAYS = [1_000, 3_000, 7_000];
const SESSION_TIMEOUT = 10_000;

interface PendingRead {
  controller: AbortController;
  timeout: ReturnType<typeof setTimeout>;
  promise: Promise<void>;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<SessionValue["status"]>("loading");
  const [unavailable, setUnavailable] = useState(false);
  const [checking, setChecking] = useState(false);
  const [failures, setFailures] = useState(0);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const generation = useRef(0);
  const pending = useRef<PendingRead | null>(null);
  const signingOutNow = useRef<Promise<void> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stopReads = useCallback(() => {
    generation.current += 1;
    clearTimeout(retryTimer.current);
    if (pending.current) {
      clearTimeout(pending.current.timeout);
      pending.current.controller.abort();
      pending.current = null;
    }
  }, []);

  const acceptSession = useCallback(
    (nextUser: User | null) => {
      // A session read started before a successful account action must not
      // replace its result, even if the aborted read still delivers a reply.
      stopReads();
      setUser(nextUser);
      if (nextUser) setSignedOut(false);
      setStatus("ready");
      setUnavailable(false);
      setChecking(false);
      setFailures(0);
    },
    [stopReads],
  );

  /**
   * Ask the server who is signed in.
   *
   * A retry joins a read that is already running, so pressing "Try again"
   * twice never sends two requests. A fresh read abandons it instead: a read
   * that started before a save cannot see that save, so sharing it would
   * show the old session, such as an email still unconfirmed.
   */
  const read = useCallback(
    (fresh: boolean): Promise<void> => {
      if (pending.current) {
        if (!fresh) return pending.current.promise;
        stopReads();
      }

      clearTimeout(retryTimer.current);
      const current = ++generation.current;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), SESSION_TIMEOUT);
      setChecking(true);
      const promise = api
        .get<Session>("/auth/session/", controller.signal)
        .then((session) => {
          if (current !== generation.current) return;
          if (
            !session ||
            (session.authenticated === false
              ? session.user !== null
              : session.authenticated !== true ||
                !session.user ||
                typeof session.user !== "object" ||
                Array.isArray(session.user))
          ) {
            throw new Error("Invalid session response");
          }
          setUser(session.user);
          if (session.user) setSignedOut(false);
          applyRiskColourSet(riskColourSetFrom(session.display));
          setStatus("ready");
          setUnavailable(false);
          setFailures(0);
        })
        .catch((error: unknown) => {
          if (current !== generation.current) return;
          if (error instanceof ApiError && error.isUnauthenticated) {
            setUser(null);
            setStatus("ready");
            setUnavailable(false);
            setFailures(0);
          } else {
            // An outage is not sign-out. Keep a resolved page mounted so a
            // background/profile refresh cannot discard its unsaved draft.
            setUnavailable(true);
            setStatus((previous) => (previous === "ready" ? previous : "unavailable"));
            setFailures((count) => count + 1);
          }
        })
        .finally(() => {
          clearTimeout(timeout);
          if (current === generation.current) {
            pending.current = null;
            setChecking(false);
          }
        });
      pending.current = { controller, timeout, promise };

      return promise;
    },
    [stopReads],
  );

  const refresh = useCallback(() => read(true), [read]);
  const retry = useCallback(() => read(false), [read]);

  useEffect(() => {
    // Also sets the CSRF cookie, which is what makes the first login POST
    // possible. Without this call the login request would have no token to
    // send and would be refused - and the failure would appear at the login
    // screen rather than here, where the cause is.
    //
    // Reading the session is the subscribe-to-an-external-system case, not
    // derived state. Cleanup also makes Strict Mode's abandoned read harmless.
    void retry();
    return stopReads;
  }, [retry, stopReads]);

  useEffect(() => {
    const delay = RETRY_DELAYS[failures - 1];
    if (!unavailable || checking || delay === undefined) return;
    // Only this idempotent GET retries automatically, never a save or any
    // other account action. Manual retries share the same outstanding read.
    retryTimer.current = setTimeout(() => {
      void retry();
    }, delay);
    return () => clearTimeout(retryTimer.current);
  }, [unavailable, checking, failures, retry]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const session = await api.post<Session>("/auth/login/", { email, password });
      if (!session.user) throw new Error("Invalid session response");

      acceptSession(session.user);
      setSignOutError(null);

      return session.user;
    },
    [acceptSession],
  );

  const register = useCallback(
    async (details: RegistrationInput) => {
      const session = await api.post<Session & { confirmation_email_sent: boolean }>(
        "/auth/register/",
        details,
      );
      acceptSession(session.user);
      setSignOutError(null);
      return session.confirmation_email_sent;
    },
    [acceptSession],
  );

  const signOut = useCallback(() => {
    // A second press before React draws the button disabled joins the
    // sign-out already running. Sending another could fail once the first
    // has ended the session, and report "not signed out" to someone who is.
    if (signingOutNow.current) return signingOutNow.current;

    async function send(): Promise<void> {
      setSigningOut(true);
      setSignOutError(null);
      try {
        await api.post<Session>("/auth/logout/");
        // Set with the user, in the same render, so the page guard never
        // sees a signed-out person without knowing they signed out on purpose.
        setSignedOut(true);
        acceptSession(null);
      } catch (error) {
        // Never claim a logout succeeded while the server session may still be
        // usable on a shared workstation. Keep the user visible and offer retry.
        setSignOutError(
          error instanceof ApiError
            ? error.message
            : "Could not sign out. Please try again before leaving this computer.",
        );
      } finally {
        setSigningOut(false);
        signingOutNow.current = null;
      }
    }

    signingOutNow.current = send();

    return signingOutNow.current;
  }, [acceptSession]);

  const value = useMemo<SessionValue>(
    () => ({
      user,
      loading: status === "loading",
      status,
      unavailable,
      checking,
      signIn,
      register,
      signOut,
      signOutError,
      signingOut,
      signedOut,
      refresh,
      retry,
    }),
    [
      user,
      status,
      unavailable,
      checking,
      signIn,
      register,
      signOut,
      signOutError,
      signingOut,
      signedOut,
      refresh,
      retry,
    ],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}

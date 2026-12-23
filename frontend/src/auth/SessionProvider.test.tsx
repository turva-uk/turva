import { act, render, screen } from "@testing-library/react";
import { StrictMode, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, api } from "../api/client";
import type { Session, User } from "../api/types";
import { SessionProvider } from "./SessionProvider";
import { useSession } from "./useSession";

const person = { id: "fictional-user", full_name: "Anita Patel" } as User;
const signedIn: Session = { authenticated: true, user: person };
const signedOut: Session = { authenticated: false, user: null };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

let session: ReturnType<typeof useSession>;
function Probe() {
  const current = useSession();
  useEffect(() => {
    session = current;
  }, [current]);
  return <p>{current.user?.full_name ?? "No user"}</p>;
}

async function start() {
  const view = render(
    <SessionProvider>
      <Probe />
    </SessionProvider>,
  );
  await act(async () => {});
  return view;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("session reads", () => {
  it.each([0, 403, 429, 500, 502])(
    "does not turn a %s failure into sign-out",
    async (status) => {
      vi.spyOn(api, "get").mockRejectedValue(new ApiError(status, "Fictional failure"));
      await start();
      expect(session.status).toBe("unavailable");
      expect(session.unavailable).toBe(true);
      expect(session.loading).toBe(false);
    },
  );

  it.each(["no user", "401"])("accepts confirmed sign-out: %s", async (kind) => {
    const get = vi.spyOn(api, "get");
    if (kind === "401") get.mockRejectedValue(new ApiError(401, "Signed out"));
    else get.mockResolvedValue(signedOut);
    await start();
    expect(session.status).toBe("ready");
    expect(session.user).toBeNull();
    expect(session.unavailable).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each([
    {},
    null,
    { authenticated: true, user: null },
    { authenticated: false, user: person },
  ])(
    "treats a malformed response as unavailable, not confirmed sign-out: %j",
    async (response) => {
      vi.spyOn(api, "get").mockResolvedValue(response);
      await start();
      expect(session.status).toBe("unavailable");
    },
  );

  it("makes three spaced automatic retries, then stops", async () => {
    const get = vi.spyOn(api, "get").mockRejectedValue(new ApiError(0, "Offline"));
    await start();
    expect(get).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(999));
    expect(get).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(get).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(get).toHaveBeenCalledTimes(3);
    await act(() => vi.advanceTimersByTimeAsync(7_000));
    expect(get).toHaveBeenCalledTimes(4);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(get).toHaveBeenCalledTimes(4);
    expect(session.status).toBe("unavailable");
  });

  it("stops retrying once the server answers", async () => {
    const get = vi
      .spyOn(api, "get")
      .mockRejectedValueOnce(new ApiError(502, "Restarting"))
      .mockResolvedValue(signedIn);
    await start();
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(session.status).toBe("ready");
    expect(screen.getByText("Anita Patel")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("shares an outstanding read instead of starting parallel retries", async () => {
    const reply = deferred<Session>();
    const get = vi.spyOn(api, "get").mockReturnValue(reply.promise);
    await start();
    act(() => {
      void session.retry();
      void session.retry();
    });
    expect(get).toHaveBeenCalledTimes(1);
    await act(async () => {
      reply.resolve(signedIn);
    });
    expect(session.checking).toBe(false);
  });

  it("starts a new read for a refresh while a retry is still waiting", async () => {
    // A person confirms their email while an automatic retry, started before
    // the confirmation, is still waiting for its reply.
    const before: User = { ...person, is_verified: false };
    const after: User = { ...person, is_verified: true };
    const older = deferred<Session>();
    const newer = deferred<Session>();
    const get = vi
      .spyOn(api, "get")
      .mockRejectedValueOnce(new ApiError(502, "Restarting"))
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);
    await start();
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(get).toHaveBeenCalledTimes(2);

    let refreshed = false;
    act(() => {
      void session.refresh().then(() => {
        refreshed = true;
      });
    });

    expect(get).toHaveBeenCalledTimes(3);
    expect(get.mock.calls[1]?.[1]?.aborted).toBe(true);

    await act(async () => {
      newer.resolve({ authenticated: true, user: after });
    });
    await act(async () => {
      older.resolve({ authenticated: true, user: before });
    });

    expect(refreshed).toBe(true);
    expect(session.user).toBe(after);
    expect(session.checking).toBe(false);
  });

  it("keeps the last confirmed identity and ready state on a failed refresh", async () => {
    vi.spyOn(api, "get")
      .mockResolvedValueOnce(signedIn)
      .mockRejectedValue(new ApiError(0, "Offline"));
    await start();
    await act(async () => {
      await session.refresh();
    });
    expect(session.user).toBe(person);
    expect(session.status).toBe("ready");
    expect(session.unavailable).toBe(true);
    expect(session.loading).toBe(false);
  });

  it("aborts an unanswered session request after ten seconds", async () => {
    vi.spyOn(api, "get").mockImplementation(
      (_path, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new ApiError(0, "Timed out")));
        }),
    );
    await start();
    expect(session.loading).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(session.status).toBe("unavailable");
    expect(session.checking).toBe(false);
  });

  it("cancels scheduled retries when unmounted", async () => {
    const get = vi.spyOn(api, "get").mockRejectedValue(new ApiError(0, "Offline"));
    const view = await start();
    view.unmount();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("aborts its in-flight read on unmount", async () => {
    const get = vi.spyOn(api, "get").mockReturnValue(new Promise(() => {}));
    const view = await start();
    const signal = get.mock.calls[0]?.[1];
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });

  it("ignores Strict Mode's abandoned first read", async () => {
    const abandoned = deferred<Session>();
    const get = vi
      .spyOn(api, "get")
      .mockReturnValueOnce(abandoned.promise)
      .mockResolvedValue(signedIn);
    render(
      <StrictMode>
        <SessionProvider>
          <Probe />
        </SessionProvider>
      </StrictMode>,
    );
    await act(async () => {});
    await act(async () => {
      abandoned.resolve(signedOut);
    });
    expect(get.mock.calls[0]?.[1]?.aborted).toBe(true);
    expect(session.user).toBe(person);
  });

  it("allows a manual retry after exhausting the automatic budget", async () => {
    const get = vi.spyOn(api, "get").mockRejectedValue(new ApiError(0, "Offline"));
    await start();
    for (const delay of [1_000, 3_000, 7_000]) {
      await act(() => vi.advanceTimersByTimeAsync(delay));
    }
    expect(get).toHaveBeenCalledTimes(4);
    get.mockResolvedValue(signedIn);
    await act(async () => {
      await session.retry();
    });
    expect(get).toHaveBeenCalledTimes(5);
    expect(session.user).toBe(person);
  });

  it("accepts an expired session on a later refresh", async () => {
    vi.spyOn(api, "get")
      .mockResolvedValueOnce(signedIn)
      .mockRejectedValue(new ApiError(401, "Expired"));
    await start();
    await act(async () => {
      await session.refresh();
    });
    expect(session.user).toBeNull();
    expect(session.unavailable).toBe(false);
  });
});

describe("risk colours", () => {
  afterEach(() => {
    delete document.documentElement.dataset["riskColours"];
  });

  it.each([
    ["nhs", { ...signedIn, display: { risk_colours: "nhs" } }],
    ["colour-blind", { ...signedIn, display: { risk_colours: "colour-blind" } }],
    ["colour-blind", { ...signedOut, display: { risk_colours: "nhs-exact" } }],
    ["colour-blind", signedIn],
  ] as const)("marks the page %s from the session", async (expected, answer) => {
    vi.spyOn(api, "get").mockResolvedValue(answer);
    await start();

    expect(document.documentElement).toHaveAttribute("data-risk-colours", expected);
  });

  it("draws the signed-out page in the deployment's set too", async () => {
    vi.spyOn(api, "get").mockResolvedValue({ ...signedOut, display: { risk_colours: "nhs" } });
    await start();

    expect(document.documentElement).toHaveAttribute("data-risk-colours", "nhs");
  });

  it("keeps the set it has when a later read fails", async () => {
    const get = vi
      .spyOn(api, "get")
      .mockResolvedValueOnce({ ...signedIn, display: { risk_colours: "nhs" } });
    await start();
    get.mockRejectedValue(new ApiError(500, "Fictional failure"));
    await act(() => session.refresh());

    expect(session.unavailable).toBe(true);
    expect(document.documentElement).toHaveAttribute("data-risk-colours", "nhs");
  });
});

describe("session reads racing with deliberate account actions", () => {
  it.each(["sign in", "register", "sign out"])(
    "ignores an older read after %s succeeds",
    async (action) => {
      const reply = deferred<Session>();
      vi.spyOn(api, "get").mockReturnValue(reply.promise);
      vi.spyOn(api, "post").mockResolvedValue({ ...signedIn, confirmation_email_sent: true });
      await start();
      await act(async () => {
        if (action === "sign out") await session.signOut();
        else if (action === "sign in")
          await session.signIn("anita@example.com", "fictional-password");
        else
          await session.register({
            email: "anita@example.com",
            password: "fictional-password",
            first_name: "Anita",
            last_name: "Patel",
            organisation: "Fictional Federation",
          });
      });
      await act(async () => {
        reply.resolve(action === "sign out" ? signedIn : signedOut);
      });
      expect(session.user).toBe(action === "sign out" ? null : person);
      expect(session.status).toBe("ready");
    },
  );

  it("does not claim a failed sign-out succeeded", async () => {
    vi.spyOn(api, "get").mockResolvedValue(signedIn);
    vi.spyOn(api, "post").mockRejectedValue(new ApiError(503, "Unavailable"));
    await start();
    await act(async () => {
      await session.signOut();
    });
    expect(session.user).toBe(person);
    expect(session.signOutError).toBe("Unavailable");
  });

  it("sends one sign-out when Sign out is pressed twice before the page redraws", async () => {
    vi.spyOn(api, "get").mockResolvedValue(signedIn);
    const reply = deferred<Session>();
    const post = vi.spyOn(api, "post").mockReturnValue(reply.promise);
    await start();
    const signOut = session.signOut;

    await act(async () => {
      // Both presses read the same `signOut`, as two clicks do before React
      // has drawn the disabled button.
      const first = signOut();
      const second = signOut();
      reply.resolve(signedOut);
      await Promise.all([first, second]);
    });

    expect(post).toHaveBeenCalledOnce();
    expect(session.user).toBeNull();
    expect(session.signOutError).toBeNull();
  });

  it("records a sign-out on purpose until someone signs in again", async () => {
    vi.spyOn(api, "get").mockResolvedValue(signedIn);
    const post = vi.spyOn(api, "post").mockResolvedValue(signedOut);
    await start();

    expect(session.signedOut).toBe(false);

    await act(async () => {
      await session.signOut();
    });

    expect(session.user).toBeNull();
    expect(session.signedOut).toBe(true);

    post.mockResolvedValue(signedIn);
    await act(async () => {
      await session.signIn("anita@example.com", "fictional-password");
    });

    expect(session.user).toBe(person);
    expect(session.signedOut).toBe(false);
  });

  it("resolves a sign-in to the person signed in", async () => {
    vi.spyOn(api, "get").mockResolvedValue(signedOut);
    vi.spyOn(api, "post").mockResolvedValue(signedIn);
    await start();

    let answer: unknown;
    await act(async () => {
      answer = await session.signIn("anita@example.com", "fictional-password");
    });

    expect(answer).toBe(person);
  });

  it("refuses a sign-in reply that names nobody", async () => {
    vi.spyOn(api, "get").mockResolvedValue(signedOut);
    vi.spyOn(api, "post").mockResolvedValue(signedOut);
    await start();

    await act(async () => {
      await expect(session.signIn("anita@example.com", "fictional-password")).rejects.toThrow(
        "Invalid session response",
      );
    });

    expect(session.user).toBeNull();
  });

  it("does not record a failed sign-out as a sign-out", async () => {
    vi.spyOn(api, "get").mockResolvedValue(signedIn);
    vi.spyOn(api, "post").mockRejectedValue(new ApiError(503, "Unavailable"));
    await start();

    await act(async () => {
      await session.signOut();
    });

    expect(session.signedOut).toBe(false);
  });

  it("does not record a session that ended on its own as a sign-out", async () => {
    const get = vi.spyOn(api, "get").mockResolvedValue(signedIn);
    await start();

    get.mockRejectedValue(new ApiError(401, "Not signed in"));
    await act(() => session.refresh());

    expect(session.user).toBeNull();
    expect(session.signedOut).toBe(false);
  });

  it("cancels automatic reads after a successful sign-in", async () => {
    const get = vi.spyOn(api, "get").mockRejectedValue(new ApiError(0, "Offline"));
    vi.spyOn(api, "post").mockResolvedValue(signedIn);
    await start();
    await act(async () => {
      await session.signIn("anita@example.com", "fictional-password");
    });
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(get).toHaveBeenCalledTimes(1);
    expect(session.user).toBe(person);
  });
});

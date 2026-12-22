import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { INBOX_REFRESH_MS, inboxChanged, onInboxCountChanged } from "./inbox";
import { useInbox } from "./useInbox";

function answer(count: number) {
  return new Response(
    JSON.stringify({
      total: count,
      sources: count ? [{ source: "delegation_notice", kind: "notice", count }] : [],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

/** Render the hook inside a router, and hand back a way to change page. */
function renderInbox(enabled = true) {
  let navigate: ((path: string) => void) | undefined;
  function Capture({ children }: { children: ReactNode }) {
    const go = useNavigate();
    navigate = (path) => void go(path);
    return children;
  }
  const result = renderHook(() => useInbox(enabled), {
    wrapper: ({ children }) => {
      const router = createMemoryRouter(
        [{ path: "*", element: <Capture>{children}</Capture> }],
        { initialEntries: ["/safety-files"] },
      );
      return <RouterProvider router={router} />;
    },
  });

  return {
    ...result,
    goTo(path: string) {
      act(() => navigate?.(path));
    },
  };
}

function visibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  document.dispatchEvent(new Event("visibilitychange"));
}

/** Let the fetch and its handlers settle. */
async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  fetchMock = vi.fn(async () => answer(2));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useInbox", () => {
  it("asks once on mounting, and gives the total", async () => {
    const { result } = renderInbox();
    await settle();

    expect(result.current).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(/\/inbox\/$/);
  });

  it("asks again after a minute while the tab is visible", async () => {
    renderInbox();
    await settle();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INBOX_REFRESH_MS);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("asks nothing while the tab is hidden, and at once when it is shown again", async () => {
    renderInbox();
    await settle();
    act(() => visibility("hidden"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INBOX_REFRESH_MS * 3);
    });
    const whileHidden = fetchMock.mock.calls.length;
    act(() => visibility("visible"));
    await settle();

    expect(whileHidden).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("asks again on a change of page, and when a page says it dealt with something", async () => {
    const { goTo } = renderInbox();
    await settle();

    goTo("/inbox");
    await settle();
    act(() => inboxChanged());
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps the last count, and says nothing, when a fetch fails", async () => {
    const { result } = renderInbox();
    await settle();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    act(() => inboxChanged());
    await settle();

    expect(result.current).toBe(2);
  });

  it("says the count changed only when an answer differs from the one before", async () => {
    const changed = vi.fn();
    const stop = onInboxCountChanged(changed);
    renderInbox();
    await settle();

    act(() => inboxChanged());
    await settle();
    fetchMock.mockImplementation(async () => answer(3));
    act(() => inboxChanged());
    await settle();
    stop();

    // The first answer, 2, and the same again, say nothing; 3 does.
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("counts nothing when the server says nothing is waiting", async () => {
    fetchMock.mockImplementation(async () => answer(0));
    const { result } = renderInbox();
    await settle();

    expect(result.current).toBe(0);
  });

  it("asks nothing while it is not enabled", async () => {
    const { result } = renderInbox(false);
    await settle();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(INBOX_REFRESH_MS);
    });

    expect(result.current).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

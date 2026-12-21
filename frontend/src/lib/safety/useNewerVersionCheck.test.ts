/**
 * useNewerVersionCheck: an open editor or form asks now and then, and when
 * the person comes back, whether somebody saved a newer version.
 */

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NEWER_VERSION_CHECK_MS, useNewerVersionCheck } from "./useNewerVersionCheck";

type Ask = (signal: AbortSignal) => Promise<string | null>;

let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Let the answers already given reach the hook. */
async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

function checking(ask: Ask, enabled = true) {
  const onNewer = vi.fn<(found: string) => void>();
  const view = renderHook(
    (props: { enabled: boolean; ask: Ask }) =>
      useNewerVersionCheck({ enabled: props.enabled, ask: props.ask, onNewer }),
    { initialProps: { enabled, ask } },
  );

  return { onNewer, ...view };
}

describe("useNewerVersionCheck", () => {
  it("asks once a minute has passed, and tells the page what it found", async () => {
    const ask = vi.fn<Ask>().mockResolvedValue("a newer save");
    const { onNewer } = checking(ask);

    act(() => {
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS - 1_000);
    });
    expect(ask).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    await settle();

    expect(ask).toHaveBeenCalledTimes(1);
    expect(onNewer).toHaveBeenCalledExactlyOnceWith("a newer save");
    expect(NEWER_VERSION_CHECK_MS).toBe(60_000);
  });

  it("asks when the window gains focus and when the tab is shown again", async () => {
    const ask = vi.fn<Ask>().mockResolvedValue(null);
    const { onNewer } = checking(ask);

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    act(() => {
      visibility = "visible";
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await settle();

    expect(ask).toHaveBeenCalledTimes(2);
    // Nothing newer was found, so the page is told nothing.
    expect(onNewer).not.toHaveBeenCalled();
  });

  it("never asks while the tab is hidden", () => {
    const ask = vi.fn<Ask>().mockResolvedValue("a newer save");
    checking(ask);
    visibility = "hidden";

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS * 3);
    });

    expect(ask).not.toHaveBeenCalled();
  });

  it("says nothing when a check fails", async () => {
    const ask = vi.fn<Ask>().mockRejectedValue(new Error("The fictional network is down."));
    const { onNewer } = checking(ask);

    act(() => {
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS);
    });
    await settle();

    expect(ask).toHaveBeenCalledTimes(1);
    expect(onNewer).not.toHaveBeenCalled();
  });

  it("aborts a check still running when the next one starts, and ignores its answer", async () => {
    const signals: AbortSignal[] = [];
    let answerFirst: (found: string) => void = () => undefined;
    const ask = vi
      .fn<Ask>()
      .mockImplementationOnce(
        (signal) =>
          new Promise((resolve) => {
            signals.push(signal);
            answerFirst = resolve;
          }),
      )
      .mockImplementationOnce((signal) => {
        signals.push(signal);

        return Promise.resolve(null);
      });
    const { onNewer } = checking(ask);

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    answerFirst("a stale answer");
    await settle();

    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    expect(onNewer).not.toHaveBeenCalled();
  });

  it("does not ask while turned off, and stops when turned off or unmounted", () => {
    const ask = vi.fn<Ask>().mockResolvedValue(null);
    const { rerender, unmount } = checking(ask, false);

    act(() => {
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS);
    });
    expect(ask).not.toHaveBeenCalled();

    rerender({ enabled: true, ask });
    act(() => {
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS);
    });
    expect(ask).toHaveBeenCalledTimes(1);

    rerender({ enabled: false, ask });
    act(() => {
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS);
      window.dispatchEvent(new Event("focus"));
    });
    expect(ask).toHaveBeenCalledTimes(1);

    rerender({ enabled: true, ask });
    unmount();
    act(() => {
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS);
    });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("starts again with a new question, as when the page holds a newer version", () => {
    const first = vi.fn<Ask>().mockResolvedValue(null);
    const second = vi.fn<Ask>().mockResolvedValue(null);
    const { rerender } = checking(first);

    act(() => {
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS / 2);
    });
    rerender({ enabled: true, ask: second });
    act(() => {
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS / 2);
    });

    // The clock started again with the new question.
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(NEWER_VERSION_CHECK_MS / 2);
    });
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });
});

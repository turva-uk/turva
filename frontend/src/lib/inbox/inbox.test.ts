import { describe, expect, it, vi } from "vitest";

import {
  inboxChanged,
  inboxCountChanged,
  inboxTotal,
  onInboxChanged,
  onInboxCountChanged,
} from "./inbox";

describe("inboxTotal", () => {
  it("adds up the count from each source this client knows", () => {
    expect(
      inboxTotal({
        total: 3,
        sources: [{ source: "delegation_notice", kind: "notice", count: 3 }],
      }),
    ).toBe(3);
  });

  it("adds the evidence tasks to the delegation notices", () => {
    expect(
      inboxTotal({
        total: 4,
        sources: [
          { source: "delegation_notice", kind: "notice", count: 1 },
          { source: "evidence_to_decide", kind: "task", count: 2 },
          { source: "evidence_returned", kind: "task", count: 1 },
        ],
      }),
    ).toBe(4);
  });

  it("leaves out a source this client does not know", () => {
    expect(
      inboxTotal({
        total: 5,
        sources: [
          { source: "delegation_notice", kind: "notice", count: 2 },
          { source: "something_new", kind: "task", count: 3 },
        ],
      }),
    ).toBe(2);
  });

  it.each([
    ["nothing", undefined],
    ["null", null],
    ["a string", "3"],
    ["no sources", { total: 3 }],
    ["sources that are not a list", { total: 3, sources: "delegation_notice" }],
  ])("counts %s as nothing", (_name, answer) => {
    expect(inboxTotal(answer)).toBe(0);
  });

  it.each([
    ["a count that is not a number", "2"],
    ["a count that is not whole", 2.5],
    ["a negative count", -1],
    ["a count of nothing", Number.NaN],
  ])("leaves out %s", (_name, count) => {
    expect(
      inboxTotal({ sources: [{ source: "delegation_notice", kind: "notice", count }] }),
    ).toBe(0);
  });

  it("leaves out a source of an unknown kind", () => {
    expect(
      inboxTotal({ sources: [{ source: "delegation_notice", kind: "reminder", count: 2 }] }),
    ).toBe(0);
  });
});

describe("inboxChanged", () => {
  it("tells every listener, until it stops listening", () => {
    const listener = vi.fn();
    const stop = onInboxChanged(listener);

    inboxChanged();
    stop();
    inboxChanged();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("inboxCountChanged", () => {
  it("tells every listener, until it stops listening, and is not inboxChanged", () => {
    const listener = vi.fn();
    const other = vi.fn();
    const stop = onInboxCountChanged(listener);
    const stopOther = onInboxChanged(other);

    inboxCountChanged();
    stop();
    inboxCountChanged();
    stopOther();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });
});

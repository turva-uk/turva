import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { isResponsiblePeople } from "@/lib/safety";

import { UNREADABLE_PEOPLE, useResponsiblePeople } from "./useResponsiblePeople";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const TEAM = {
  people: [{ name: "Dr Anita Patel", email: "a.patel@riverbank.example.nhs.uk" }],
  head_sha: "a".repeat(40),
};

afterEach(() => vi.unstubAllGlobals());

it("asks the file's own route, and hands back its people", async () => {
  const fetcher = vi.fn(async () => json(TEAM));
  vi.stubGlobal("fetch", fetcher);

  const { result } = renderHook(() => useResponsiblePeople("bp-at-home"));

  expect(result.current).toEqual({ state: "loading" });
  await waitFor(() => expect(result.current).toEqual({ state: "ready", people: TEAM.people }));
  expect(String(fetcher.mock.calls[0]?.at(0))).toMatch(
    /\/safety-files\/bp-at-home\/responsible-people\/$/,
  );
});

it("hands back the same choices on every draw until the list changes", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => json(TEAM)),
  );

  const { result, rerender } = renderHook(() => useResponsiblePeople("bp-at-home"));
  await waitFor(() => expect(result.current.state).toBe("ready"));
  const first = result.current;

  rerender();

  expect(result.current).toBe(first);
});

it("reports a failure to load, never an empty team", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => json({ detail: "Not found." }, 404)),
  );

  const { result } = renderHook(() => useResponsiblePeople("bp-at-home"));

  await waitFor(() => expect(result.current.state).toBe("failed"));
});

it("reports a list it cannot read, rather than trusting it", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => json({ people: [{ name: "No address" }], head_sha: "a".repeat(40) })),
  );

  const { result } = renderHook(() => useResponsiblePeople("bp-at-home"));

  await waitFor(() =>
    expect(result.current).toEqual({ state: "failed", message: UNREADABLE_PEOPLE }),
  );
});

it.each([
  ["no head", { people: [] }],
  ["people not a list", { people: "Anita", head_sha: "a" }],
  ["a blank address", { people: [{ name: "Anita", email: "" }], head_sha: "a" }],
  ["a name that is not text", { people: [{ name: 1, email: "a@b.test" }], head_sha: "a" }],
  ["nothing", null],
])("does not read a list with %s", (_name, value) => {
  expect(isResponsiblePeople(value)).toBe(false);
});

it("reads an empty team and an account with no name", () => {
  expect(isResponsiblePeople({ people: [], head_sha: "a" })).toBe(true);
  expect(
    isResponsiblePeople({ people: [{ name: "", email: "a@b.test" }], head_sha: "a" }),
  ).toBe(true);
});

import { describe, expect, it } from "vitest";

import { testUser } from "@/test/session";

import { signedInDestination } from "./signedInDestination";

const confirmed = testUser();

function from(pathname: unknown, search: unknown = "", hash: unknown = "") {
  return { from: { pathname, search, hash } };
}

describe("signedInDestination", () => {
  it("returns the page asked for, with its search and hash", () => {
    expect(
      signedInDestination(
        confirmed,
        from("/safety-files/demo/hazards/HAZ-001/edit", "?tab=risk", "#severity"),
      ),
    ).toBe("/safety-files/demo/hazards/HAZ-001/edit?tab=risk#severity");
  });

  it("accepts a saved page with no search or hash at all", () => {
    expect(signedInDestination(confirmed, { from: { pathname: "/settings/profile" } })).toBe(
      "/settings/profile",
    );
  });

  it.each([
    ["no state", undefined],
    ["null state", null],
    ["a string", "/safety-files/demo"],
    ["a list", [from("/safety-files/demo")]],
    ["no from", { other: true }],
    ["from as a string", { from: "/safety-files/demo" }],
    ["from with no pathname", { from: { search: "?a" } }],
    ["a number for a pathname", from(7)],
    ["another site, by //", from("//evil.example/path")],
    ["another site, by /\\", from("/\\evil.example/path")],
    ["a full address", from("https://evil.example/")],
    ["another site, by a tab a browser drops", from("/\t/evil.example/path")],
    ["a newline in the path", from("/safety-files\n/evil")],
    ["a relative path", from("safety-files")],
    ["an empty path", from("")],
    ["the sign-in page", from("/login")],
    ["below the sign-in page", from("/login/again")],
    ["a search without ?", from("/safety-files", "tab=risk")],
    ["a hash without #", from("/safety-files", "", "severity")],
    ["a search that is not text", from("/safety-files", 3)],
  ])("falls back to the safety files list for %s", (_name, state) => {
    expect(signedInDestination(confirmed, state)).toBe("/safety-files");
  });

  it("sends a person who has not confirmed their email to confirm it first", () => {
    const unconfirmed = testUser({ is_verified: false });

    expect(signedInDestination(unconfirmed, from("/settings/profile"))).toBe("/verify-email");
    expect(signedInDestination(unconfirmed, undefined)).toBe("/verify-email");
  });
});

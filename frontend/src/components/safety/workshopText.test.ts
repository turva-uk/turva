/**
 * workshopText tests for who attended: the members chosen, then the names
 * typed for Other, split at commas, trimmed and each listed once.
 */

import { describe, expect, it } from "vitest";

import { OTHER_ATTENDEES, attendeeList, otherAttendees } from "./workshopText";

describe("otherAttendees", () => {
  it("splits at commas, trims each name and leaves out the empty ones", () => {
    expect(otherAttendees(" Fictional Visitor ,, Fictional Guest , ")).toEqual([
      "Fictional Visitor",
      "Fictional Guest",
    ]);
  });

  it("finds no names in blank text", () => {
    expect(otherAttendees(" , ")).toEqual([]);
  });
});

describe("attendeeList", () => {
  it("lists the members chosen, then the names typed for Other, each once", () => {
    expect(
      attendeeList(
        ["Fictional Sam Okafor", OTHER_ATTENDEES],
        "Fictional Visitor, Fictional Sam Okafor",
      ),
    ).toEqual(["Fictional Sam Okafor", "Fictional Visitor"]);
  });

  it("ignores names typed for Other once Other is taken off", () => {
    expect(attendeeList(["Fictional Sam Okafor"], "Fictional Visitor")).toEqual([
      "Fictional Sam Okafor",
    ]);
  });

  it("never sends the Other choice itself", () => {
    expect(attendeeList([OTHER_ATTENDEES], "Fictional Visitor")).toEqual(["Fictional Visitor"]);
  });
});

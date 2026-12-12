/**
 * teamSaved tests: what the safety file's page says after a team is saved.
 */

import { describe, expect, it } from "vitest";
import { isTeamSavedState, teamSavedMessage, teamSavedState } from "./teamSaved";

const SAVED = {
  adopted: true,
  fileName: "Fictional deployment",
  organisation: "Riverbank Health Federation",
  accountable: "Dr Anita Patel",
};

describe("teamSavedMessage", () => {
  it("says an adopted file is now in its organisation, with its accountable CSO", () => {
    expect(teamSavedMessage(SAVED)).toEqual({
      title: "Adopted into the organisation",
      description:
        "Fictional deployment is now in Riverbank Health Federation, with Dr Anita Patel as its accountable CSO.",
    });
  });

  it("names the accountable CSO after a later team change", () => {
    expect(teamSavedMessage({ ...SAVED, adopted: false })).toEqual({
      title: "File team saved",
      description:
        "Dr Anita Patel is the accountable CSO for Fictional deployment, in Riverbank Health Federation.",
    });
  });
});

describe("isTeamSavedState", () => {
  it("reads back the state the team page sends", () => {
    expect(isTeamSavedState(teamSavedState(SAVED))).toBe(true);
  });

  it.each([
    ["nothing", null],
    ["another page's state", { decided: {} }],
    ["a saved team with a field missing", { teamSaved: { adopted: true, fileName: "A" } }],
    [
      "a saved team with a field of the wrong type",
      { teamSaved: { ...SAVED, adopted: "yes" } },
    ],
  ])("refuses %s", (_name, state) => {
    expect(isTeamSavedState(state)).toBe(false);
  });
});

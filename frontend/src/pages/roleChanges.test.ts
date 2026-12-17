import { describe, expect, it } from "vitest";

import type { OrganisationMember } from "../api/types";
import { whatChanged } from "./roleChanges";

const member: OrganisationMember = {
  id: "membership-7",
  user_id: "user-7",
  name: "Fictional Member",
  email: "member@example.org",
  active: true,
  is_administrator: false,
  is_cso: false,
  eligible_cso: false,
  appointment_id: null,
  profile_declared: true,
  revision: 3,
};

const kept = { active: true, is_administrator: false, is_cso: false };

describe("whatChanged", () => {
  it.each([
    [
      "an appointment",
      member,
      { ...kept, is_cso: true },
      "Fictional Member is now an appointed Clinical Safety Officer.",
    ],
    [
      "an appointment taken away",
      { ...member, is_cso: true },
      kept,
      "Fictional Member is no longer an appointed Clinical Safety Officer. Their private file access has been removed.",
    ],
    [
      "an administrator made",
      member,
      { ...kept, is_administrator: true },
      "Fictional Member is now an administrator.",
    ],
    [
      "an administrator removed",
      { ...member, is_administrator: true },
      kept,
      "Fictional Member is no longer an administrator.",
    ],
    [
      "a membership ended, whatever else went with it",
      { ...member, is_administrator: true, is_cso: true },
      { active: false, is_administrator: false, is_cso: false },
      "Fictional Member is no longer a member of this organisation. Their private file access has been removed.",
    ],
    ["nothing", member, kept, "No role changed."],
  ])("says %s in a sentence", (_, before, values, said) => {
    expect(whatChanged(before, values)).toBe(said);
  });

  it("says two changes in one save, a sentence each", () => {
    expect(whatChanged(member, { active: true, is_administrator: true, is_cso: true })).toBe(
      "Fictional Member is now an appointed Clinical Safety Officer. Fictional Member is now an administrator.",
    );
  });

  it("says private file access went only when access ends", () => {
    // Making someone a CSO or an administrator, or taking administration
    // away, leaves their access to private files as it was.
    for (const [before, values] of [
      [member, { ...kept, is_cso: true }],
      [member, { ...kept, is_administrator: true }],
      [{ ...member, is_administrator: true }, kept],
    ] as const) {
      expect(whatChanged(before, values)).not.toContain("private file access");
    }
  });
});

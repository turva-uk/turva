/**
 * rolesChanged tests: what an organisation's page says after a member's roles are saved.
 */

import { describe, expect, it } from "vitest";

import { rolesChanged, type Roles } from "./rolesChanged";

const NAME = "Fictional Joseph Okafor";
const MEMBER: Roles = { active: true, is_administrator: false, is_cso: false };
const CSO: Roles = { ...MEMBER, is_cso: true };
const ADMINISTRATOR: Roles = { ...MEMBER, is_administrator: true };

describe("rolesChanged", () => {
  it("names a new CSO appointment", () => {
    expect(rolesChanged(NAME, MEMBER, CSO)).toBe(
      "Fictional Joseph Okafor is now an appointed Clinical Safety Officer.",
    );
  });

  it("says that removing a CSO appointment removes private file access", () => {
    expect(rolesChanged(NAME, CSO, MEMBER)).toBe(
      "Fictional Joseph Okafor is no longer an appointed Clinical Safety Officer. Their private file access has been removed.",
    );
  });

  it("names a new administrator", () => {
    expect(rolesChanged(NAME, MEMBER, ADMINISTRATOR)).toBe(
      "Fictional Joseph Okafor is now an organisation administrator.",
    );
  });

  it("names an administrator removed", () => {
    expect(rolesChanged(NAME, ADMINISTRATOR, MEMBER)).toBe(
      "Fictional Joseph Okafor is no longer an organisation administrator.",
    );
  });

  it("says only that the membership was removed, which takes every role with it", () => {
    const everything: Roles = { active: true, is_administrator: true, is_cso: true };
    const removed: Roles = { active: false, is_administrator: false, is_cso: false };

    expect(rolesChanged(NAME, everything, removed)).toBe(
      "Fictional Joseph Okafor is no longer a member of this organisation. Their private file access has been removed.",
    );
  });

  it("names both changes, the appointment first, when two roles are added together", () => {
    const both: Roles = { active: true, is_administrator: true, is_cso: true };

    expect(rolesChanged(NAME, MEMBER, both)).toBe(
      "Fictional Joseph Okafor is now an appointed Clinical Safety Officer. Fictional Joseph Okafor is now an organisation administrator.",
    );
  });

  it("says no roles changed when the save changed nothing", () => {
    expect(rolesChanged(NAME, CSO, CSO)).toBe("No roles changed.");
  });
});

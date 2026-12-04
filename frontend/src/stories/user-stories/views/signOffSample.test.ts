import { describe, expect, it } from "vitest";
import {
  APPROVED_VERSION,
  APPROVED_VERSION_SHORT,
  LATER_CHANGE,
  LATER_VERSION,
  SIGNED_OFF_HISTORY,
  SIGNER,
} from "./signOffSample";

describe("signOffSample", () => {
  it("approves one full 40-character version", () => {
    expect(APPROVED_VERSION).toMatch(/^[0-9a-f]{40}$/);
    expect(LATER_VERSION).toMatch(/^[0-9a-f]{40}$/);
    expect(APPROVED_VERSION_SHORT).toBe("3f9c2a71");
  });

  it("puts the approval, in the CSO's name, at the top of the audit trail", () => {
    const [newest] = SIGNED_OFF_HISTORY;

    expect(newest?.subject).toBe(`Approved for go-live at version ${APPROVED_VERSION_SHORT}`);
    expect(newest?.author_name).toBe(SIGNER.name);
  });

  it("names people by their job, never by a name", () => {
    expect(SIGNER.name).toBe("the accountable CSO");
    expect(LATER_CHANGE.author_name).toBe("a team member");
  });
});

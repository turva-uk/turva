import { describe, expect, it, vi } from "vitest";
import { SAMPLE_INVITATION } from "../user-stories/views/invitationSample";
import { emailIds, emailLabels, renderedEmail } from "./renderedEmails";

describe("renderedEmail", () => {
  it("finds every committed render", () => {
    expect(emailIds.length).toBeGreaterThan(0);

    for (const id of emailIds) {
      const email = renderedEmail(id);

      expect(email.html).toContain('lang="en-GB"');
      expect(email.subject).not.toBe("");
      expect(email.fromName).toBe("Turva");
      expect(emailLabels[id]).toBeTruthy();
    }
  });

  it("leaves dark mode to the mail client unless one is forced", () => {
    const client = renderedEmail("organisation-invitation").html;
    const dark = renderedEmail("organisation-invitation", "dark").html;
    const light = renderedEmail("organisation-invitation", "light").html;

    expect(client).toContain("@media (prefers-color-scheme: dark)");
    expect(dark).not.toContain("@media (prefers-color-scheme: dark)");
    expect(dark).toContain("@media all {");
    expect(light).not.toContain("@media (prefers-color-scheme: dark)");
    expect(light).toContain("@media not all {");
  });

  it("resolves image paths against the base URL", () => {
    vi.stubEnv("BASE_URL", "./");

    try {
      const html = renderedEmail("organisation-invitation").html;

      expect(html).toContain('src="./email/turva-logo.png"');
      expect(html).not.toContain('src="/email/');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("renders the invitation with the sample user story 7 follows", () => {
    const email = renderedEmail("organisation-invitation");

    expect(email.subject).toBe(
      `${SAMPLE_INVITATION.inviter} invited you to join ${SAMPLE_INVITATION.organisation} on Turva`,
    );
    expect(email.html).toContain(SAMPLE_INVITATION.email);
    expect(email.html).toContain(`The invitation expires on ${SAMPLE_INVITATION.expires}.`);
    expect(email.html).toContain(">Open your invitation</a>");
  });

  it("refuses an id it has no render for", () => {
    expect(() => renderedEmail("no-such-email")).toThrow(/just email-preview/);
  });
});

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import InvitationEmailView from "./InvitationEmailView";
import { SAMPLE_INVITATION } from "./invitationSample";

describe("InvitationEmailView", () => {
  it("shows the inbox line above the styled invitation", () => {
    renderWithMantine(<InvitationEmailView />);

    const subject = `${SAMPLE_INVITATION.inviter} invited you to join ${SAMPLE_INVITATION.organisation} on Turva`;

    expect(screen.getByText("Turva")).toBeInTheDocument();
    expect(screen.getByText(SAMPLE_INVITATION.email)).toBeInTheDocument();
    expect(screen.getByText(subject)).toBeInTheDocument();
    expect(screen.getByTitle(subject).getAttribute("srcdoc")).toContain("Open your invitation");
  });
});

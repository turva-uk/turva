/**
 * NewerSaveNotice: the message below the title when a newer version of what
 * is being edited was saved, by somebody else or by the person themselves.
 */

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SavedChange } from "@/api/types";
import { renderWithMantine } from "@/test/test-utils";

import NewerSaveNotice from "./NewerSaveNotice";

const save: SavedChange = {
  short_sha: "0123abcd",
  subject: "feat(HAZ-001): update hazard - Fictional delayed review",
  author_name: "Dr Anita Patel",
  author_email: "a.patel@riverbank.example.nhs.uk",
  committed_at: "2026-12-15T05:59:00Z",
  by_you: false,
};

describe("NewerSaveNotice", () => {
  it("names who saved, says the draft is untouched, and links to the latest version", () => {
    renderWithMantine(
      <NewerSaveNotice
        save={save}
        what="the hazard"
        onSave="record"
        latestHref="/safety-files/bp-at-home/hazards/HAZ-001"
        onDismiss={vi.fn()}
      />,
    );

    const notice = screen.getByRole("status");

    expect(notice).toHaveTextContent("A newer version was saved while you are editing");
    expect(notice).toHaveTextContent(
      /Dr Anita Patel saved the hazard on 15 Dec 2026, .*\. Your changes are still here, and none of theirs have been put into them\. When you save, Turva shows you what changed and asks about anything you both changed\./,
    );
    expect(screen.getByRole("link", { name: /Open the latest version/ })).toHaveAttribute(
      "href",
      "/safety-files/bp-at-home/hazards/HAZ-001",
    );
  });

  it("says you, not your own name, when the save was yours", () => {
    renderWithMantine(
      <NewerSaveNotice
        save={{ ...save, by_you: true }}
        what="the Clinical safety case report"
        onSave="document"
        latestHref="/safety-files/bp-at-home/documents/clinical-safety-case-report"
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      /You saved the Clinical safety case report elsewhere, such as in another tab, on 15 Dec 2026, .*\. The changes on this page are still here, and that save has not been put into them\. When you save, Turva shows you each difference to decide\./,
    );
    expect(screen.queryByText(/Dr Anita Patel/)).toBeNull();
  });

  it("can be dismissed", async () => {
    const onDismiss = vi.fn();
    renderWithMantine(
      <NewerSaveNotice
        save={save}
        what="the mitigation"
        onSave="record"
        latestHref="/safety-files/bp-at-home/mitigations/MIT-001"
        onDismiss={onDismiss}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /dismiss/i }));

    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import { statusColours, statusTextColour } from "@/styles/semanticColours";
import FieldNotice from "./FieldNotice";

describe("FieldNotice", () => {
  it("says what happened as a status, with its explanation", () => {
    renderWithMantine(
      <FieldNotice
        title="Pasted with hidden characters taken out"
        description="Nothing you can see has changed."
      />,
    );

    const status = screen.getByRole("status");

    expect(status).toHaveTextContent("Pasted with hidden characters taken out");
    expect(status).toHaveTextContent("Nothing you can see has changed.");
  });

  it("shows the title alone when there is nothing more to say", () => {
    renderWithMantine(<FieldNotice title="Nothing was pasted" />);

    expect(screen.getByRole("status")).toHaveTextContent(/^Nothing was pasted$/);
  });

  it("is filled with the gentle notice wash, with its text in the foundation colour", () => {
    renderWithMantine(<FieldNotice title="Nothing was pasted" description="Why." />);

    const card = screen.getByTestId("field-notice");

    expect(card.getAttribute("style")).toContain(`background: ${statusColours.notice.bg}`);
    expect(screen.getByText("Nothing was pasted").style.color).toBe(statusTextColour("notice"));
    expect(screen.getByText("Why.").style.color).toBe(statusTextColour("notice"));
    expect(statusTextColour("notice")).toBe("var(--mantine-color-text)");
  });

  it("adds no heading to the page, since it is about one field", () => {
    renderWithMantine(<FieldNotice title="Nothing was pasted" description="Why." />);

    expect(screen.queryByRole("heading")).toBeNull();
  });
});

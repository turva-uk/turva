import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import CreateOrganisationView from "./CreateOrganisationView";

describe("CreateOrganisationView", () => {
  it("is titled for creating an organisation", () => {
    renderWithRouter(<CreateOrganisationView />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Create an organisation" }),
    ).toBeInTheDocument();
  });

  it("shows the organisation and administrator the screenshot run provisions", () => {
    renderWithRouter(<CreateOrganisationView />);

    // The values s/user-stories/screenshots provisions, so the story's next
    // step follows on.
    expect(screen.getByRole("textbox", { name: "Organisation name" })).toHaveValue(
      "Riverbank Health Federation",
    );
    expect(
      screen.getByRole("textbox", { name: /First administrator's email address/ }),
    ).toHaveValue("a.patel@riverbank.example.nhs.uk");
  });

  it("offers to create it, or cancel", () => {
    renderWithRouter(<CreateOrganisationView />);

    expect(screen.getByRole("button", { name: "Create organisation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });
});

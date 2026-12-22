import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import { GuidesPage } from "./GuidesPage";

describe("GuidesPage", () => {
  it("lists each guide with its summary and a link to read it", () => {
    renderWithRouter(<GuidesPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Guides" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "DCB0160 - deploying a system" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Create a safety file")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Start the safety file for a system you are deploying, and what each field is for.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read the guide" })).toHaveAttribute(
      "href",
      "/guides/create-a-safety-file",
    );
  });

  it("leaves out a standard with no guides yet", () => {
    renderWithRouter(<GuidesPage />);

    expect(screen.queryByRole("heading", { name: /^DCB0129/ })).not.toBeInTheDocument();
  });
});

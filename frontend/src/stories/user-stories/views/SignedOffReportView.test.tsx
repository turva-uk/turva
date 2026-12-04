import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import { APPROVED_VERSION } from "./signOffSample";
import SignedOffReportView from "./SignedOffReportView";

describe("SignedOffReportView", () => {
  it("shows the report as approved by the CSO", () => {
    renderWithRouter(<SignedOffReportView />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Clinical safety case report" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Approved by the CSO")).toBeInTheDocument();
  });

  it("fills in the sign-off table", () => {
    renderWithRouter(<SignedOffReportView />);

    const table = within(screen.getByRole("table", { name: "Sign-off" }));

    expect(table.getByText("the accountable CSO")).toBeInTheDocument();
    expect(table.getByText("GMC 0000000 (sample)")).toBeInTheDocument();
    expect(table.getByText("4 December 2026")).toBeInTheDocument();
    expect(table.getByText("Yes")).toBeInTheDocument();
    expect(table.getByText(APPROVED_VERSION)).toBeInTheDocument();
  });

  it("highlights the approved status, then the sign-off table", () => {
    renderWithRouter(<SignedOffReportView />);

    const status = screen.getByRole("button", { name: /^1\. Now approved\./ });
    const table = screen.getByRole("button", { name: /^2\. Read the sign-off\./ });

    expect(status.parentElement).toContainElement(screen.getByText("Approved by the CSO"));
    expect(table.parentElement).toContainElement(
      screen.getByRole("table", { name: "Sign-off" }),
    );
  });
});

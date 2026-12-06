import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import { APPROVED_VERSION } from "./signOffSample";
import SignOffFileView from "./SignOffFileView";

describe("SignOffFileView", () => {
  it("shows the file as a draft, ready to sign off", () => {
    renderWithRouter(<SignOffFileView />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "BP@Home remote blood pressure monitoring",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "The next step is: Sign the safety case off" }),
    ).toBeInTheDocument();
  });

  it("lists the plan, hazard log and safety case report", () => {
    renderWithRouter(<SignOffFileView />);

    expect(screen.getByText("Clinical risk management plan")).toBeInTheDocument();
    expect(screen.getByText("Hazard log")).toBeInTheDocument();
    expect(screen.getByText("Clinical safety case report")).toBeInTheDocument();
  });

  it("lists no earlier approval before the sign-off", () => {
    renderWithRouter(<SignOffFileView />);

    expect(screen.queryByText(APPROVED_VERSION)).not.toBeInTheDocument();
  });

  it("after a change, is a draft again and keeps the earlier approval against its version", () => {
    renderWithRouter(<SignOffFileView changedSinceApproval />);

    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Earlier approval" })).toBeInTheDocument();
    expect(screen.getByText(APPROVED_VERSION)).toBeInTheDocument();
  });

  it("highlights nothing by default", () => {
    renderWithRouter(<SignOffFileView changedSinceApproval />);

    expect(
      screen.queryByRole("button", { name: /hide the highlight/ }),
    ).not.toBeInTheDocument();
  });

  it("highlights only the sign-off button when that is the step's action", () => {
    renderWithRouter(<SignOffFileView highlight="open-sign-off" />);

    const highlights = screen.getAllByRole("button", { name: /hide the highlight/ });

    expect(highlights).toHaveLength(1);
    expect(highlights[0]).toHaveAccessibleName(/^Press this\./);
    expect(highlights[0]!.parentElement).toContainElement(
      screen.getByRole("button", { name: "Open sign-off" }),
    );
  });

  it("after a change, highlights the draft status and the earlier approval", () => {
    renderWithRouter(<SignOffFileView changedSinceApproval highlight="earlier-approval" />);

    const status = screen.getByRole("button", { name: /^1\. A draft again\./ });
    const approval = screen.getByRole("button", { name: /^2\. Read the earlier approval\./ });

    expect(status.parentElement).toContainElement(screen.getByText("Draft"));
    expect(approval.parentElement).toContainElement(screen.getByTestId("earlier-approval"));
    expect(screen.queryByRole("button", { name: /^Press this\./ })).not.toBeInTheDocument();
  });
});

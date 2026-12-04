import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import { APPROVED_VERSION } from "./signOffSample";
import SignOffApprovalView from "./SignOffApprovalView";

describe("SignOffApprovalView", () => {
  it("is the CSO's approval panel", () => {
    renderWithRouter(<SignOffApprovalView />);

    expect(
      screen.getByRole("heading", { name: "Approval by the Clinical Safety Officer" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Post holder: the accountable CSO")).toBeInTheDocument();
  });

  it("shows the version in full, in the body font, not as code", () => {
    renderWithRouter(<SignOffApprovalView />);

    const version = screen.getByText(APPROVED_VERSION);

    expect(version.tagName).not.toBe("CODE");
    expect(version.closest("code")).toBeNull();
  });

  it("offers to approve the safety case", async () => {
    const onApprove = vi.fn();
    renderWithRouter(<SignOffApprovalView onApprove={onApprove} />);

    await userEvent.click(screen.getByRole("button", { name: "Approve the safety case" }));

    expect(onApprove).toHaveBeenCalledOnce();
  });

  it("highlights nothing by default, as behind the confirmation", () => {
    renderWithRouter(<SignOffApprovalView />);

    expect(
      screen.queryByRole("button", { name: /hide the highlight/ }),
    ).not.toBeInTheDocument();
  });

  it("when highlighted, points at the version and then the approve button", () => {
    renderWithRouter(<SignOffApprovalView highlighted />);

    const version = screen.getByRole("button", { name: /^1\. Check the version\./ });
    const approve = screen.getByRole("button", { name: /^2\. Press to approve\./ });

    expect(version.parentElement).toContainElement(screen.getByText(APPROVED_VERSION));
    expect(approve.parentElement).toContainElement(
      screen.getByRole("button", { name: "Approve the safety case" }),
    );
  });
});

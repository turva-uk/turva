import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import { APPROVED_VERSION } from "./signOffSample";
import SignOffConfirmView from "./SignOffConfirmView";

describe("SignOffConfirmView", () => {
  // The button pair's highlight is laid over its main button once it can be
  // measured, so give every element a size, as a browser would.
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 200, 40),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is a dialog named for approving the safety case", () => {
    renderWithRouter(<SignOffConfirmView />);

    expect(screen.getByRole("dialog", { name: "Approve the safety case" })).toBeInTheDocument();
  });

  it("names the file and the full version being approved", () => {
    renderWithRouter(<SignOffConfirmView />);

    expect(
      screen.getByText(`You are approving BP@Home at version ${APPROVED_VERSION} for go-live.`),
    ).toBeInTheDocument();
  });

  it("asks for an authenticator code, then approve or cancel", () => {
    renderWithRouter(<SignOffConfirmView />);

    expect(screen.getByRole("textbox", { name: "Authenticator code" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("keeps the page behind the dialog out of reach", () => {
    renderWithRouter(<SignOffConfirmView />);

    // jsdom does not take an inert subtree out of the accessibility tree, so
    // this checks the attribute that does in a browser.
    const behind = screen.getByRole("button", { name: "Approve the safety case" });

    expect(behind.closest("[inert]")).not.toBeNull();
  });

  it("highlights the code, then the approve button, inside the dialog", () => {
    renderWithRouter(<SignOffConfirmView />);

    const dialog = screen.getByRole("dialog", { name: "Approve the safety case" });
    const code = screen.getByRole("button", { name: /^1\. Enter the code\./ });
    const approve = screen.getByRole("button", { name: /^2\. Press to approve\./ });

    expect(dialog).toContainElement(code);
    expect(dialog).toContainElement(approve);
    expect(approve.parentElement).toContainElement(
      screen.getByRole("button", { name: "Approve" }),
    );
  });

  it("highlights nothing on the page behind the dialog", () => {
    renderWithRouter(<SignOffConfirmView />);

    expect(screen.getAllByRole("button", { name: /hide the highlight/ })).toHaveLength(2);
  });
});

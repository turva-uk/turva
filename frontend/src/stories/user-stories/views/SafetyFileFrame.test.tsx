import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import SafetyFileFrame from "./SafetyFileFrame";

describe("SafetyFileFrame", () => {
  it("draws the page inside the app's frame, signed in as the lead CSO", () => {
    renderWithRouter(
      <SafetyFileFrame trail={[]}>
        <p>The made-up page</p>
      </SafetyFileFrame>,
    );

    expect(screen.getByText("The made-up page")).toBeInTheDocument();
    expect(screen.getByText("Signed in as the lead CSO")).toBeInTheDocument();
  });

  it("shows the trail in the side bar, beneath Safety files", async () => {
    renderWithRouter(
      <SafetyFileFrame trail={[{ path: "supplier-documents", label: "Supplier documents" }]}>
        <p>The made-up page</p>
      </SafetyFileFrame>,
      { initialRoute: "/safety-files/demo-bp-at-home/supplier-documents" },
    );

    expect(await screen.findByRole("link", { name: "BP@Home" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Supplier documents" })).toBeInTheDocument();
  });
});

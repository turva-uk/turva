import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import AppFrame from "./AppFrame";

describe("AppFrame", () => {
  it("draws the page inside the app's ribbon, side bar and footer", () => {
    renderWithRouter(
      <AppFrame signedInAs="the operator">
        <p>The made-up page</p>
      </AppFrame>,
    );

    expect(screen.getByText("The made-up page")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Turva" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
    expect(screen.getByText("Signed in as the operator")).toBeInTheDocument();
  });

  it("shows the page's own link in the side bar, beneath its parent", async () => {
    renderWithRouter(
      <AppFrame
        signedInAs="the operator"
        sublink={{
          parent: "/organisations",
          to: "/organisations/new",
          label: "Create an organisation",
        }}
      >
        <p>The made-up page</p>
      </AppFrame>,
      { initialRoute: "/organisations/new" },
    );

    expect(
      await screen.findByRole("link", { name: "Create an organisation" }),
    ).toBeInTheDocument();
  });

  it("shows a trail of the page's own links, each beneath the one before", async () => {
    renderWithRouter(
      <AppFrame
        signedInAs="the lead CSO"
        sublink={[
          { parent: "/safety-files", to: "/safety-files/demo", label: "The demo file" },
          { parent: "/safety-files/demo", to: "/safety-files/demo/sources", label: "Sources" },
        ]}
      >
        <p>The made-up page</p>
      </AppFrame>,
      { initialRoute: "/safety-files/demo/sources" },
    );

    expect(await screen.findByRole("link", { name: "The demo file" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sources" })).toBeInTheDocument();
  });
});

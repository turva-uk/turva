import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Standard } from "@/api/types";
import {
  createMockResponse,
  expectDirectlyBelowTitle,
  renderWithRouter,
} from "@/test/test-utils";
import { GuidesPage, NO_GUIDES } from "./GuidesPage";

/** Answer the list of the person's organisations, each using *standards*. */
function organisationsUsing(...standards: Standard[][]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      createMockResponse(
        standards.map((each, index) => ({
          id: `organisation-${index}`,
          name: `Fictional organisation ${index}`,
          standards: each,
        })),
      ),
    ),
  );
}

describe("GuidesPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists each guide under its standard, with its summary and a link to read it", async () => {
    organisationsUsing(["DCB0160", "DCB0129"]);
    renderWithRouter(<GuidesPage />);

    expect(
      await screen.findByRole("heading", { level: 2, name: "DCB0160 - deploying a system" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Guides" })).toBeInTheDocument();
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
    expect(screen.queryByText(NO_GUIDES)).not.toBeInTheDocument();
  });

  it("leaves out the standards of an organisation the person only looks after as the operator", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        createMockResponse([
          {
            id: "meadow-lane",
            name: "Meadow Lane Fictional Surgery",
            standards: ["DCB0160"],
            activated: false,
            membership: null,
            administrator_invitation: null,
          },
        ]),
      ),
    );
    renderWithRouter(<GuidesPage />);

    expect(await screen.findByText(NO_GUIDES)).toBeInTheDocument();
  });

  it("leaves out a standard with no guides yet", async () => {
    organisationsUsing(["DCB0160", "DCB0129"]);
    renderWithRouter(<GuidesPage />);

    await screen.findByRole("link", { name: "Read the guide" });

    expect(screen.queryByRole("heading", { name: /^DCB0129/ })).not.toBeInTheDocument();
  });

  it("shows the guides for a standard any of the person's organisations uses", async () => {
    organisationsUsing(["DCB0129"], ["DCB0160"]);
    renderWithRouter(<GuidesPage />);

    expect(await screen.findByRole("link", { name: "Read the guide" })).toBeInTheDocument();
  });

  it.each([
    ["in no organisation", []],
    ["whose organisation uses no standard with guides", [["DCB0129"]]],
  ] as [string, Standard[][]][])(
    "says why there are no guides for someone %s",
    async (_, used) => {
      organisationsUsing(...used);
      renderWithRouter(<GuidesPage />);

      expect(await screen.findByText(NO_GUIDES)).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Read the guide" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    },
  );

  it("says, directly below the title, when the organisations could not be read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => createMockResponse({ detail: "Unavailable" }, { status: 503 })),
    );
    renderWithRouter(<GuidesPage />);

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("Could not load your guides");
    expectDirectlyBelowTitle(alert);
    expect(screen.queryByText(NO_GUIDES)).not.toBeInTheDocument();
  });
});

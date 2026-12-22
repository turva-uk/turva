import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { findGuide } from "@/guides/registry";
import { renderWithRouter } from "@/test/test-utils";
import { GuidePage } from "./GuidePage";

describe("GuidePage", () => {
  it("shows the guide under its title, then its sources and version", () => {
    renderWithRouter(<GuidePage />, {
      routePath: "/guides/:slug",
      initialRoute: "/guides/create-a-safety-file",
    });

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Create a safety file" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Intended use" })).toBeInTheDocument();

    const sources = screen.getByRole("heading", { level: 2, name: "Sources" });
    expect(sources).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /specification version 3\.2/ })).toHaveAttribute(
      "href",
      expect.stringContaining("0160252018spec.pdf"),
    );
    expect(
      screen.getByText(
        new RegExp(`^Version ${findGuide("create-a-safety-file")?.version}, reviewed`),
      ),
    ).toBeInTheDocument();
  });

  it("shows each screenshot in its place, with its highlight once it has loaded", () => {
    renderWithRouter(<GuidePage />, {
      routePath: "/guides/:slug",
      initialRoute: "/guides/create-a-safety-file",
    });

    const pictures = screen.getAllByRole("img");
    expect(pictures).toHaveLength(8);

    const systemName = screen.getByRole("img", {
      name: "The create page, with a system name typed into the System name field",
    });
    const heading = screen.getByRole("heading", { level: 2, name: "System name" });
    const next = screen.getByRole("heading", { level: 2, name: "Standard" });
    expect(heading.compareDocumentPosition(systemName)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(systemName.compareDocumentPosition(next)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    fireEvent.load(systemName);

    expect(
      screen.getByRole("button", {
        name: "Type here. Press to hide the highlight for ten seconds.",
      }),
    ).toBeInTheDocument();
  });

  it("puts the sources, then the guide's version, after the guide's text", () => {
    renderWithRouter(<GuidePage />, {
      routePath: "/guides/:slug",
      initialRoute: "/guides/create-a-safety-file",
    });

    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);

    expect(headings.slice(-2)).toEqual(["Sources", "Guide version"]);
    expect(headings[0]).toBe("Start a new file");
  });

  it("says the page does not exist for an unknown guide", () => {
    renderWithRouter(<GuidePage />, {
      routePath: "/guides/:slug",
      initialRoute: "/guides/no-such-guide",
    });

    expect(screen.getByText("That page does not exist.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
  });
});

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import type { Guide } from "@/guides/registry";
import { fileNote } from "./fileNote";
import GuideSources from "./GuideSources";

const STANDARD = {
  title: "A sample information standard",
  url: "https://digital.nhs.uk/sample-standard.pdf",
  publisher: "NHS England",
  licence: "NHS England Information Standard terms",
  checked: "2026-12-22",
  file: { format: "PDF", bytes: 512_567 },
} as const;

const PAGE = {
  title: "A sample NHS England page",
  url: "https://digital.nhs.uk/sample-page",
  publisher: "NHS England",
  licence: "Open Government Licence v3.0",
  checked: "2026-12-21",
} as const;

function guide(sources: Guide["sources"]): Guide {
  return {
    slug: "sample",
    title: "Sample",
    summary: "A sample guide.",
    standards: ["DCB0160"],
    version: 3,
    reviewed: "2026-12-20",
    sources,
    contentHash: "0".repeat(64),
  };
}

describe("GuideSources", () => {
  it("links each source, with its publisher, terms and the day they were checked", () => {
    renderWithMantine(<GuideSources guide={guide([STANDARD, PAGE])} />);

    expect(screen.getByRole("heading", { level: 2, name: "Sources" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /A sample information standard/ })).toHaveAttribute(
      "href",
      STANDARD.url,
    );
    expect(screen.getByRole("link", { name: /A sample NHS England page/ })).toHaveAttribute(
      "href",
      PAGE.url,
    );
    expect(
      screen.getByText(/an NHS England Information Standard\. Terms checked/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Open Government Licence v3\.0\. Terms checked/),
    ).toBeInTheDocument();
    expect(screen.getByText(/22 December 2026/)).toBeInTheDocument();
    expect(screen.getByText(/21 December 2026/)).toBeInTheDocument();
  });

  it("says in the link when it downloads a file, with the file's type and size", () => {
    renderWithMantine(<GuideSources guide={guide([STANDARD, PAGE])} />);

    expect(
      screen.getByRole("link", {
        name: /^A sample information standard \(PDF, 501 KB, downloads\)/,
      }),
    ).toHaveAttribute("href", STANDARD.url);
    expect(
      screen.getByRole("link", { name: /^A sample NHS England page/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /NHS England page \(PDF/ }),
    ).not.toBeInTheDocument();
  });

  it("gives a file's size in kilobytes, or in megabytes from one megabyte", () => {
    expect(fileNote({ format: "PDF", bytes: 300 })).toBe(" (PDF, 1 KB, downloads)");
    expect(fileNote({ format: "PDF", bytes: 512_567 })).toBe(" (PDF, 501 KB, downloads)");
    expect(fileNote({ format: "PDF", bytes: 2_621_440 })).toBe(" (PDF, 2.5 MB, downloads)");
  });

  it("adds no attribution line or link beyond the sources themselves", () => {
    renderWithMantine(<GuideSources guide={guide([STANDARD, PAGE])} />);

    expect(screen.queryByText(/Contains information from NHS England/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it("shows the guide's version and the day it was reviewed", () => {
    renderWithMantine(<GuideSources guide={guide([PAGE])} />);

    const heading = screen.getByRole("heading", { level: 2, name: "Guide version" });
    const version = screen.getByText("Version 3, reviewed 20 December 2026.");
    expect(heading.compareDocumentPosition(version)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

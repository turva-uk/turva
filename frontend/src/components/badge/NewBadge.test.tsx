import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithMantine } from "@/test/test-utils";
import NewBadge from "./NewBadge";

describe("NewBadge", () => {
  it("says New, so the word carries the meaning", () => {
    renderWithMantine(<NewBadge />);

    expect(screen.getByText("New")).toBeInTheDocument();
  });

  it("renders as a badge element", () => {
    const { container } = renderWithMantine(<NewBadge />);

    expect(container.querySelector(".mantine-Badge-root")).toBeInTheDocument();
  });

  it("is a span, so it can sit inside a line of text or a button", () => {
    const { container } = renderWithMantine(<NewBadge />);

    expect(container.querySelector(".mantine-Badge-root")?.tagName).toBe("SPAN");
  });

  it("shows a skeleton and no word while loading", () => {
    const { container } = renderWithMantine(<NewBadge isLoading />);

    expect(container.querySelector(".mantine-Skeleton-root")).toBeInTheDocument();
    expect(screen.queryByText("New")).not.toBeInTheDocument();
  });
});

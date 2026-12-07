/**
 * Subheading Component Tests
 */

import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithMantine } from "@/test/test-utils";
import Subheading from "./Subheading";

describe("Subheading", () => {
  it("renders children", () => {
    renderWithMantine(<Subheading>Hello world</Subheading>);
    expect(screen.getByText("Hello world")).toBeInTheDocument();
  });

  it("is always an h3, one level below Heading", () => {
    renderWithMantine(<Subheading>Part</Subheading>);
    expect(screen.getByRole("heading", { level: 3, name: "Part" })).toBeInTheDocument();
  });
});

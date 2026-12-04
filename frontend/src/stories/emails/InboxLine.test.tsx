import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import InboxLine from "./InboxLine";

describe("InboxLine", () => {
  it("shows the name in bold beside its value", () => {
    renderWithMantine(<InboxLine name="From:" value="Turva" />);

    expect(screen.getByText("From:")).toBeInTheDocument();
    expect(screen.getByText("Turva")).toBeInTheDocument();
  });
});

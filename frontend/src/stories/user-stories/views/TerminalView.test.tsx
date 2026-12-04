import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import TerminalView, { PROMPT } from "./TerminalView";

describe("TerminalView", () => {
  it("shows each command after a prompt, and what came back", () => {
    renderWithMantine(
      <TerminalView
        label="Checking the cluster"
        lines={[{ command: "kubectl get nodes" }, { output: "node-1   Ready" }]}
      />,
    );

    expect(screen.getByText("kubectl get nodes")).toBeInTheDocument();
    expect(
      screen.getByText("node-1   Ready", { normalizer: (text) => text }),
    ).toBeInTheDocument();
    expect(screen.getByText(`${PROMPT}`, { exact: false })).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it("names what the terminal is showing, for a screen reader", () => {
    renderWithMantine(<TerminalView label="Checking the cluster" lines={[]} />);

    expect(screen.getByRole("figure", { name: "Checking the cluster" })).toBeInTheDocument();
  });
});

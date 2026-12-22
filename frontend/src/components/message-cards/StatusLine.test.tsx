import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import StatusLine from "./StatusLine";

describe("StatusLine", () => {
  it("says how it went as a status, with its explanation", () => {
    renderWithMantine(
      <StatusLine
        variant="success"
        title="Email address confirmed"
        description="You can now open and create safety files."
      />,
    );

    const status = screen.getByRole("status");

    expect(status).toHaveTextContent("Email address confirmed");
    expect(status).toHaveTextContent("You can now open and create safety files.");
  });

  it("shows the title alone when there is nothing more to say", () => {
    renderWithMantine(<StatusLine variant="warning" title="Delivery failed" />);

    expect(screen.getByRole("status")).toHaveTextContent(/^Delivery failed$/);
  });

  it.each([
    ["success", "tabler-icon-check"],
    ["warning", "tabler-icon-alert-triangle"],
    ["info", "tabler-icon-info-circle"],
  ] as const)("draws the %s line with its own icon", (variant, icon) => {
    renderWithMantine(<StatusLine variant={variant} title="Nobody to delegate to" />);

    expect(screen.getByRole("status").querySelector(`.${icon}`)).not.toBeNull();
  });
});

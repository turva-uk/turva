import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import Image from "./Image";

describe("Image", () => {
  it("is named by its alternative text, and shows its source", () => {
    renderWithMantine(<Image src="/pictures/sign-in.png" alt="Screenshot: Sign in" />);

    expect(screen.getByRole("img", { name: "Screenshot: Sign in" })).toHaveAttribute(
      "src",
      "/pictures/sign-in.png",
    );
  });

  it("keeps the caller's class beside its own", () => {
    renderWithMantine(<Image src="/pictures/sign-in.png" alt="Sign in" className="wide" />);

    const image = screen.getByRole("img", { name: "Sign in" });

    expect(image).toHaveClass("wide");
    expect(image.classList.length).toBeGreaterThan(1);
  });

  it("is left out of the accessibility tree when its text is empty", () => {
    renderWithMantine(<Image src="/pictures/sign-in.png" alt="" />);

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

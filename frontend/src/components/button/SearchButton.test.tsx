import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import ExtraButton from "./ExtraButton";
import SearchButton from "./SearchButton";

const media = vi.hoisted(() => ({ isMobile: false }));

vi.mock("@mantine/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@mantine/hooks")>();
  return { ...actual, useMediaQuery: () => media.isMobile };
});

beforeEach(() => {
  media.isMobile = false;
});

describe("SearchButton", () => {
  describe("Touch target", () => {
    it("is 34px (Mantine lg) on desktop", () => {
      renderWithMantine(<SearchButton onClick={vi.fn()} />);
      const button = screen.getByRole("button", { name: "Open search" });
      expect(button.style.getPropertyValue("--ai-size")).toBe("var(--ai-size-lg)");
    });

    it("is 44px below the sm breakpoint", () => {
      media.isMobile = true;
      renderWithMantine(<SearchButton onClick={vi.fn()} />);
      const button = screen.getByRole("button", { name: "Open search" });
      expect(button.style.getPropertyValue("--ai-size")).toContain("2.75rem");
    });
  });
  it("renders with accessible label", () => {
    renderWithMantine(<SearchButton onClick={() => {}} />);
    expect(screen.getByRole("button", { name: "Open search" })).toBeInTheDocument();
  });

  it("calls onClick when clicked", async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn();
    renderWithMantine(<SearchButton onClick={handleClick} />);
    await user.click(screen.getByRole("button", { name: "Open search" }));
    expect(handleClick).toHaveBeenCalledOnce();
  });

  it("is white on the ribbon, its default", () => {
    renderWithMantine(<SearchButton onClick={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Open search" })).toHaveStyle({
      color: "rgb(255, 255, 255)",
    });
  });

  it("takes the same colours as the add icon beside it in a table's bar", () => {
    renderWithMantine(
      <>
        <SearchButton onClick={vi.fn()} variant="light" />
        <ExtraButton aria-label="Add hazard" />
      </>,
    );
    const search = screen.getByRole("button", { name: "Open search" });
    const add = screen.getByRole("button", { name: "Add hazard" });

    expect(search.style.color).toBe("");
    for (const name of ["--ai-color", "--ai-bg", "--ai-hover", "--ai-hover-color"]) {
      expect(search.style.getPropertyValue(name), name).toBe(add.style.getPropertyValue(name));
    }
  });

  it("shows a Search tooltip on hover", async () => {
    renderWithMantine(<SearchButton onClick={vi.fn()} />);
    await userEvent.hover(screen.getByLabelText("Open search"));
    expect(await screen.findByText("Search")).toBeInTheDocument();
  });
});

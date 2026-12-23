import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { RouterProvider, createMemoryRouter, useLocation } from "react-router";
import userEvent from "@testing-library/user-event";
import { renderWithRouter } from "@/test/test-utils";
import TextLink from "./TextLink";
import classes from "./TextLink.module.css";
import { theme } from "@/theme";

describe("TextLink", () => {
  it("is 44px tall on phones when it stands on its own line", () => {
    renderWithRouter(
      <TextLink to="/forgot" standalone>
        Forgot password?
      </TextLink>,
    );
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveClass(
      classes.standalone ?? "missing-css-module-class",
    );
  });

  it("keeps its line height inside a sentence", () => {
    renderWithRouter(<TextLink to="/about">Learn more</TextLink>);
    expect(screen.getByRole("link", { name: "Learn more" })).not.toHaveClass(
      classes.standalone ?? "missing-css-module-class",
    );
  });
  it("renders children text", () => {
    renderWithRouter(<TextLink to="/register">Register</TextLink>);
    expect(screen.getByText("Register")).toBeInTheDocument();
  });

  it("renders as a link", () => {
    renderWithRouter(<TextLink to="/about">Learn more</TextLink>);
    const link = screen.getByRole("link", { name: "Learn more" });
    expect(link).toBeInTheDocument();
    expect(link).toHaveAttribute("href", "/about");
  });

  it("uses Mantine Anchor styling", () => {
    renderWithRouter(<TextLink to="/register">Sign up</TextLink>);
    const link = screen.getByRole("link", { name: "Sign up" });
    expect(link).toHaveClass("mantine-Anchor-root");
  });

  it("calls onClick when followed", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    renderWithRouter(
      <TextLink to="/feedback" onClick={onClick}>
        Your feedback
      </TextLink>,
    );

    await user.click(screen.getByRole("link", { name: "Your feedback" }));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it("hands its history state to the page it opens", async () => {
    const user = userEvent.setup();
    function Next() {
      return <p>Arrived with {JSON.stringify(useLocation().state)}</p>;
    }
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: (
            <TextLink to="/next" state={{ from: { pathname: "/organisations/invitations" } }}>
              Sign in
            </TextLink>
          ),
        },
        { path: "/next", element: <Next /> },
      ],
      { initialEntries: ["/"] },
    );
    render(
      <MantineProvider theme={theme}>
        <RouterProvider router={router} />
      </MantineProvider>,
    );

    await user.click(screen.getByRole("link", { name: "Sign in" }));

    expect(
      await screen.findByText(
        'Arrived with {"from":{"pathname":"/organisations/invitations"}}',
      ),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/next");
    expect(router.state.location.search).toBe("");
  });
});

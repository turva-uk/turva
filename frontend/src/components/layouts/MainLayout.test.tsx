import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { StrictMode, useState, type ReactNode } from "react";
import { MantineProvider } from "@mantine/core";
import { createMemoryRouter, RouterProvider, useNavigate } from "react-router";
import userEvent from "@testing-library/user-event";

import { SecondaryButton } from "@/components/button";
import { usePageMessage } from "@/components/page-message";
import { BodyText, PageHeader } from "@/components/typography";
import { testUser } from "@/test/session";
import WithSession from "@/test/WithSession";
import { expectDirectlyBelowTitle, renderWithRouter } from "@/test/test-utils";
import { cssVariablesResolver, theme } from "@/theme";
import MainLayout from "./MainLayout";
import WelcomeLayout from "./WelcomeLayout";
import classes from "./MainLayout.module.css";
import { LAYOUT_RIBBON_HEIGHT } from "./layoutConstants";
import { SHELL_SHORTCUTS } from "./shellShortcuts";

/** Make the screen read as narrow, below `md`, or wide. */
function screenIs(width: "narrow" | "wide") {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: width === "narrow" && query.includes("max-width"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MainLayout", () => {
  it("opens navigation using the keyboard shortcut and restores focus on Escape", async () => {
    screenIs("narrow");
    renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined}>
        <p>The page</p>
      </MainLayout>,
    );
    const button = screen.getByRole("button", { name: "Open navigation" });
    const user = userEvent.setup();
    button.focus();
    await user.keyboard("{Alt>}{Shift>}m{/Shift}{/Alt}");
    expect(await screen.findByRole("dialog", { name: "Menu" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("also opens the collapsed menu with Tab and Enter, without a shortcut", async () => {
    screenIs("narrow");
    renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined}>
        <p>The page</p>
      </MainLayout>,
    );
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole("button", { name: "Open navigation" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "Menu" })).toBeInTheDocument();
  });

  it("shows every registered shortcut in help, closes with Escape and returns focus", async () => {
    screenIs("wide");
    renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined}>
        <p>The page</p>
      </MainLayout>,
    );
    const user = userEvent.setup();
    const button = screen.getByRole("button", { name: "Keyboard shortcuts" });
    await user.click(button);
    const dialog = await screen.findByRole("dialog", { name: "Keyboard shortcuts" });
    for (const shortcut of SHELL_SHORTCUTS) {
      expect(within(dialog).getByText(shortcut.label)).toBeInTheDocument();
      expect(within(dialog).getByText(shortcut.description)).toBeInTheDocument();
    }
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(button).toHaveFocus());
    button.blur();
    await user.keyboard("{Alt>}{Shift>}k{/Shift}{/Alt}");
    expect(
      await screen.findByRole("dialog", { name: "Keyboard shortcuts" }),
    ).toBeInTheDocument();
  });

  it("does not steal keys from typing or another dialog, or create a hidden desktop drawer", async () => {
    screenIs("wide");
    const { rerender } = renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined}>
        <input aria-label="Draft" defaultValue="Unchanged draft" />
        <div role="dialog" aria-modal="true" aria-label="Keep draft">
          <button>Keep draft</button>
        </div>
      </MainLayout>,
    );
    fireEvent.keyDown(document, { key: "k", code: "KeyK", altKey: true, shiftKey: true });
    expect(
      screen.queryByRole("dialog", { name: "Keyboard shortcuts" }),
    ).not.toBeInTheDocument();
    rerender(
      <MainLayout signedIn onSignOut={() => undefined}>
        <input aria-label="Draft" defaultValue="Unchanged draft" />
      </MainLayout>,
    );
    const input = screen.getByRole("textbox", { name: "Draft" });
    fireEvent.keyDown(input, { key: "k", code: "KeyK", altKey: true, shiftKey: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "m", code: "KeyM", altKey: true, shiftKey: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(input).toHaveValue("Unchanged draft");
  });

  it("gives a signed-out visitor keyboard help and its shortcut, but no navigation", async () => {
    screenIs("narrow");
    renderWithRouter(
      <MainLayout signedIn={false} onSignOut={() => undefined}>
        <p>Sign in</p>
      </MainLayout>,
    );

    expect(screen.getByRole("button", { name: "Keyboard shortcuts" })).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "m", code: "KeyM", altKey: true, shiftKey: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: "k", code: "KeyK", altKey: true, shiftKey: true });
    expect(
      await screen.findByRole("dialog", { name: "Keyboard shortcuts" }),
    ).toBeInTheDocument();
  });

  it("puts the page in main, where the skip link points", () => {
    screenIs("wide");
    renderWithRouter(
      <MainLayout signedIn={false} onSignOut={() => undefined}>
        <p>The page</p>
      </MainLayout>,
    );

    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(screen.getByRole("main")).toHaveTextContent("The page");
  });

  it("shows the ribbon alone to somebody signed out", () => {
    screenIs("wide");
    renderWithRouter(
      <MainLayout signedIn={false} onSignOut={() => undefined}>
        <p>The page</p>
      </MainLayout>,
    );

    expect(screen.getByRole("link", { name: "Turva" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open navigation" })).not.toBeInTheDocument();
  });

  it("shows the side bar on a wide screen, with no burger", () => {
    screenIs("wide");
    renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined}>
        <p>The page</p>
      </MainLayout>,
    );

    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open navigation" })).not.toBeInTheDocument();
  });

  it("folds the side bar behind the burger on a narrow screen, and opens it as a drawer", async () => {
    screenIs("narrow");
    renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined}>
        <p>The page</p>
      </MainLayout>,
    );

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole("button", { name: "Open navigation" }));

    expect(
      await screen.findByRole("navigation", { name: "Main navigation" }),
    ).toBeInTheDocument();
  });
});

describe("MainLayout's side bar for an account whose email is not confirmed", () => {
  it.each(["wide", "narrow"] as const)(
    "offers the confirm page in place of Safety files and Organisations on a %s screen",
    async (width) => {
      screenIs(width);
      renderWithRouter(
        <WithSession user={testUser({ is_verified: false })}>
          <MainLayout signedIn onSignOut={() => undefined}>
            <p>The page</p>
          </MainLayout>
        </WithSession>,
      );

      if (width === "narrow") {
        await userEvent.setup().click(screen.getByRole("button", { name: "Open navigation" }));
      }

      const navigation = await screen.findByRole("navigation", { name: "Main navigation" });

      expect(
        within(navigation).getByRole("link", { name: "Confirm your email address" }),
      ).toHaveAttribute("href", "/verify-email");
      expect(within(navigation).queryByRole("link", { name: "Safety files" })).toBeNull();
      expect(within(navigation).queryByRole("link", { name: "Organisations" })).toBeNull();
    },
  );
});

describe("MainLayout's envelope and footer", () => {
  it("shows the envelope and says who is signed in", () => {
    screenIs("wide");
    renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined} signedInAs="Dr Anita Patel">
        <p>The page</p>
      </MainLayout>,
    );

    expect(screen.getByRole("button", { name: "Inbox" })).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Signed in as Dr Anita Patel");
  });

  it("shows on the envelope how many things are waiting", async () => {
    screenIs("wide");
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            total: 3,
            sources: [{ source: "delegation_notice", kind: "notice", count: 3 }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined} signedInAs="Dr Anita Patel">
        <p>The page</p>
      </MainLayout>,
    );

    expect(
      await screen.findByRole("button", { name: "Inbox (3 waiting)" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("inbox-count")).toHaveTextContent("3");
  });

  it("asks nothing for somebody signed out", () => {
    screenIs("wide");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderWithRouter(
      <MainLayout signedIn={false} onSignOut={() => undefined}>
        <p>The page</p>
      </MainLayout>,
    );

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows neither to somebody signed out", () => {
    screenIs("wide");
    renderWithRouter(
      <MainLayout signedIn={false} onSignOut={() => undefined}>
        <p>The page</p>
      </MainLayout>,
    );

    expect(screen.queryByRole("button", { name: "Inbox" })).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });

  it("hides the Turva name on a narrow screen, where the burger shows", () => {
    screenIs("narrow");
    renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined} signedInAs="Dr Anita Patel">
        <p>The page</p>
      </MainLayout>,
    );

    expect(screen.getByRole("button", { name: "Open navigation" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Turva" })).not.toBeInTheDocument();
  });

  it("opens the inbox from the envelope", async () => {
    screenIs("wide");
    const router = createMemoryRouter(
      ["/safety-files", "/inbox"].map((path) => ({
        path,
        element: (
          <MainLayout signedIn onSignOut={() => undefined} signedInAs="Dr Anita Patel">
            <p>{path === "/inbox" ? "The inbox page" : "The safety files page"}</p>
          </MainLayout>
        ),
      })),
      { initialEntries: ["/safety-files"] },
    );
    render(
      <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver}>
        <RouterProvider router={router} />
      </MantineProvider>,
    );

    await userEvent.setup().click(screen.getByRole("button", { name: "Inbox" }));

    expect(await screen.findByText("The inbox page")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/inbox");
  });
});

describe("MainLayout's side bar with more links than fit", () => {
  // jsdom lays nothing out, so this reads the rule itself. Without it the
  // fixed side bar ran its last links and "Sign out" off the bottom of a
  // short screen, out of reach.
  it("scrolls the side bar on its own", () => {
    const layoutCss = fs.readFileSync(
      path.join(import.meta.dirname, "MainLayout.module.css"),
      "utf8",
    );
    const navbarRule = /\.shell \.navbar \{([^}]*)\}/.exec(layoutCss)?.[1] ?? "";

    expect(navbarRule).toContain("overflow-y: auto");
  });
});

describe("MainLayout's ribbon height", () => {
  it("gives the shell's header the shared ribbon height, as the ribbon's stories use", () => {
    screenIs("wide");
    renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined} signedInAs="Dr Anita Patel">
        <p>The page</p>
      </MainLayout>,
    );

    const styles = Array.from(document.querySelectorAll("style"))
      .map((element) => element.textContent ?? "")
      .join("\n");

    expect(LAYOUT_RIBBON_HEIGHT).toBe(70);
    // Mantine writes pixels as rem, scaled: 70px is 4.375rem.
    expect(styles).toContain(`--app-shell-header-height:calc(${LAYOUT_RIBBON_HEIGHT / 16}rem`);
  });
});

describe("MainLayout's footer beside the side bar", () => {
  // jsdom lays nothing out, so these check the slots carry the rules that
  // start the footer at the side bar's edge and run the side bar to the
  // bottom of the screen. The pull request's screenshots show the result.
  it("gives the shell, footer and side bar their layout classes", () => {
    screenIs("wide");
    const { container } = renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined} signedInAs="Dr Anita Patel">
        <p>The page</p>
      </MainLayout>,
    );

    const missing = "missing-css-module-class";
    const footerSlot = screen.getByRole("contentinfo").parentElement;
    const shell = container.querySelector(`.${classes.shell ?? missing}`);

    expect(footerSlot).toHaveClass(classes.footer ?? missing);
    expect(shell).not.toBeNull();
    expect(shell?.querySelector(`.${classes.navbar ?? missing}`)).toContainElement(
      screen.getByRole("button", { name: "Sign out" }),
    );
  });
});

describe("MainLayout's width", () => {
  // Every way a page could set its own width: Mantine's width props, a
  // Container, which caps its width by size, or a style or stylesheet. A
  // table column's `width` is the column's, not the page's, so it is allowed.
  const widthInCode = /\b(?:maw|miw|w)=|<Container\b|\b(?:maxWidth|minWidth)\s*:/;
  const widthInCss = /(?:^|[\s;{])(?:max-|min-)?width\s*:/m;

  it("is the only place a page's width is set, so every page is the same width", () => {
    const layout = fs.readFileSync(path.join(import.meta.dirname, "MainLayout.tsx"), "utf8");
    const pages = path.join(import.meta.dirname, "..", "..", "pages");
    const ownWidth = fs
      .readdirSync(pages, { recursive: true, encoding: "utf8" })
      .filter((name) => !/\.test\./.test(name))
      .filter((name) => {
        if (/\.tsx?$/.test(name)) {
          return widthInCode.test(fs.readFileSync(path.join(pages, name), "utf8"));
        }

        return (
          name.endsWith(".css") &&
          widthInCss.test(fs.readFileSync(path.join(pages, name), "utf8"))
        );
      });

    expect(layout).toContain("maw={LAYOUT_CONTENT_MAX_WIDTH}");
    expect(ownWidth).toEqual([]);
  });

  it("would catch a page that sets its own width in any of those ways", () => {
    const pageCode = [
      "<Stack maw={640}>",
      '<Box w="40rem">',
      "<Group miw={300}>",
      '<Container size="md">',
      "style={{ maxWidth: 600 }}",
    ];

    for (const code of pageCode) expect(widthInCode.test(code), code).toBe(true);
    expect(widthInCss.test(".page {\n  max-width: 40rem;\n}")).toBe(true);
    expect(widthInCode.test('<Button variant="outline">')).toBe(false);
    expect(widthInCode.test('<Stack gap="md" draw={draw}>')).toBe(false);
    expect(widthInCode.test('{ header: "Rows", width: "6rem" }')).toBe(false);
  });
});

describe("MainLayout's page messages", () => {
  const flash = {
    variant: "success",
    title: "Clinical safety team saved",
    description: "Dr Example is the accountable CSO.",
  };

  /** A page that saves and moves on, carrying its message. */
  function FormPage() {
    const navigate = useNavigate();

    return (
      <>
        <PageHeader title="Clinical safety team" />
        <SecondaryButton onClick={() => void navigate("/file", { state: { flash } })}>
          Save
        </SecondaryButton>
      </>
    );
  }

  /** A page that stays, and has no title of its own. */
  function UntitledPage() {
    const { showMessage } = usePageMessage();

    return (
      <SecondaryButton
        onClick={() => showMessage({ variant: "success", title: "PDF prepared" })}
      >
        Prepare
      </SecondaryButton>
    );
  }

  /** The app's router, with MainLayout around every page, as `App` has it. */
  function renderApp(initialEntry: string) {
    const page = (element: ReactNode) => (
      <MainLayout signedIn={false} onSignOut={() => undefined}>
        {element}
      </MainLayout>
    );
    const router = createMemoryRouter(
      [
        { path: "/team", element: page(<FormPage />) },
        {
          path: "/file",
          element: page(
            <>
              <PageHeader title="BP@Home" subtitle="DCB0160 · Riverbank NHS Trust" />
              <BodyText>The file&apos;s page.</BodyText>
            </>,
          ),
        },
        { path: "/untitled", element: page(<UntitledPage />) },
      ],
      { initialEntries: [initialEntry] },
    );
    render(
      <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
        <RouterProvider router={router} />
      </MantineProvider>,
    );

    return router;
  }

  it("shows a carried message once, directly below the next page's title and subtitle", async () => {
    screenIs("wide");
    renderApp("/team");
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Save" }));

    const message = await screen.findByRole("status");
    expect(message).toHaveTextContent("Clinical safety team saved");
    expect(message).toHaveTextContent("Dr Example is the accountable CSO.");
    expect(screen.getAllByText("Clinical safety team saved")).toHaveLength(1);
    expectDirectlyBelowTitle(message);
  });

  it("closes the message with its close button", async () => {
    screenIs("wide");
    renderApp("/team");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Clinical safety team saved");

    await user.click(screen.getByRole("button", { name: "Dismiss" }));

    expect(screen.queryByText("Clinical safety team saved")).not.toBeInTheDocument();
  });

  it("does not say it again after a reload, or on coming back to the page", async () => {
    screenIs("wide");
    const router = renderApp("/team");
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Clinical safety team saved");

    // A reload reads the history entry again, which no longer holds the flash.
    expect(router.state.location.state).not.toHaveProperty("flash");

    await act(() => router.navigate("/team"));
    await act(() => router.navigate(-1));

    expect(await screen.findByRole("heading", { name: "BP@Home" })).toBeInTheDocument();
    expect(screen.queryByText("Clinical safety team saved")).not.toBeInTheDocument();
  });

  it("shows a message above the content of a page with no title", async () => {
    screenIs("wide");
    renderApp("/untitled");
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Prepare" }));

    const message = await screen.findByRole("status");
    expect(message).toHaveTextContent("PDF prepared");
    expect(screen.getByRole("main")).toContainElement(message);
    expect(
      message.compareDocumentPosition(screen.getByRole("button", { name: "Prepare" })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("MainLayout's public view", () => {
  /** A signed-in frame, as `App` draws it, around `children`. */
  function signedInAround(children: ReactNode) {
    return renderWithRouter(
      <MainLayout signedIn onSignOut={() => undefined} signedInAs="Dr Anita Patel">
        {children}
      </MainLayout>,
    );
  }

  function expectPublicView() {
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open navigation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Inbox" })).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Keyboard shortcuts" })).toBeInTheDocument();
  }

  it("shows a welcome page to somebody signed in as it shows it signed out, on a wide screen", () => {
    screenIs("wide");
    signedInAround(
      <WelcomeLayout>
        <p>Confirm your email address</p>
      </WelcomeLayout>,
    );

    expectPublicView();
    expect(screen.getByRole("main")).toHaveTextContent("Confirm your email address");
  });

  it("shows no burger or drawer on a welcome page on a narrow screen", () => {
    screenIs("narrow");
    signedInAround(
      <WelcomeLayout>
        <p>Confirm your email address</p>
      </WelcomeLayout>,
    );

    expectPublicView();
    // The navigation shortcut has no drawer to open here.
    fireEvent.keyDown(document, { key: "m", code: "KeyM", altKey: true, shiftKey: true });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // The Turva name shows, as it does wherever there is no burger.
    expect(screen.getByRole("link", { name: "Turva" })).toBeInTheDocument();
  });

  it("still opens keyboard help on a welcome page", async () => {
    screenIs("wide");
    signedInAround(
      <WelcomeLayout>
        <p>Reset your password</p>
      </WelcomeLayout>,
    );

    fireEvent.keyDown(document, { key: "k", code: "KeyK", altKey: true, shiftKey: true });

    expect(
      await screen.findByRole("dialog", { name: "Keyboard shortcuts" }),
    ).toBeInTheDocument();
  });

  it("brings the side bar back when the welcome page gives way to an ordinary one", async () => {
    screenIs("wide");
    function Pages() {
      const [confirmed, setConfirmed] = useState(false);

      return confirmed ? (
        <p>Your safety files</p>
      ) : (
        <WelcomeLayout>
          <SecondaryButton onClick={() => setConfirmed(true)}>
            Open your safety files
          </SecondaryButton>
        </WelcomeLayout>
      );
    }
    signedInAround(<Pages />);
    expectPublicView();

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Open your safety files" }));

    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inbox" })).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Signed in as Dr Anita Patel");
  });

  it("keeps the public view while any welcome layout is still open", async () => {
    screenIs("wide");
    function TwoAtOnce() {
      const [both, setBoth] = useState(true);

      return (
        <>
          <WelcomeLayout>
            <p>The page staying open</p>
          </WelcomeLayout>
          {both && (
            <WelcomeLayout>
              <SecondaryButton onClick={() => setBoth(false)}>Close one</SecondaryButton>
            </WelcomeLayout>
          )}
        </>
      );
    }
    signedInAround(<TwoAtOnce />);

    await userEvent.setup().click(screen.getByRole("button", { name: "Close one" }));

    expect(screen.queryByRole("button", { name: "Close one" })).not.toBeInTheDocument();
    expectPublicView();
  });

  it("keeps the public view under strict mode, which runs every effect twice", () => {
    screenIs("wide");
    render(
      <StrictMode>
        <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
          <RouterProvider
            router={createMemoryRouter([
              {
                path: "/",
                element: (
                  <MainLayout signedIn onSignOut={() => undefined} signedInAs="Dr Anita Patel">
                    <WelcomeLayout>
                      <p>Confirm your email address</p>
                    </WelcomeLayout>
                  </MainLayout>
                ),
              },
            ])}
          />
        </MantineProvider>
      </StrictMode>,
    );

    expectPublicView();
  });
});

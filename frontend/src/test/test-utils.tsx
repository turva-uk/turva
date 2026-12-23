/**
 * Testing Utilities
 *
 * Custom render functions and utilities for testing React components
 * with common providers (Router, Mantine, Auth).
 */

/* eslint-disable react-refresh/only-export-components */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { RenderOptions } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import {
  BrowserRouter,
  createMemoryRouter,
  RouterProvider,
  type RouteObject,
} from "react-router";
import type { ReactElement, ReactNode } from "react";
import { theme, cssVariablesResolver } from "@/theme";
import { PageMessageProvider } from "@/components/page-message";

/**
 * Render options with all providers
 */
interface AllProvidersOptions extends Omit<RenderOptions, "wrapper"> {
  /** Initial route for React Router */
  initialRoute?: string;
  /** Route path pattern (e.g. "/safety-files/:slug") for route params */
  routePath?: string;
  /**
   * Navigation state for the initial route, as the page before it passes
   * with `navigate(path, { state })`. Needs `routePath`.
   */
  initialState?: unknown;
}

/**
 * Wrapper with Mantine Provider
 */
function MantineWrapper({ children }: { children: ReactNode }) {
  return (
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
      {children}
    </MantineProvider>
  );
}

/**
 * Wrapper with Router and Mantine
 *
 * It holds the page messages, so a page tested on its own can show one under
 * its `PageHeader`. It draws no fallback display: `MainLayout` draws that,
 * and a test that renders `MainLayout` would otherwise show a message twice.
 */
function RouterAndMantineWrapper({ children }: { children: ReactNode }) {
  return (
    <BrowserRouter>
      <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
        <PageMessageProvider>{children}</PageMessageProvider>
      </MantineProvider>
    </BrowserRouter>
  );
}

/**
 * Render component with Mantine Provider
 *
 * Use this for testing components that use Mantine UI components
 * but don't need routing or authentication.
 *
 * @example
 * const { getByText } = renderWithMantine(<MyComponent />);
 */
export function renderWithMantine(ui: ReactElement, options?: Omit<RenderOptions, "wrapper">) {
  return render(ui, { wrapper: MantineWrapper, ...options });
}

/**
 * Render component with Router and Mantine Provider
 *
 * Use this for testing components that use routing (Link, useNavigate)
 * and Mantine UI components.
 *
 * If you need to test route parameters, provide both `routePath` and `initialRoute`:
 * @example
 * // For a route with params like "/safety-files/:slug"
 * const { getByRole } = renderWithRouter(<SafetyFileDetailPage />, {
 *   routePath: "/safety-files/:slug",
 *   initialRoute: "/safety-files/example"
 * });
 *
 * @example
 * // For simple routes without params
 * const { getByRole } = renderWithRouter(<LoginPage />);
 */
export function renderWithRouter(ui: ReactElement, options?: AllProvidersOptions) {
  const { initialRoute, routePath, initialState, ...renderOptions } = options ?? {};

  // If a routePath is provided, use a data router to support useBlocker/useParams
  if (routePath) {
    const router = createMemoryRouter(
      [
        {
          path: routePath,
          element: <PageMessageProvider>{ui}</PageMessageProvider>,
        },
      ],
      {
        initialEntries: [{ pathname: initialRoute || "/", state: initialState }],
      },
    );
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
        {children}
      </MantineProvider>
    );
    return render(<RouterProvider router={router} />, {
      wrapper: Wrapper,
      ...renderOptions,
    });
  }

  // Otherwise use BrowserRouter for simple routes
  if (initialRoute) {
    window.history.pushState({}, "Test page", initialRoute);
  }

  return render(ui, { wrapper: RouterAndMantineWrapper, ...renderOptions });
}

/**
 * Render a list of routes, as `routes.tsx` declares them, at an address.
 *
 * For a test of the routes themselves rather than of one page: their
 * guards, and the lazy pages they load. A data router renders once the
 * matched route's lazy page has loaded, so wait with `findBy...`.
 *
 * @example
 * renderRoutes([safetyFilesRoute], "/safety-files");
 * expect(await screen.findByText("404 - Page not found")).toBeInTheDocument();
 */
export function renderRoutes(routes: RouteObject[], initialRoute: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [initialRoute],
  });

  return render(<RouterProvider router={router} />, {
    wrapper: MantineWrapper,
  });
}

/**
 * Create a mock fetch response
 *
 * Helper for creating mock fetch responses in tests.
 *
 * @example
 * global.fetch = vi.fn().mockResolvedValue(
 *   createMockResponse({ data: "test" })
 * );
 */
export function createMockResponse(
  data: unknown,
  options: { status?: number; statusText?: string } = {},
): Response {
  const { status = 200, statusText = "OK" } = options;

  // A real Response, so every member a caller might read is there and
  // `ok` follows the status as it does in a browser
  return new Response(JSON.stringify(data), {
    status,
    statusText,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Wait for a condition to be true
 *
 * Alternative to waitFor that's more flexible.
 *
 * @example
 * await waitForCondition(() => mockFn.mock.calls.length > 0);
 */
export async function waitForCondition(
  condition: () => boolean,
  timeout = 1000,
): Promise<void> {
  const startTime = Date.now();

  while (!condition()) {
    if (Date.now() - startTime > timeout) {
      throw new Error("Timeout waiting for condition");
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/**
 * Convert a length written in `rem` into the `px` string a computed style
 * reports.
 *
 * From jsdom 30 onwards `getComputedStyle` resolves relative lengths against
 * the root font size rather than echoing the authored value back, so
 * `toHaveStyle({ height: "8rem" })` no longer matches an element styled
 * `height: 8rem` - the computed value is `128px`. Wrapping the authored value
 * keeps the assertion readable and leaves the arithmetic in one place.
 *
 * Multiple values are converted individually, so shorthands work too.
 *
 * @example
 * expect(img).toHaveStyle({ height: remToPx("8rem") }); // "128px"
 * expect(button).toHaveStyle({ padding: remToPx("0.5rem 1rem") }); // "8px 16px"
 */
export function remToPx(value: string, rootFontSize = 16): string {
  return value
    .trim()
    .split(/\s+/)
    .map((part) => {
      const match = /^(-?(?:\d*\.)?\d+)rem$/.exec(part);
      if (!match) return part;
      const px = Number(match[1]) * rootFontSize;
      // Trim floating-point noise (2.1rem * 16 = 33.6, not 33.599999999999994)
      return `${Number(px.toFixed(5))}px`;
    })
    .join(" ");
}

/** A CSS property as `element.style` names it, such as `fontSize`. */
type InlineStyleProperty = {
  [Key in keyof CSSStyleDeclaration]: CSSStyleDeclaration[Key] extends string ? Key : never;
}[keyof CSSStyleDeclaration];

/**
 * Assert an element's inline style, property by property and exactly.
 *
 * For a style set to a CSS variable, such as Mantine's
 * `var(--mantine-font-size-md)`. jsdom resolves only the variables the
 * theme's resolver defines, so `toHaveStyle` reads Mantine's own variables
 * as unset; the inline style is what the component actually set.
 *
 * @example
 * expectInlineStyle(label, { fontSize: "var(--mantine-font-size-md)" });
 */
export function expectInlineStyle(
  element: HTMLElement,
  expected: Partial<Record<InlineStyleProperty, string>>,
): void {
  for (const [property, value] of Object.entries(expected)) {
    expect(element.style.getPropertyValue(toKebabCase(property)), property).toBe(value);
  }
}

/** `fontSize` to `font-size`, as `getPropertyValue` wants it. */
function toKebabCase(property: string): string {
  return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/**
 * Assert that nothing is written between the page's title and an element,
 * such as the error from a failed save. A subtitle is part of the title:
 * `PageHeader` groups the two in an `hgroup`. The page's other messages,
 * in the slot under the title, are not counted: with two there, the
 * second has the first above it, and both are where they should be.
 *
 * @example
 * expectDirectlyBelowTitle(await screen.findByRole("alert"));
 */
export function expectDirectlyBelowTitle(element: HTMLElement): void {
  const heading = document.querySelector("h1");
  if (!heading) throw new Error("The page has no title");
  const title = heading.closest("hgroup") ?? heading;

  const between: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode;
    const isBetween =
      !title.contains(text) &&
      !element.contains(text) &&
      title.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING &&
      element.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_PRECEDING;

    // Mantine puts some of its styles in the body, which nobody reads. The
    // title's own action, such as an Edit button, sits beside it in the
    // same row, so it is part of the title, not something below it. The
    // other messages in the slot under the title are the slot's own.
    const ignored = text.parentElement?.closest(
      "style, [data-page-header-action], [data-page-messages]",
    );

    if (isBetween && !ignored && text.textContent?.trim()) {
      between.push(text.textContent);
    }
  }

  expect(
    title.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING,
    "the element comes after the title",
  ).toBeTruthy();
  expect(between, "text between the title and the element").toEqual([]);
}

/** The test ids of the message cards too big for a welcome page's form column. */
const MESSAGE_CARDS = ["state-message", "result-message", "form-status"] as const;

/**
 * Assert that the form column of a `WelcomeLayout` page holds no message
 * card. That column is 40% of the width, where `StateMessage`,
 * `ResultMessage` and `FormStatus` are too big: a page there says how it
 * went with `MiniStateMessage` instead. Fails if the page
 * has no welcome form column, so a page that moves to another layout is
 * noticed rather than passed.
 *
 * @example
 * await screen.findByText("Request sent");
 * expectNoMessageCard();
 */
export function expectNoMessageCard(): void {
  const column = screen.getByTestId("welcome-form");

  for (const card of MESSAGE_CARDS) {
    expect(within(column).queryAllByTestId(card), `a ${card} card in the form column`).toEqual(
      [],
    );
  }
}

/**
 * Assert that the `FieldNotice` on screen says *title* in bold, then
 * *description* beneath it. They are separate lines, so each is checked on
 * its own rather than run together.
 *
 * @example
 * expectFieldNotice("Nothing was pasted", "A locked part cannot be pasted over: ...");
 */
export function expectFieldNotice(title: string, description: string): void {
  const notice = screen.getByTestId("field-notice");

  expect(notice).toHaveAttribute("role", "status");
  expect(within(notice).getByText(title)).toBeInTheDocument();
  expect(within(notice).getByText(description)).toBeInTheDocument();
}

/**
 * The `GuidanceNote` on screen whose title is *title*. For a note that
 * takes no live role, which `getByRole` cannot find by name. Fails unless
 * exactly one note has that title.
 *
 * @example
 * expect(getGuidanceNote("Read-only hazard")).toHaveTextContent(/under review/);
 */
export function getGuidanceNote(title: string): HTMLElement {
  const notes = screen
    .queryAllByTestId("guidance-note")
    .filter((note) => within(note).queryByText(title, { exact: true }) !== null);

  expect(notes, `one guidance note titled "${title}"`).toHaveLength(1);

  return notes[0] as HTMLElement;
}

/**
 * Check that hovering over `target` shows `text` in the app's tooltip, and
 * that nothing on the page leans on the browser's own `title` tooltip.
 */
export async function expectHoverHint(target: Element, text: string | RegExp): Promise<void> {
  await userEvent.hover(target);
  expect(await screen.findByRole("tooltip")).toHaveTextContent(text);
  expect(document.querySelector("[title]:not(iframe)")).toBeNull();
  await userEvent.unhover(target);
}

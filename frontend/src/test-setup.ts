import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

Object.defineProperty(document, "fonts", { value: new EventTarget() });

// How long a `findBy` or `waitFor` waits before failing. Testing Library's
// default is one second, and a page that renders, saves and moves on can take
// longer than that when the machine is busy running the rest of the suite:
// "uploads once, however quickly the form is sent twice" failed that way,
// still on its upload page after a second, with the one upload already made.
// Waiting longer changes only how slowly a broken test fails, never what a
// test checks. Each test still has five seconds in all.
configure({ asyncUtilTimeout: 3000 });

// jsdom has no layout observer. Mantine's dropdown scroll area requires the
// browser API even when closed; rendered sizing is checked in a real browser.
Object.defineProperty(globalThis, "ResizeObserver", {
  writable: true,
  value: class ResizeObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
});

// jsdom does not scroll. Mantine's Select and Combobox, and FormStatus,
// which brings a new message into view, call scrollIntoView; where the
// element lands is checked in a real browser.
window.HTMLElement.prototype.scrollIntoView = () => undefined;
// A message under the page's title scrolls the window up to the title.
window.scrollTo = () => undefined;

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

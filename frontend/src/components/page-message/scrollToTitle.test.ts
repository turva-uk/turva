import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollToTitle, titleAbove } from "./scrollToTitle";

/** Places an element's top this many pixels down the window. */
function placeAt(element: HTMLElement, top: number, height = 40) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 800, height));
}

/** A page as `PageHeader` draws it: a title, then the slot with a card in it. */
function page(): { title: HTMLElement; card: HTMLElement; ribbon: HTMLElement } {
  document.body.innerHTML = `
    <header class="mantine-AppShell-header">Turva</header>
    <main>
      <div><h1>Riverbank Health Federation</h1></div>
      <div data-page-messages=""><div><div id="card">Nothing saved</div></div></div>
    </main>`;
  const find = (selector: string) => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`No ${selector}`);
    return element;
  };

  return {
    title: find("main > div"),
    card: find("#card"),
    ribbon: find(".mantine-AppShell-header"),
  };
}

describe("scrollToTitle", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("finds the title block just before the slot", () => {
    const { title, card } = page();

    expect(titleAbove(card)).toBe(title);
  });

  it("finds no title above the layout's fallback slot, on a page with no header", () => {
    document.body.innerHTML = `
      <nav>Safety files</nav>
      <div data-page-messages=""><div id="card">Nothing saved</div></div>`;
    const card = document.querySelector<HTMLElement>("#card");
    if (!card) throw new Error("No card");

    expect(titleAbove(card)).toBeNull();
  });

  it("scrolls the window so the title sits just below the ribbon, not the card", () => {
    const { title, card, ribbon } = page();
    const toWindow = vi.spyOn(window, "scrollTo");
    const toCard = vi.spyOn(card, "scrollIntoView");
    vi.spyOn(window, "scrollY", "get").mockReturnValue(1000);
    placeAt(ribbon, 0, 60);
    // Scrolled past: the title is 300 pixels above the window's top.
    placeAt(title, -300);
    placeAt(card, -200);

    scrollToTitle(card, "instant");

    // 1000 + (-300) - 60 - 20: the title lands 20 pixels below the ribbon.
    expect(toWindow).toHaveBeenCalledWith({ top: 620, behavior: "instant" });
    expect(toCard).not.toHaveBeenCalled();
  });

  it("scrolls to the card itself when it is not under a title, as in a story", () => {
    document.body.innerHTML = `<div id="card">Nothing saved</div>`;
    const card = document.querySelector<HTMLElement>("#card");
    if (!card) throw new Error("No card");
    const toWindow = vi.spyOn(window, "scrollTo");
    const toCard = vi.spyOn(card, "scrollIntoView");

    scrollToTitle(card, "smooth");

    expect(toCard).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
    expect(toWindow).not.toHaveBeenCalled();
  });

  it("scrolls to the card when the title is so tall the card would start low", () => {
    const { title, card, ribbon } = page();
    const toWindow = vi.spyOn(window, "scrollTo");
    const toCard = vi.spyOn(card, "scrollIntoView");
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(800);
    placeAt(ribbon, 0, 60);
    placeAt(title, -900, 860);
    placeAt(card, -40);

    scrollToTitle(card, "instant");

    expect(toCard).toHaveBeenCalledWith({ behavior: "instant", block: "start" });
    expect(toWindow).not.toHaveBeenCalled();
  });
});

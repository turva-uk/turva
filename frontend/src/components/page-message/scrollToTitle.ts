/**
 * Brings a message card under the page's title into view with the title
 * above it, so a person who pressed a button low on the page sees what
 * the message is about as well as the message. Scrolling the card itself
 * to the top of the window left the title hidden just above it.
 *
 * A card drawn where it is written, as in a story or a pop-up, has no
 * title above it, and scrolls itself into view as before.
 */

/** The gap left between the app's ribbon and the title, in pixels. */
const GAP_BELOW_RIBBON = 20;

/**
 * The title block just before the slot the card is in, if it is in one.
 * The page's `h1` is in it, or is it. The layout's fallback slot, on a page
 * with no header, has no title above it.
 */
export function titleAbove(card: HTMLElement): HTMLElement | null {
  const slot = card.closest<HTMLElement>("[data-page-messages]");
  const title = slot?.previousElementSibling;

  if (!(title instanceof HTMLElement)) return null;

  return title.matches("h1") || title.querySelector("h1") ? title : null;
}

/** Scrolls the page so the title above the card, and the card, show below the ribbon. */
export function scrollToTitle(card: HTMLElement, behavior: ScrollBehavior): void {
  const title = titleAbove(card);

  if (!title) {
    card.scrollIntoView({ behavior, block: "start" });
    return;
  }

  // The app's ribbon is fixed over the top of the page, so the title goes
  // just below it, not to the very top of the window.
  const ribbon = document.querySelector<HTMLElement>(".mantine-AppShell-header");
  const covered = ribbon ? ribbon.getBoundingClientRect().bottom : 0;
  const shift = title.getBoundingClientRect().top - covered - GAP_BELOW_RIBBON;

  // A title so tall that the card would start low in the window loses to
  // the card: the message is what the person must see.
  if (card.getBoundingClientRect().top - shift > window.innerHeight * 0.75) {
    card.scrollIntoView({ behavior, block: "start" });
    return;
  }

  window.scrollTo({ top: Math.max(0, window.scrollY + shift), behavior });
}

/**
 * The class a message card's focusable box carries, so a card that takes
 * focus shows the app's focus ring, drawn in `src/styles/focus-ring.css`.
 *
 * A failure card takes focus as it appears, so it is heard. Its box is a
 * plain `div` with `tabindex="-1"`, and after a script moves focus Chrome
 * draws its own black outline round it, tight against the card's edge and
 * square at its rounded corners.
 */
export const MESSAGE_CARD_FOCUS = "message-card-focus";

/**
 * An HTML comment, `<!-- … -->`: a note the published page does not show.
 *
 * Nobody can make a note in the editor, so the editor never holds one: a
 * part holding a note opens locked, and is kept exactly as it was stored.
 * The readers still tell a note apart from other HTML, so a note is never
 * taken for raw HTML, which is never read at all.
 */

const OPEN = "<!--";
const CLOSE = "-->";

/**
 * What lies between a comment's markers, when the HTML is one comment
 * and nothing else. Found by position rather than by pattern, since the
 * text is untrusted.
 */
export function commentBody(html: string): string | null {
  const raw = html.trim();

  if (!raw.startsWith(OPEN) || !raw.endsWith(CLOSE)) return null;

  const body = raw.slice(OPEN.length, raw.length - CLOSE.length);

  // A second comment, or text after the first, is not one comment.
  if (body.includes(CLOSE)) return null;

  return body;
}

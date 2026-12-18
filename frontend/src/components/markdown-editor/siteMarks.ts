/**
 * Underline and strikethrough, read as a safety file's own site reads
 * them. Shared by the editor's comparison reader, `structureOf`, and by
 * `MarkdownView`, which draws a locked part, so both show a part's words
 * as the site does.
 *
 * A site that names `pymdownx.caret` and `pymdownx.tilde` underlines
 * `^^words^^` and strikes through `~~words~~`. A site that names neither
 * shows both as typed.
 */

import { Tokenizer, type MarkedExtension, type Token, type Tokens } from "marked";

/** An underlined run of words, `^^words^^`, as `pymdownx.caret` reads it. */
interface UnderlineToken {
  type: "underline";
  raw: string;
  tokens: Token[];
}

const UNDERLINE = /^\^\^(?=[^\s^])((?:\\[\s\S]|[^\\])*?[^\s\\])\^\^(?!\^)/;

/** The delimiters an underline or a strikethrough is written with. */
const DELIMITER: Record<string, string> = { underline: "^^", del: "~~" };

const isEmphasis = (token: Token): boolean => token.type === "em" || token.type === "strong";

/** The tokens inside a token, not looking inside a link, which starts afresh. */
function inside(token: Token): Token[] {
  if (token.type === "link" || !("tokens" in token) || !Array.isArray(token.tokens)) return [];

  return token.tokens as Token[];
}

function holdsEmphasis(token: Token): boolean {
  return inside(token).some((child) => isEmphasis(child) || holdsEmphasis(child));
}

/**
 * Inside italic or bold words, the site does not read an underline or a
 * strikethrough that holds italic or bold words itself: `*~~**a**~~*`
 * shows its tildes. Its Markdown reads italic and bold first, so the
 * tildes it meets inside are no longer around words. A link starts afresh,
 * so `*[~~**a**~~](address)*` is read in full.
 */
function unreadInside(tokens: Token[]): void {
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];

    if (!token) continue;

    const delimiter = DELIMITER[token.type];

    if (delimiter && holdsEmphasis(token)) {
      const asTyped = (): Tokens.Text => ({ type: "text", raw: delimiter, text: delimiter });
      const held = inside(token);

      tokens.splice(index, 1, asTyped(), ...held, asTyped());
      index--;
      continue;
    }
    unreadInside(inside(token));
  }
}

/**
 * Underline and strikethrough as a safety file's site reads them when it
 * names `pymdownx.caret` and `pymdownx.tilde`: `^^words^^` underlined and
 * `~~words~~` struck through. A single `~` is not strikethrough there, as
 * it is in GitHub's dialect, so only a pair of tildes is.
 */
export const marksMarkedExtension: MarkedExtension = {
  extensions: [
    {
      name: "underline",
      level: "inline",
      start(source: string) {
        const at = source.indexOf("^^");

        return at < 0 ? undefined : at;
      },
      tokenizer(source: string): UnderlineToken | undefined {
        const found = UNDERLINE.exec(source);

        if (!found?.[1]) return undefined;

        return { type: "underline", raw: found[0], tokens: this.lexer.inlineTokens(found[1]) };
      },
      renderer(token) {
        return `<ins>${this.parser.parseInline((token as UnderlineToken).tokens)}</ins>`;
      },
    },
  ],
  tokenizer: {
    del(source: string, masked: string, previous?: string) {
      const token = Tokenizer.prototype.del.call(this, source, masked, previous);

      // Undefined, not false, so marked does not try its own reading after.
      return token?.raw.startsWith("~~") ? token : undefined;
    },
  },
  walkTokens(token) {
    if (isEmphasis(token)) unreadInside(inside(token));
  },
};

/**
 * No strikethrough at all, as a site that names neither add-on reads a
 * text: `~~words~~` is shown as typed, tildes and all.
 */
export const noMarksMarkedExtension: MarkedExtension = {
  tokenizer: {
    del() {
      // Undefined, not false, so marked does not try its own reading after.
      return undefined;
    },
  },
};

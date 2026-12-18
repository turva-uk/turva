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

import { Tokenizer, type MarkedExtension, type Token } from "marked";

/** An underlined run of words, `^^words^^`, as `pymdownx.caret` reads it. */
interface UnderlineToken {
  type: "underline";
  raw: string;
  tokens: Token[];
}

const UNDERLINE = /^\^\^(?=[^\s^])((?:\\[\s\S]|[^\\])*?[^\s\\])\^\^(?!\^)/;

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

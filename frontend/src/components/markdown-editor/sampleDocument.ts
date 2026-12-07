/**
 * A short fictional document, as the server would send its blocks, for
 * stories. It holds editable text, a note the template leaves as an HTML
 * comment, and two parts the editor keeps locked: one of raw HTML, whose
 * words the editor cannot show, and one the server locked whose words all
 * survive unlocking.
 */

import type { OpenedBlock } from "./blocks";
import { structureOf } from "./structure";

function opened(id: number, text: string, overrides: Partial<OpenedBlock> = {}): OpenedBlock {
  return {
    id,
    kind: "paragraph",
    text,
    sha256: `fictional hash ${String(id)}`,
    structure: structureOf(text),
    editable: true,
    ...overrides,
  };
}

export const SAMPLE_DOCUMENT_BLOCKS: readonly OpenedBlock[] = [
  opened(0, "## 6. Conclusion and sign-off", { kind: "heading" }),
  opened(1, "<!-- This section is completed by the Clinical Safety Officer at approval. -->", {
    kind: "html",
  }),
  opened(
    2,
    "The residual risk of every fictional hazard is **acceptable**, subject to the controls in section 5.",
  ),
  opened(3, '<div class="sign-off">Signed for the fictional Riverbank deployment.</div>', {
    kind: "html",
    editable: false,
  }),
  opened(4, "Reviewed at the fictional safety board in March.", { editable: false }),
];

/** The locked part whose words the editor cannot show. */
export const SAMPLE_HTML_PART = 3;
/** The locked part whose words all survive unlocking. */
export const SAMPLE_PLAIN_PART = 4;

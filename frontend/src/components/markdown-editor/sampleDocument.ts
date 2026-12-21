/**
 * A short fictional document, as the server would send its blocks, for
 * stories. It holds editable text, a note the template leaves as an HTML
 * comment, and two parts the editor keeps locked: one of raw HTML, holding
 * an image whose description unlocking loses, and one the server locked
 * whose words all survive unlocking.
 */

import type { OpenedBlock } from "./blocks";
import { structureOf } from "./structure";

/** One part as the server would send it, editable unless told otherwise. */
export function opened(
  id: number,
  text: string,
  overrides: Partial<OpenedBlock> = {},
): OpenedBlock {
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
  opened(1, "To be completed by the Clinical Safety Officer at approval."),
  opened(
    2,
    "The residual risk of every fictional hazard is **acceptable**, subject to the controls in section 5.",
  ),
  opened(
    3,
    '<div class="sign-off"><img alt="Officer\'s signature"> Signed for the fictional Riverbank deployment.</div>',
    {
      kind: "html",
      editable: false,
    },
  ),
  opened(4, "Reviewed at the fictional safety board in March.", { editable: false }),
];

/**
 * The locked part of raw HTML, with an image whose description unlocking
 * loses. Nobody can type HTML in Turva: a part like this comes from the
 * file being written outside it, which is what unlocking is for.
 */
export const SAMPLE_HTML_PART = 3;
/** The locked part whose words all survive unlocking. */
export const SAMPLE_PLAIN_PART = 4;

/**
 * One callout of each type a safety file's site draws, as the server would
 * send them. Nobody can make a callout in the editor, so each opens as a
 * locked part, drawn as a box with its title.
 */
export const SAMPLE_CALLOUT_BLOCKS: readonly OpenedBlock[] = [
  opened(0, '!!! note "Before you sign"\n    Check every fictional hazard has an owner.', {
    kind: "admonition",
  }),
  opened(1, "!!! tip\n    The fictional hazard log is rebuilt on every save.", {
    kind: "admonition",
  }),
  opened(2, '!!! warning "Residual risk"\n    Two fictional hazards remain at level 3.', {
    kind: "admonition",
  }),
  opened(3, '!!! danger "Not for deployment"\n    This fictional system is not yet approved.', {
    kind: "admonition",
  }),
  opened(
    4,
    '??? info "How risk is derived"\n    From severity and likelihood, never entered.',
    {
      kind: "details",
    },
  ),
  opened(5, '???+ success "Reviewed"\n    Reviewed at the fictional safety board in March.', {
    kind: "details",
  }),
];

/**
 * The same callouts in a safety file made since 21 December 2026, whose
 * site draws no callout: each is the words typed, read as the server reads
 * them there, and opens for editing as words.
 */
export const SAMPLE_PLAIN_CALLOUT_BLOCKS: readonly OpenedBlock[] = SAMPLE_CALLOUT_BLOCKS.map(
  (block) => ({ ...block, structure: structureOf(block.text, true, false) }),
);

/**
 * What Word on the desktop puts on the clipboard for a short fictional
 * passage: a section wrapper, styles, classes, its own markup, and its
 * lists written as styled paragraphs.
 */
export const SAMPLE_WORD_CLIPBOARD = `<html xmlns:o="urn:schemas-microsoft-com:office:office">
<head><meta charset="utf-8"><style>p.MsoNormal { margin: 0cm; }</style></head>
<body lang=EN-GB>
<!--StartFragment-->
<div class=WordSection1>
<h2 style='margin-top:12pt'><span lang=EN-GB>Hazard review</span></h2>
<p class=MsoNormal>The fictional ward uses <b>two</b> checks and <i>one</i>
reminder.<o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='text-indent:-18pt;mso-list:l0 level1 lfo1'><!--[if !supportLists]--><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><!--[endif]-->First check</p>
<p class=MsoListParagraphCxSpMiddle style='text-indent:-18pt;mso-list:l0 level2 lfo1'><!--[if !supportLists]--><span style='font-family:"Courier New"'><span style='mso-list:Ignore'>o<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><!--[endif]-->A detail</p>
<p class=MsoListParagraphCxSpLast style='text-indent:-18pt;mso-list:l0 level1 lfo1'><!--[if !supportLists]--><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span></span><!--[endif]-->Second check</p>
<p class=MsoListParagraph style='text-indent:-18pt;mso-list:l1 level1 lfo2'><!--[if !supportLists]--><span style='mso-list:Ignore'>1.<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span><!--[endif]-->Numbered step</p>
<table class=MsoTableGrid border=1>
 <tr><td><p class=MsoNormal><b>Hazard</b></p></td><td><p class=MsoNormal><b>Owner</b></p></td></tr>
 <tr><td><p class=MsoNormal>Wrong dose</p></td><td><p class=MsoNormal>Fictional pharmacist</p></td></tr>
</table>
<p class=MsoNormal>See <a href="https://example.org/fictional-guide">the guide</a>.</p>
<p class=MsoNormal><o:p>&nbsp;</o:p></p>
</div>
<!--EndFragment-->
</body></html>`;

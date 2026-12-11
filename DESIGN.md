---
name: Turva public website and documentation
description: The existing Turva identity applied to the public Zensical website and reading pages.
colors:
  purple: "#716c9e"
  purple-deep: "#474470"
  link: "#5f5a8a"
  link-hover: "#54507c"
  yellow: "#dec55e"
  ink-on-yellow: "#1a1a2e"
  surface: "#ffffff"
  surface-tint: "#f3f2ff"
  line: "#c5c3d9"
typography:
  display:
    fontFamily: "Finlandica, Atkinson Hyperlegible Next, sans-serif"
    fontSize: "64px"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "normal"
  wordmark:
    fontFamily: "Finlandica, Atkinson Hyperlegible Next, sans-serif"
    fontSize: "32px"
    fontWeight: 700
  title:
    fontFamily: "Atkinson Hyperlegible Next, sans-serif"
    fontSize: "38px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "normal"
  headline:
    fontFamily: "Atkinson Hyperlegible Next, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "normal"
  subheading:
    fontFamily: "Atkinson Hyperlegible Next, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: "normal"
  home-headline:
    fontFamily: "Atkinson Hyperlegible Next, sans-serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.3
  home-subheading:
    fontFamily: "Atkinson Hyperlegible Next, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.35
  introduction:
    fontFamily: "Atkinson Hyperlegible Next, sans-serif"
    fontSize: "24px"
    lineHeight: 1.45
  body:
    fontFamily: "Atkinson Hyperlegible Next, sans-serif"
    fontSize: "19px"
    lineHeight: 1.6
  label:
    fontFamily: "Atkinson Hyperlegible Next, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.4
rounded:
  button: "0.25rem"
spacing:
  small: "0.5rem"
  action-gap: "0.75rem"
  base: "1rem"
  mobile-column-gap: "1.5rem"
  comparison-padding: "1.75rem"
  section-gap: "2rem"
  column-gap: "2.5rem"
  section-block: "2.75rem"
components:
  button-primary:
    backgroundColor: "{colors.purple-deep}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.button}"
    padding: "0.6rem 1rem"
  button-primary-hover:
    backgroundColor: "{colors.link-hover}"
    textColor: "{colors.surface}"
  button-outline:
    textColor: "{colors.purple-deep}"
    typography: "{typography.label}"
    rounded: "{rounded.button}"
    padding: "0.6rem 1rem"
  button-outline-hover:
    backgroundColor: "{colors.link-hover}"
    textColor: "{colors.surface}"
  website-navigation:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.link}"
    padding: "0.5rem 1rem"
  availability-note:
    backgroundColor: "{colors.surface-tint}"
    textColor: "{colors.purple-deep}"
    typography: "{typography.body}"
    padding: "0.5rem 0.75rem"
  evidence-section:
    backgroundColor: "{colors.surface-tint}"
    textColor: "{colors.purple-deep}"
    padding: "2.75rem 2.5rem"
  search-field:
    textColor: "{colors.purple-deep}"
    size: "19px"
---

<!-- Canonical DESIGN.md format uses a nested title token, an emphasised north-star line and colon-ended Do/Don't headings. -->
<!-- markdownlint-disable MD025 MD026 MD036 -->

# Design System: Turva public website and documentation

<!-- cspell:ignore Hyperlegible Finlandica Fontsource Kuftinoff Zensical wght javascripts reflow -->

## Overview

**Creative North Star: "Turva's existing identity"**

This system applies only to the public website and documentation built from `docs/`. It records the implemented extension of Turva's accepted seatbelt mark, purple/yellow palette and Finlandica wordmark. It introduces no replacement identity. `frontend/src/theme.ts` remains canonical for application styling; the website's typography roles, spacing and breakpoints do not change the application.

The website uses recognisable brand regions around white reading surfaces. Dark purple text, readable type and familiar Zensical navigation support clinical safety documentation. Copy is factual British English: visual emphasis must not make planned work look available or turn a safety-status note into small print. Page-specific content and hosting choices remain in `PRODUCT.md` and the surface brief, not in the token system.

**Key Characteristics:**

- The existing seatbelt SVG and Finlandica wordmark identify Turva.
- White reading surfaces use dark purple foundation text.
- Yellow regions carry dark ink; links remain identifiable without colour alone.
- All visible text is at least 19px, including navigation, search and supporting notes.
- Open sections, spacing and rules organise the public homepage without floating feature cards.

Extraction sources: `docs/docs/stylesheets/extra.css`, `docs/docs/stylesheets/search.css`, `docs/overrides/main.html`, `docs/overrides/home.html`, `docs/mkdocs.yml`, `docs/docs/javascripts/site.js` and `docs/docs/index.md`. The YAML above owns the extracted token values. `.impeccable/design.json` carries component specimens and schema extensions; its tonal ramps are preview metadata, not additional approved website colours.

## Colors

The website inherits Turva's purple and yellow, using their existing shades for contrast rather than inventing a separate marketing palette.

### Primary

- `purple` is the original mark colour and the scrollbar accent. It is not the default reading-text colour.
- `purple-deep` is the foundation text, heading, header/footer fill and primary-button fill.
- `link` distinguishes links on white and tinted reading surfaces; `link-hover` darkens them on interaction and fills ordinary hovered buttons.

### Secondary

- `yellow` carries the homepage hero, selection and highlighted search terms.
- `ink-on-yellow` is the text colour on yellow, including the hero heading and introduction. It also supplies the page focus outline.

### Neutral

- `surface` is the white reading background and reversed text on deep purple fills.
- `surface-tint` distinguishes code backgrounds, availability notes and the evidence section without a shadow.
- `line` separates navigation and narrow-screen comparison sections.

**The Yellow Takes Dark Ink Rule.** Text directly on yellow uses `ink-on-yellow`, never white or the original mark purple. A separately filled button retains its own contrast pair.

**The Foundation Text Rule.** Reading text, supporting notes and headings share `purple-deep` on white or tinted surfaces. Do not introduce a muted grey caption style. Reversed chrome, links and yellow regions retain their explicit semantic pairs.

## Typography

Display and wordmark use Finlandica; reading text, article headings, navigation and controls use Atkinson Hyperlegible Next. Code uses `ui-monospace, monospace`, at the same minimum size. Letter spacing remains normal, and headings use balanced wrapping.

The fonts are self-hosted WOFF2 files, copied unmodified from the application's existing Fontsource dependencies (version 5.3.0). Atkinson Hyperlegible Next includes normal and italic variable files (weights 200-800); Finlandica includes its normal variable file (weights 400-700). Each face uses `font-display: swap`. `docs/overrides/main.html` preloads the normal body font; `theme.font: false` disables Zensical's font service. Keep the OFL-1.1 licence files and `docs/docs/assets/fonts/provenance.txt` with the assets. Do not add a remote font dependency.

### Hierarchy

- `display` is the homepage purpose heading, limited to 20ch. Its fixed size steps to 48px at `max-width: 48em` and 42px at `max-width: 30em`.
- `wordmark` is the header's first title, separate from the ordinary page-title topic.
- `title`, `headline` and `subheading` are article h1, h2 and h3. Article h4-h6 remain bold at the body minimum.
- `home-headline` and `home-subheading` are the homepage's section headings. At `max-width: 48em` they step to 30px and 26px respectively.
- `introduction` is the hero's short explanatory paragraph, limited to 60ch. It steps to 21px at `max-width: 48em`.
- `body` describes article text. Paragraphs and list items normally stop at 72ch. The outer body line-height is 1.55; the article reading context is 1.6.
- `label` describes buttons and bold site links. Documentation navigation uses line-height 1.4. Search results, shortcut hints, tables, code, footer text and tooltips retain the body minimum.

**The 19px Minimum Rule.** No visible text becomes smaller than 19px at any viewport width. Resolve crowding by wrapping or changing layout, not by shrinking labels, search results or availability notes.

## Layout

The site extends Zensical's classic variant. The shared header retains the mark, wordmark, repository link and native search. A second, wrapping navigation row links to Self-hosting, Documentation and About. Reading pages retain Zensical's article navigation; the homepage alone hides the side navigation and table of contents through its frontmatter and uses `home.html` to wrap the content.

The root font-size is 125%, making a rem 20px at the browser's ordinary 16px default. The shared grid is capped at 70rem; header content has a minimum height of 3.4rem, and its mark is 2rem square. Preserve user zoom and increased browser font settings rather than assuming that conversion is universal.

Homepage sections use `section-block` vertically and `column-gap` horizontally. The self-hosting section uses a 1.5fr/1fr split, a 2rem gap and top/bottom rules; the hosting comparison and evidence region use two equal columns with a 2.5rem gap. These describe the built homepage, not a requirement to repeat its composition on every new page.

Responsive changes are taken from the actual CSS, not application breakpoints:

- At `max-width: 76.234375em`, the primary mobile-navigation title uses a deep purple background with white text and no shadow.
- At `max-width: 48em`, homepage columns become one column, section padding becomes 2rem 1.2rem, and the hero uses 2rem 1.2rem 1.5rem. Column gaps become 1.5rem, except the hosting comparison's 2rem gap. Its second option gains a top rule and 1.75rem top padding. The navigation gutter becomes 0.8rem.
- At `max-width: 30em`, homepage horizontal padding becomes 0.8rem, hero actions stack and stretch, and the header title drops its left margin.

The exact em queries are the contract; do not replace them with assumed phone/tablet/desktop widths. Long action labels wrap. Inline code may break anywhere; preformatted code retains its own line behaviour. The header offset for anchored content is 5rem.

## Elevation & Depth

Custom public sections are flat: white and tinted backgrounds, spacing and separator rules provide structure. The header and responsive primary-navigation title explicitly remove shadows. Zensical still owns its overlapping search and navigation layers; do not infer a site-wide ban on native overlay elevation. The only custom box-shadows are focus indicators, not decorative elevation.

Page keyboard focus uses a 3px dark-ink outline, 4px outline offset and a 4px yellow surround. Search uses its own 3px deep-purple outline, 2px offset and 3px yellow surround inside the shadow root. Keep these treatments visible rather than removing them to make a control look cleaner.

The custom stylesheet adds no motion vocabulary. Under `prefers-reduced-motion: reduce`, it makes scrolling automatic and transition/animation durations zero. Keep content visible without entrance animation; inherited Zensical behaviour remains the upstream component's responsibility.

## Shapes

Public content uses open rectangular sections and thin separator rules. Buttons have gently rounded corners using `rounded.button`; the site does not adopt the application's Mantine radius scale. The self-hosting comparison has stronger 2px deep-purple rules, while navigation and the narrow-screen option divider use 1px `line` rules. There is no custom chip, pill or floating-card primitive to inherit.

The seatbelt mark at `docs/docs/assets/turva-mark.svg` is copied unchanged from `frontend/public/favicon.svg`, attributed to Nadia Kuftinoff in the font/asset provenance record. Reuse it as the logo and favicon. Do not redraw it or invent raster substitutes, product screenshots or proof imagery.

## Components

### Buttons

Action links use Zensical's button component, bold body-size labels, wrapping text, centred alignment and the extracted padding/radius. The primary variant is deep purple with white text; the outlined variant uses deep purple text and border. Ordinary hover and keyboard focus use the darker link fill with white text. On the yellow hero, the outlined variant uses dark ink, and both variants change to a dark-ink fill with white text on hover/focus. The global keyboard focus surround remains visible. Preserve links as links when they navigate.

### Navigation

The header uses deep purple with white text and a Finlandica wordmark. The separate website-navigation row uses a white background, a bottom rule and bold underlined links. `aria-current` thickens the current link's underline to 3px. Article navigation retains Zensical nesting and mobile behaviour, with underlines on active, hovered or focused links. Keep descriptive accessible names and the native search keyboard behaviour.

### Containers and availability notes

Availability notes use a tinted rectangular background and body-size text with a bold textual availability statement. A colour alone never means available, planned or approved. The evidence section uses the same tint as a full section, not an elevated card. Hosting sections remain open comparisons, with actions aligned beneath their content; there is no custom card or tag API.

### Search

The closed desktop search trigger has a minimum width of 13rem and minimum height of 2.4rem. Its shortcut hint is generated by a pseudo-element, which explicitly uses the 19px body minimum and line-height 1.4. Styling only the trigger's text or the open dialog does not cover that hint; preserve the separate pseudo-element rule in the page stylesheet.

Search remains Zensical's query/results component. Its open shadow root prevents the page stylesheet from reaching the dialog's internals. `docs/mkdocs.yml` loads `javascripts/site.js`, whose URL resolves `stylesheets/search.css` from the same origin. The script appends that stylesheet once to each discovered open shadow root and observes later additions. Do not list `search.css` only in `extra_css` and assume the dialog is themed.

Inside the dialog, semantic element selectors establish the body font, minimum text size, full-opacity reading text, wrapping results, dark-ink/yellow highlights and keyboard focus. Avoid private generated search class names. The sidecar's search-field specimen demonstrates the extracted text and focus treatment only; it does not reimplement the engine, complete dialog layout or keyboard behaviour. Recheck open search whenever Zensical changes.

`docs/tests/typography.browser.mjs` checks the actual closed desktop trigger and its generated shortcut hint on the homepage, self-hosting and documentation pages, then checks open shadow-root search text at narrow and desktop widths. Keep both checks: they cover different styling boundaries.

## Do's and Don'ts

### Do:

- Do inherit the existing mark, palette and wordmark; keep application tokens owned by `frontend/src/theme.ts`.
- Do use dark ink on yellow and foundation text on white or tinted reading surfaces.
- Do keep every visible label, note, table cell and search result at least 19px.
- Do underline reading links and website-navigation links, and preserve visible keyboard focus.
- Do preserve semantic HTML, keyboard operation, responsive reflow and the WCAG 2.2 AA baseline.
- Do keep fonts self-hosted with their licence and provenance records.
- Do check the search shadow-root stylesheet as well as the page stylesheet when changing shared type or colours.
- Do state safety limits and planned availability in readable text beside the relevant action.

### Don't:

- Don't treat this website specification as a replacement for the application's theme or breakpoints.
- Don't put white or mark-purple text directly on yellow.
- Don't introduce tiny muted captions, clipped action labels or colour-only availability signals.
- Don't convert public reading sections into floating cards simply to add decoration.
- Don't invent a new logo, brand metaphor, customer endorsement or product screenshot.
- Don't turn hosting dates, a polished page or documentation into a claim of production readiness or clinical acceptance.

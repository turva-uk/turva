# Accessibility

Turva meets WCAG 2.2 level AA on every page and component. A few of its own rules go further:

- **No text is smaller than 19px**, the GOV.UK and NHS minimum. This includes labels, badges, captions and table cells.
- **Colour is never the only signal.** Every risk badge shows its level's number with its words beside it, and a screen reader hears both.
- **Text keeps to the page's own colour**, unless the colour carries a meaning, such as red for an error.
- **The text is set in Atkinson Hyperlegible Next**, a font from the Braille Institute made for readers with low vision. Letters that are easy to confuse have clearly different shapes: a capital I, a lower-case l and the number 1 all differ, and the zero has a slash, so "HAZ-009" cannot be misread. Headings use the same font.

Automated checks hold these in place. Every Storybook story is checked against WCAG 2.2 AA in light and dark mode, and `frontend/src/theme.test.tsx` checks the text sizes and colour contrast.

## Text and font

Turva sets its text in Atkinson Hyperlegible Next. The Braille Institute designed it so that characters which look alike in most fonts have clearly different shapes. That matters when somebody checks a hazard reference, such as HAZ-009, or a risk score. The Foundations/Typography stories in Storybook show it:

![The Atkinson Hyperlegible Next font in Turva's Storybook. A sample line reads "Il1O0 Qq9g rn m": the capital I, lower-case l and number 1 have different shapes, the zero has a slash, and "rn" does not run together into "m".](assets/accessibility/atkinson-hyperlegible-next.png)

The smallest text is 19px, which is 1.1875rem. The theme's three smallest sizes, xs, sm and md, are all 19px, so asking for a smaller size never makes text smaller. Only larger text, such as headings, goes above it:

![Turva's text sizes in Storybook, each showing the sentence "A hazard is a potential source of harm.": xs, sm and md are all 1.1875rem, which is 19px, then lg is 1.5rem and xl is 2rem.](assets/accessibility/text-sizes.png)

## Risk colours and colour blindness

Each risk level, from 1 to 5, has its own colour. Turva has two sets of these colours. By default it draws a set chosen to stay apart under colour blindness. A deployment can choose NHS Digital's published colours instead.

### Why the NHS colours are not the default

NHS Digital's example clinical risk matrix gives each level a colour. It is Table 9 in the DCB0129 and DCB0160 implementation guidance. Turva first drew those colours exactly. Under red-green colour blindness, though, two of them look almost the same.

**How far apart two colours look** can be measured as a CIELAB colour difference. Under about 20, two colours look the same. The Machado, Oliveira and Fernandes (2009) model then shows how a colour looks under each kind of colour blindness:

- **Deuteranopia**, the most common red-green colour blindness. Here the NHS levels 1 and 3 are only 13 apart.
- **Protanopia**, the other red-green colour blindness. The same two levels are 16 apart.
- **Tritanopia**, a rarer blue-yellow colour blindness. The NHS levels 3 and 4 are 14 apart.

### How the default colours were chosen

The default set runs like a traffic light: sage green, yellow, light orange, orange and red. It was found by a search. The search tried green-to-red sets and kept the one whose two closest levels stay furthest apart, for normal vision and under each kind of colour blindness. Each level's number also had to reach 4.5:1 against its fill, the WCAG AA ratio for text.

- **Red-green colour blindness tells the levels apart mainly by how dark they are.** So the green is a muted sage, and the colours grow darker from yellow to red.
- **Level 5's red was chosen by eye.** A darker red scored higher, but did not look red, and showed poorly on a dark page.

The two closest levels in the default set are 27 or more apart for every kind of vision. In the NHS set they are 13.

The picture shows both sets as most people see them, then as the model shows them under each kind of colour blindness. A red "Closest" line marks two levels that look the same.

![Two rows of five risk badges, one row for each set, shown four times: as most people see them, and under deuteranopia, protanopia and tritanopia. The default set stays apart in all four, with its closest pair 27 or more apart. In the NHS set, levels 1 and 3 look the same under deuteranopia and protanopia, and levels 3 and 4 under tritanopia.](assets/accessibility/risk-colours-colour-vision.png)

| Level | Words                                           | Default fill           | Default text | NHS fill              | NHS text     |
| ----- | ----------------------------------------------- | ---------------------- | ------------ | --------------------- | ------------ |
| 1     | Acceptable                                      | `#64966f` sage green   | dark, 5.1:1  | `#9efeb5` mint green  | dark, 14.3:1 |
| 2     | Acceptable if cost of reduction exceeds benefit | `#fefe08` yellow       | dark, 16.1:1 | `#ffff66` yellow      | dark, 16.4:1 |
| 3     | Undesirable                                     | `#febc7c` light orange | dark, 10.5:1 | `#fabf8f` peach       | dark, 10.7:1 |
| 4     | Mandatory elimination                           | `#fd700a` orange       | dark, 6.2:1  | `#d99594` dusky pink  | dark, 7.2:1  |
| 5     | Unacceptable                                    | `#bd0000` red          | white, 6.6:1 | `#e36c0a` dark orange | dark, 5.3:1  |

The dark text is `#1a1a1a`. Each set uses the same fills in light and dark mode.

### Choosing the set for a deployment

One setting, `RISK_COLOURS`, chooses the set for the whole deployment, so everyone looking at the same hazard sees the same colours:

- **`colour-blind`**, the default.
- **`nhs`**, the exact NHS colours.

Any other value stops Django starting, so a typo cannot quietly give a set nobody chose. The page reads the setting from the session, and draws the default set until it arrives.

### What keeps the colours apart

`frontend/src/theme.test.tsx` pins every hex value in both sets, so a later "tidy" to a nearby colour fails. It also checks:

- **every level's text** reaches 4.5:1 on its fill;
- **the default set's two closest levels** stay at least 25 apart for normal vision and under deuteranopia, protanopia and tritanopia;
- **no level draws a border** in either set.

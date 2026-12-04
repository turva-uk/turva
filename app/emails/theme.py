"""Turva's look for every email: its colours, fonts, logo and name.

There is one brand, so there is one theme, :data:`TURVA`. Every colour is
a shade from the React theme, ``frontend/src/theme.ts``, written out here
as hex because a mail client cannot read CSS variables.
``app/emails/tests/test_theme.py`` checks each one against that file, so
the two cannot drift apart, and checks that every pairing of text and
background meets WCAG 2.2 AA.

Storybook's Foundations/Emails story shows the email in this theme. Look
there before and after changing a value: a change here changes every
email.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class EmailFont:
    """A Google Fonts family and the styles to load.

    Attributes:
        family: The family's name, such as ``"Atkinson Hyperlegible Next"``.
        axes: The styles, in the Google Fonts form, such as
            ``"wght@400;700"``.
    """

    family: str
    axes: str


@dataclass(frozen=True)
class EmailImage:
    """An image at its display size. The file itself is larger, for sharp
    screens.

    Attributes:
        src: The path under the public site, such as ``"/email/turva-logo.png"``.
        width: The display width in pixels.
        height: The display height in pixels.
        alt: What a screen reader says. Empty where text beside it already
            says the same.
    """

    src: str
    width: int
    height: int
    alt: str


@dataclass(frozen=True)
class EmailDarkColours:
    """The colours a mail client that honours dark mode shows instead.

    Attributes:
        background: Round the card.
        card: The card itself.
        header: The header band.
        border: The card's edge.
        text: Every heading and paragraph.
        link: Links.
        footer: The footer band.
    """

    background: str
    card: str
    header: str
    border: str
    text: str
    link: str
    footer: str


@dataclass(frozen=True)
class EmailTheme:
    """One brand's look for every email.

    Attributes:
        sender_name: The name an inbox shows as the sender.
        fonts: The Google Fonts families to load, where a client allows.
        font_family: The CSS font stack for all text.
        wordmark_font_family: The CSS font stack for the name in the header,
            the wordmark.
        heading_weight: The weight of the headings.
        h1_size: The main heading's size on a wide screen.
        h2_size: A subheading's size on a wide screen.
        background: The page round the card.
        card: The card the email sits on.
        card_border: The card's edge.
        header: The header band behind the logo.
        header_text: The name beside the logo.
        header_rule: The line under the header band.
        header_rule_width: That line's thickness.
        header_logo: The logo in the header band.
        header_name: The name beside the logo.
        heading: Headings.
        text: Body text, and every note.
        link: Links.
        button_background: A button's fill.
        button_text: A button's label.
        button_radius: A button's corners.
        footer_background: The footer band.
        footer_rule: The line above the footer band.
        footer_text: The footer's text.
        dark: The colours for a mail client in dark mode.
    """

    sender_name: str
    fonts: tuple[EmailFont, ...]
    font_family: str
    wordmark_font_family: str
    heading_weight: int
    h1_size: str
    h2_size: str
    background: str
    card: str
    card_border: str
    header: str
    header_text: str
    header_rule: str
    header_rule_width: str
    header_logo: EmailImage
    header_name: str
    heading: str
    text: str
    link: str
    button_background: str
    button_text: str
    button_radius: str
    footer_background: str
    footer_rule: str
    footer_text: str
    dark: EmailDarkColours


#: Turva's email theme. Each colour notes the shade of the React theme it
#: is, as ``frontend/src/theme.ts`` names it.
TURVA = EmailTheme(
    sender_name="Turva",
    fonts=(
        EmailFont(family="Atkinson Hyperlegible Next", axes="wght@400;700"),
        EmailFont(family="Finlandica", axes="wght@700"),
    ),
    # The app's body font. Mail clients that drop the font link fall back
    # to Arial, which is close in width.
    font_family="'Atkinson Hyperlegible Next', Arial, sans-serif",
    # The app's wordmark typeface, as the ribbon and the PDF's cover use.
    wordmark_font_family="Finlandica, 'Atkinson Hyperlegible Next', Arial, sans-serif",
    heading_weight=700,
    # The app's h1, and its h3 for a subheading.
    h1_size="32px",
    h2_size="24px",
    # primaryScale[0], a pale purple wash round the white card.
    background="#f3f2ff",
    card="#ffffff",
    # Mantine's gray.3, the app's card border.
    card_border="#dee2e6",
    # primaryScale[8]. White on it is 7.9:1.
    header="#54507c",
    header_text="#ffffff",
    # secondaryScale[6], the logo's yellow ground.
    header_rule="#dec55e",
    header_rule_width="4px",
    # The logo's yellow tile already stands off the purple band. Its alt
    # text is empty: the name beside it says "Turva".
    header_logo=EmailImage(src="/email/turva-logo.png", width=48, height=48, alt=""),
    header_name="Turva",
    # primaryScale[9], the app's text colour: every text matches the title.
    heading="#474470",
    text="#474470",
    # primaryScale[7], the app's link colour in light mode.
    link="#5f5a8a",
    # primaryScale[6], the logo purple, as the app's filled buttons. White
    # on it is 4.8:1.
    button_background="#716c9e",
    button_text="#ffffff",
    # Mantine's md radius, which the app's buttons and cards share.
    button_radius="8px",
    # primaryScale[0], as the page round the card.
    footer_background="#f3f2ff",
    footer_rule="#dee2e6",
    footer_text="#474470",
    dark=EmailDarkColours(
        # The app's dark surfaces: DARK_SURFACES.body, .card and .input.
        background="#1e1b34",
        card="#2f2b4c",
        header="#1e1b34",
        border="#46416b",
        # Mantine's dark.0, the app's text in dark mode.
        text="#c9c9c9",
        # primaryScale[1], the app's link colour in dark mode.
        link="#e3e2f0",
        footer="#1e1b34",
    ),
)

"""Render a styled email from a template and its values.

Every email extends ``templates/base.html.j2``, the one layout they all
share, and fills its blocks. One function, :func:`render_email`, turns a
template name and its values into the subject, the inbox preheader, the
HTML and the plain text, with Turva's theme applied.

**The real sending does not use this yet.** See the package docstring.

**Autoescaping is on.** Every value put into a template is escaped unless
it is marked safe, so a name holding a bracket cannot become markup in
somebody's inbox.

**Undefined is an error.** A template naming a value the caller did not
pass fails at render (:class:`jinja2.StrictUndefined`) rather than giving
an email with a gap in it.
"""

import html
import re
from pathlib import Path
from typing import Any, TypedDict

from jinja2 import (
    BaseLoader,
    ChoiceLoader,
    Environment,
    FileSystemLoader,
    StrictUndefined,
    pass_context,
    select_autoescape,
)
from jinja2.runtime import Context

from app.emails.theme import TURVA, EmailTheme

#: Where the email templates are.
TEMPLATES_DIR: Path = Path(__file__).resolve().parent / "templates"


class RenderedEmail(TypedDict):
    """Everything needed to send one email.

    Attributes:
        subject: The subject line, as plain text.
        preheader: The line an inbox shows after the subject.
        html_body: The whole HTML document.
        text_body: The plain-text part, sent beside the HTML.
        from_name: The sender's display name.
    """

    subject: str
    preheader: str
    html_body: str
    text_body: str
    from_name: str


@pass_context
def asset(context: Context, path: str) -> str:
    """An image path as the URL an email client loads it from.

    Args:
        context: The render's context, holding ``asset_base_url``.
        path: The path under the public site, such as ``"/email/turva-logo.png"``.

    Returns:
        The render's asset base URL joined to *path*. With an empty base,
        the path itself, which the Storybook previews use.
    """
    base: str = context["asset_base_url"]

    if not base:
        return "/" + path.lstrip("/")

    return base.rstrip("/") + "/" + path.lstrip("/")


def make_environment(extra: BaseLoader | None = None) -> Environment:
    """The Jinja environment every email renders in.

    Args:
        extra: Further templates to look in first. Tests use this to
            render a template of their own against the real base layout.

    Returns:
        An environment with autoescaping and strict undefined values.
    """
    files = FileSystemLoader(TEMPLATES_DIR)
    loader: BaseLoader = files if extra is None else ChoiceLoader([extra, files])

    env = Environment(
        loader=loader,
        autoescape=select_autoescape(enabled_extensions=("j2",), default_for_string=True),
        undefined=StrictUndefined,
        trim_blocks=True,
        lstrip_blocks=True,
    )
    env.globals["asset"] = asset

    return env


_ENV: Environment = make_environment()


def font_link(theme: EmailTheme) -> str:
    """The Google Fonts stylesheet URL for a theme's fonts.

    Args:
        theme: The theme whose fonts to load.

    Returns:
        One stylesheet URL naming every family.
    """
    params = "&".join(f"family={font.family.replace(' ', '+')}:{font.axes}" for font in theme.fonts)

    return f"https://fonts.googleapis.com/css2?{params}&display=swap"


def _plain(rendered: str) -> str:
    """Undo HTML escaping and tidy blank lines, for a plain-text part.

    Autoescaping applies to every block, but the subject and the text part
    are not HTML: an ampersand in a name must reach the reader as ``&``,
    not ``&amp;``.
    """
    text = html.unescape(rendered)
    lines = [line.strip() for line in text.splitlines()]
    collapsed = re.sub(r"\n{3,}", "\n\n", "\n".join(lines))

    return collapsed.strip()


def render_email(
    template: str,
    context: dict[str, Any],
    *,
    asset_base_url: str,
    theme: EmailTheme = TURVA,
    env: Environment | None = None,
) -> RenderedEmail:
    """Render one email.

    Args:
        template: The template's file name under ``templates/``, such as
            ``"organisation_invitation.html.j2"``.
        context: The values the template names. Anything missing fails.
        asset_base_url: Where images load from: the site's own address for
            a sent email, so a mail client can fetch them, or ``""`` for
            paths from the site root, which Storybook serves.
        theme: The look to render in. Turva has one.
        env: Another environment, for tests; normally the module's own.

    Returns:
        The subject, preheader, HTML, plain text and sender name.

    Raises:
        jinja2.UndefinedError: If the template names a value the context
            does not hold.
        jinja2.TemplateNotFound: If there is no such template.
    """
    environment = env or _ENV
    values: dict[str, Any] = {
        **context,
        "t": theme,
        "font_link": font_link(theme),
        "asset_base_url": asset_base_url,
    }
    compiled = environment.get_template(template)
    page = compiled.new_context(values)

    subject = _plain("".join(compiled.blocks["subject"](page)))
    preheader = _plain("".join(compiled.blocks["preheader"](page)))
    text = _plain("".join(compiled.blocks["text"](page)))
    body = compiled.render(values)

    return RenderedEmail(
        subject=subject,
        preheader=preheader,
        html_body=body,
        text_body=text,
        from_name=theme.sender_name,
    )

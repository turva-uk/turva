"""Render every email with sample values, for Storybook to show.

Storybook's Foundations/Emails story, and step 1 of the journey's user
story 7, show what this renderer makes, not a copy of the design.
Storybook runs without Python, so it cannot render the templates itself:
the renders are committed in ``frontend/src/stories/emails/rendered/``,
and ``app/emails/tests/test_previews.py`` fails when a template changes
and they are not rendered again.

Run with ``just email-preview``, which writes one HTML file per preview
and an ``index.json`` holding the inbox line each preview shows above
its email. Image paths in a preview start at the site root, so Storybook
serves them from ``frontend/public/``.

Sent emails are rendered by the same templates, with real values. See
the package docstring for which emails go out styled.

Every name and address here is made up.
"""

import json
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from app.emails.render import RenderedEmail, render_email

#: Where the committed renders live. The repository root is two folders
#: above this package, on the host and in the container alike.
PREVIEWS_DIR: Path = (
    Path(__file__).resolve().parents[2] / "frontend" / "src" / "stories" / "emails" / "rendered"
)

#: The index the stories read the inbox lines from.
INDEX_NAME = "index.json"


@dataclass(frozen=True)
class Preview:
    """One email, with the sample values it is rendered with.

    Attributes:
        id: The file name stem and the story's key, such as
            ``"organisation-invitation"``.
        label: What the story's control shows.
        template: The template under ``app/emails/templates/``.
        context: Sample values for the template.
    """

    id: str
    label: str
    template: str
    context: dict[str, Any] = field(default_factory=dict)


def previews() -> list[Preview]:
    """Every email Storybook shows, in the order its control lists them.

    The invitation's values match the sample the journey's user story 7
    follows, in ``frontend/src/stories/user-stories/views/invitationSample.ts``.

    Returns:
        The previews.
    """
    return [
        Preview(
            id="organisation-invitation",
            label="Organisation invitation",
            template="organisation_invitation.html.j2",
            context={
                "inviter": "Dr Anita Patel",
                "organisation": "Riverbank Health Federation",
                "email": "r.adeyemi@riverbank.example.nhs.uk",
                "invitation_url": "https://turva.example/organisations/invitations/sample",
                "expires": "11 December 2026",
                "as_administrator": False,
            },
        ),
        Preview(
            id="administrator-invitation",
            label="Administrator invitation",
            template="organisation_invitation.html.j2",
            context={
                "inviter": "Olu Adeyemi",
                "organisation": "Meadow Lane Fictional Surgery",
                "email": "s.okafor@meadowlane.example.nhs.uk",
                "invitation_url": "https://turva.example/organisations/invitations/sample",
                "expires": "30 December 2026",
                "as_administrator": True,
            },
        ),
        Preview(
            id="email-confirmation",
            label="Email confirmation",
            template="verify.html.j2",
            context={
                "first_name": "Rotimi",
                "email": "r.adeyemi@riverbank.example.nhs.uk",
                "verification_url": "https://turva.example/accounts/verify/sample/sample-token/",
            },
        ),
        Preview(
            id="password-reset",
            label="Password reset",
            template="password_reset.html.j2",
            context={
                "first_name": "Rotimi",
                "email": "r.adeyemi@riverbank.example.nhs.uk",
                "reset_url": "https://turva.example/accounts/password-reset/sample/sample-token/",
            },
        ),
    ]


def render_preview(preview: Preview) -> RenderedEmail:
    """Render one preview as Storybook shows it.

    Args:
        preview: The email and its sample values.

    Returns:
        The render, with image paths from the site root.
    """
    return render_email(preview.template, preview.context, asset_base_url="")


def _tidy(text: str) -> str:
    """Trim trailing spaces and end with one newline.

    The repository's pre-commit hooks would otherwise rewrite the committed
    file, and it would then never match a fresh render.
    """
    lines = [line.rstrip() for line in text.splitlines()]

    return "\n".join(lines).strip("\n") + "\n"


def file_name(preview: Preview) -> str:
    """The committed file a preview renders to.

    Args:
        preview: The preview.

    Returns:
        Its file name, such as ``"organisation-invitation.html"``.
    """
    return f"{preview.id}.html"


def build() -> dict[str, str]:
    """Every preview file's contents, keyed by file name, with the index.

    Returns:
        ``{file name: contents}`` for each render and ``index.json``.
    """
    files: dict[str, str] = {}
    index: list[dict[str, str]] = []

    for preview in previews():
        rendered = render_preview(preview)
        name = file_name(preview)
        files[name] = _tidy(rendered["html_body"])
        index.append(
            {
                "id": preview.id,
                "label": preview.label,
                "file": name,
                "subject": rendered["subject"],
                "preheader": rendered["preheader"],
                "fromName": rendered["from_name"],
            }
        )

    files[INDEX_NAME] = json.dumps(index, indent=2, ensure_ascii=False) + "\n"

    return files


def write(directory: Path = PREVIEWS_DIR) -> list[Path]:
    """Write every preview to *directory*, removing any it no longer makes.

    Args:
        directory: Where to write, normally :data:`PREVIEWS_DIR`.

    Returns:
        The files written.
    """
    directory.mkdir(parents=True, exist_ok=True)
    files = build()

    for entry in directory.iterdir():
        if entry.is_file() and entry.name not in files:
            entry.unlink()

    written: list[Path] = []

    for name, contents in files.items():
        path = directory / name
        path.write_text(contents, encoding="utf-8")
        written.append(path)

    return written


def main(argv: list[str]) -> int:
    """Write the previews, to the folder named, or to :data:`PREVIEWS_DIR`.

    ``s/emails/render-previews`` names a folder: it runs this in the
    application container, where the frontend's own folder is read-only,
    and mounts the renders folder somewhere writable.

    Args:
        argv: The command-line arguments, less the program's name.

    Returns:
        0, once every preview is written.
    """
    directory = Path(argv[0]) if argv else PREVIEWS_DIR

    for path in write(directory):
        print(f"  Rendered {path.name}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

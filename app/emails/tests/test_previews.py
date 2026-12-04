"""The committed email previews match what the templates render now.

Storybook's Foundations/Emails story, and step 1 of the journey's user
story 7, show the committed renders in
``frontend/src/stories/emails/rendered/``. Storybook has no Python to
render them itself, so this test is what stops them quietly showing an old
design. Run ``just email-preview`` and commit the result when it fails.
"""

import json

import pytest

from app.emails.previews import INDEX_NAME, PREVIEWS_DIR, build, file_name, previews

_FIX = "Run `just email-preview` and commit the result."


def test_the_previews_folder_is_there() -> None:
    assert PREVIEWS_DIR.is_dir(), f"{PREVIEWS_DIR} is missing. {_FIX}"


@pytest.mark.parametrize("name", sorted(build()))
def test_committed_render_matches_a_fresh_one(name: str) -> None:
    path = PREVIEWS_DIR / name

    assert path.is_file(), f"{name} has not been rendered. {_FIX}"
    assert path.read_text(encoding="utf-8") == build()[name], f"{name} is out of date. {_FIX}"


def test_no_committed_render_is_left_over() -> None:
    expected = set(build())
    committed = {path.name for path in PREVIEWS_DIR.iterdir() if path.is_file()}

    assert committed <= expected, (
        f"Left over from a removed preview: {sorted(committed - expected)}. {_FIX}"
    )


def test_index_lists_every_preview() -> None:
    index = json.loads(build()[INDEX_NAME])

    assert [entry["id"] for entry in index] == [preview.id for preview in previews()]
    assert [entry["file"] for entry in index] == [file_name(preview) for preview in previews()]


def test_previews_use_paths_from_the_site_root() -> None:
    # Storybook serves the images from frontend/public/, not a live site.
    for name, contents in build().items():
        if name.endswith(".html"):
            assert 'src="https://' not in contents, name
            assert 'src="/email/' in contents, name

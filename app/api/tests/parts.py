"""The parts of a save, as the browser sends them, for tests of document and narrative saves.

Kept apart from the test modules so any of them can import these without
importing another test module, and its fixtures, with them.
"""

from __future__ import annotations

from app.safetyfiles.documents import structure_of
from app.safetyfiles.normal_form import normalised


def kept(block: dict) -> dict:
    """A part left alone, as the browser sends it."""
    entry = {"kept": block["id"], "hash": block["sha256"]}
    if block["editable"]:
        entry["structure"] = normalised(block["structure"])

    return entry


def written(text: str, shown: str | None = None, *, callouts: bool = True) -> dict:
    """A changed part, with what the editor showed: by default, the text's own reading.

    `callouts` reads `!!! note` as a callout, as a site that draws one does.
    """
    return {"text": text, "structure": normalised(structure_of(shown or text, callouts=callouts))}

"""Controlled text scope of the DCB0160 download, not repository navigation."""

from safety_file.errors import SafetyFileError

# Adding a page to mkdocs.yml must not silently alter a reviewed download.
# Individual hazard narratives, mitigation evidence and the recorded workshops,
# with their minutes, are explicit appendices; the generated log alone does not
# contain all of those fields.
PDF_PAGES = (
    ("index.md", "Overview"),
    ("clinical-risk-management-plan.md", "Clinical risk management plan"),
    ("hazards/index.md", "Hazard log"),
    ("clinical-safety-case-report.md", "Clinical safety case report"),
)

# The Markdown extensions the download is built with. A new safety file's own
# site names the same list in its `mkdocs.yml`, so the file, its site and its
# PDF read one way: nothing typed is turned into a symbol, a fraction, a link,
# maths or hidden styling. Zensical adds `toc` and `tables` to any list itself.
STRICT_EXTENSIONS = ("admonition", "pymdownx.details", "pymdownx.superfences", "tables")

# The two extensions that draw a callout, such as `!!! note`, as a box. A
# safety file made since 21 December 2026 names neither, so its site, Turva
# and its PDF all show `!!! note` as the words typed, which a person can
# edit. Turva draws only what a person can make in its editor.
CALLOUT_EXTENSIONS = ("admonition", "pymdownx.details")

# `STRICT_EXTENSIONS` without the callouts, as a safety file made since
# 21 December 2026 names them.
PLAIN_EXTENSIONS = tuple(name for name in STRICT_EXTENSIONS if name not in CALLOUT_EXTENSIONS)

# The two add-ons that read underline, `^^words^^`, and strikethrough,
# `~~words~~`, with the superscript and subscript each also reads switched
# off, so a single `^` or `~` still reads as itself. A safety file made since
# 18 December 2026 names both beside `STRICT_EXTENSIONS`, and its download is
# built with them. A file that names neither is built without them.
MARK_EXTENSION_CONFIGS = {
    "pymdownx.caret": {"superscript": False},
    "pymdownx.tilde": {"subscript": False},
}


class PDFExportError(SafetyFileError):
    """No complete, supported PDF could be produced. Never serve a partial one."""

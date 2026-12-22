"""Read-only viewing of the controlled safety documents (R10).

Only the four documents in the controlled PDF scope can be read, by a fixed
key, never by a caller-supplied path. Each is read from the committed Git object
at the snapshot's HEAD, so the view cites exactly the version it shows.

Markdown is converted to HTML here and then into an **allowlisted tree of
typed nodes**; the browser builds React elements from that tree and never
inserts source as HTML. Nothing in a document can execute, load a resource,
or style the page. Images, embedded or active HTML and unsupported link schemes
become visible placeholders rather than silently disappearing. If formatting
cannot be represented without changing meaning, the formatted view is refused
and the bounded committed source is returned for display as escaped text.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from posixpath import normpath
from urllib.parse import unquote, urlsplit

import markdown
import yaml
from bs4 import BeautifulSoup, Comment, NavigableString, Tag
from markdown.extensions import Extension
from markdown.treeprocessors import Treeprocessor

from app.safetyfiles.pdf_contract import (
    CALLOUT_EXTENSIONS,
    MARK_EXTENSION_CONFIGS,
    PDF_PAGES,
    PLAIN_EXTENSIONS,
    STRICT_EXTENSIONS,
)
from safety_file import SafetyFileRepository
from safety_file.errors import DocumentIntegrityError, UnreadableSourceError
from safety_file.render import draws_callouts, is_current_hazard_log

#: Committed sources above this size are refused whole, never truncated.
MAX_SOURCE_BYTES = 512 * 1024
#: Bounds on the response a single document can produce.
MAX_NODES = 20_000
MAX_DEPTH = 40
#: Limit reference expansion before HTML serialisation, not just after parsing.
MAX_RENDERED_CHARACTERS = 2 * 1024 * 1024


@dataclass(frozen=True)
class SafetyDocument:
    key: str
    title: str
    path: str  # relative to docs/


_KEYS = {
    "index.md": "overview",
    "clinical-risk-management-plan.md": "risk-management-plan",
    "hazards/index.md": "hazard-log",
    "clinical-safety-case-report.md": "safety-case-report",
}

#: The same controlled scope as the PDF download. Adding a page to a file's
#: mkdocs.yml does not make it readable here.
DOCUMENTS = tuple(SafetyDocument(_KEYS[path], title, path) for path, title in PDF_PAGES)
BY_KEY = {document.key: document for document in DOCUMENTS}
BY_PATH = {document.path: document for document in DOCUMENTS}

UNAVAILABLE_MESSAGES = {
    "missing": "This document is not present in the committed version of the safety file.",
    "not-a-file": "This document is committed as a link or other non-file entry, which Turva does not follow.",
    "too-large": "This document is larger than Turva will display. Nothing from it is shown.",
    "not-text": "This document is not readable UTF-8 text. Nothing from it is shown.",
    "too-complex": "This document is too large or deeply nested to display safely. Nothing from it is shown.",
    "unsupported-formatting": (
        "Turva cannot faithfully display this document's formatting. "
        "No formatted interpretation is shown. The committed Markdown source below is read-only text, "
        "not rendered HTML; review its markup before relying on the content."
    ),
    "hazard-log-out-of-date": (
        "The committed hazard log does not match the recorded hazard assessments, so it is not shown. "
        "The individual hazards are the authoritative record. Ask an administrator to inspect the repository."
    ),
    "hazard-log-field-unfaithful": (
        "The hazard log is not shown, because Turva cannot show {field} exactly as recorded. "
        "The individual hazards are the authoritative record. Change that field and save it, "
        "and the log is written again."
    ),
}

MARKDOWN_EXTENSIONS = [
    "admonition",
    "pymdownx.details",
    "pymdownx.superfences",
    "pymdownx.highlight",
    "tables",
    "toc",
]

#: Elements mapped to themselves (or a canonical equivalent) in the tree.
ELEMENTS = {
    **{f"h{level}": f"h{level}" for level in range(1, 7)},
    **{
        tag: tag
        for tag in (
            "p",
            "ul",
            "ol",
            "li",
            "blockquote",
            "pre",
            "code",
            "hr",
            "br",
            "strong",
            "em",
            "del",
            "ins",
            "sup",
            "sub",
            "dl",
            "dt",
            "dd",
            "table",
            "thead",
            "tbody",
            "tfoot",
            "tr",
            "th",
            "td",
            "caption",
        )
    },
    # A neutral block, so text from raw HTML keeps its own paragraph. No
    # attribute, class or style is carried across.
    "div": "div",
    "b": "strong",
    "i": "em",
    "s": "del",
    "strike": "del",
}

#: Embedded, active or interactive content. Shown as a placeholder, with its
#: contents dropped: none of it is text a reader could rely on as written.
UNSUPPORTED = {
    "img": "An image",
    "picture": "An image",
    "svg": "An embedded drawing",
    "math": "Embedded mathematics",
    "video": "A video",
    "audio": "An audio clip",
    "iframe": "An embedded page",
    "frame": "An embedded page",
    "frameset": "An embedded page",
    "object": "Embedded content",
    "embed": "Embedded content",
    "applet": "Embedded content",
    "canvas": "Embedded content",
    "script": "A script",
    "noscript": "Script fallback content",
    "template": "Template content",
    "style": "A stylesheet",
    "link": "A linked resource",
    "meta": "Page metadata",
    "base": "Page metadata",
    "form": "A form",
    "input": "A form control",
    "button": "A form control",
    "select": "A form control",
    "textarea": "A form control",
    "dialog": "Interactive content",
}

ADMONITION_KINDS = {
    "note",
    "abstract",
    "info",
    "tip",
    "success",
    "question",
    "warning",
    "failure",
    "danger",
    "bug",
    "example",
    "quote",
}


#: Containers whose whitespace-only text is layout, not content.
STRUCTURAL = {
    "[document]",
    "ul",
    "ol",
    "dl",
    "blockquote",
    "details",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
}


class _TooComplex(Exception):
    pass


class _UnrepresentedFormatting(Exception):
    """A formatted rendition would silently drop a potentially meaningful detail."""


class _BoundedTree(Treeprocessor):
    def run(self, root):
        # Markdown references can repeat a long address many times from a small
        # source. Count shared attribute strings before the serializer copies
        # them into one potentially enormous HTML string.
        characters = 0
        for element in root.iter():
            characters += len(element.text or "") + len(element.tail or "")
            characters += sum(len(value) for value in element.attrib.values())
            if characters > MAX_RENDERED_CHARACTERS:
                raise _TooComplex


class _BoundedMarkdown(Extension):
    def extendMarkdown(self, md):
        md.treeprocessors.register(_BoundedTree(md), "turva-output-bound", -100)


def _only_attributes(tag: Tag, allowed: set[str]) -> None:
    if set(tag.attrs) - allowed:
        raise _UnrepresentedFormatting


def _bounded_integer(value, maximum: int) -> int | None:
    """Only short ASCII decimal attributes, before attempting integer conversion."""
    if (
        not isinstance(value, str)
        or not value.isascii()
        or not value.isdecimal()
        or len(value) > len(str(maximum))
    ):
        return None
    number = int(value)
    return number if 0 < number <= maximum else None


class _Converter:
    def __init__(self, source_path: str) -> None:
        self.source_path = source_path
        self.nodes = 0
        self.unsupported = 0
        self.anchors: set[str] = set()

    def count(self, depth: int) -> None:
        self.nodes += 1
        if self.nodes > MAX_NODES or depth > MAX_DEPTH:
            raise _TooComplex

    def children(self, tag: Tag, depth: int) -> list[dict]:
        # Layout whitespace between blocks and table rows is not content.
        structural = tag.name in STRUCTURAL or (
            tag.name == "div" and "admonition" in (tag.get("class") or [])
        )
        nodes: list[dict] = []
        for child in tag.children:
            if structural and type(child) is NavigableString and not child.strip():
                continue
            nodes.extend(self.node(child, depth + 1))
        return nodes

    def placeholder(self, description: str, depth: int) -> list[dict]:
        self.count(depth)
        self.unsupported += 1
        return [{"type": "unsupported", "description": description}]

    def node(self, child, depth: int) -> list[dict]:
        if isinstance(child, Comment):
            # Comments are not displayed by the documentation site either; the
            # generated hazard log's banner is one.
            return []
        if isinstance(child, NavigableString):
            # CDATA, declarations and processing instructions are not ordinary
            # displayed prose. BeautifulSoup stringifies them as if they were.
            if type(child) is not NavigableString:
                raise _UnrepresentedFormatting
            text = str(child)
            if not text:
                return []
            self.count(depth)
            return [{"type": "text", "text": text}]
        if not isinstance(child, Tag):
            raise _UnrepresentedFormatting

        name = child.name.lower()
        if name in UNSUPPORTED:
            description = UNSUPPORTED[name]
            alt = child.get("alt") if name == "img" else None
            if isinstance(alt, str) and alt.strip():
                description = f"{description} ({alt.strip()})"
            return self.placeholder(f"{description} is not displayed in Turva.", depth)

        self.count(depth)
        classes = child.get("class") or []

        if name == "div" and "admonition" in classes:
            return [self.admonition(child, classes, depth, collapsible=False)]
        if name == "details":
            return [self.admonition(child, classes, depth, collapsible=True)]
        if name == "a":
            _only_attributes(child, {"href"})
            return self.link(child, depth)
        if name in ELEMENTS:
            node: dict = {"type": "element", "tag": ELEMENTS[name]}
            attrs = self.attributes(name, child)
            if attrs:
                node["attrs"] = attrs
            if name not in {"hr", "br"}:
                node["children"] = self.children(child, depth)
            return [node]
        if name == "span":
            _only_attributes(child, set())
            return self.children(child, depth)
        # Flattening an unknown tag or dropping CSS can turn a deleted approval
        # into ordinary approval text. Preserve the whole source instead (TH-001).
        raise _UnrepresentedFormatting

    def attributes(self, name: str, tag: Tag) -> dict:
        attrs: dict = {}
        allowed: set[str] = set()
        if name in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            allowed.add("id")
            if "id" in tag.attrs:
                identifier = tag.get("id")
                if not isinstance(identifier, str) or identifier in self.anchors:
                    raise _UnrepresentedFormatting
                self.anchors.add(identifier)
                attrs["id"] = identifier
        if name == "ol":
            allowed.add("start")
            if "start" in tag.attrs:
                start = _bounded_integer(tag.get("start"), 99_999)
                if start is None:
                    raise _UnrepresentedFormatting
                attrs["start"] = start
        if name in {"th", "td"}:
            allowed.update({"colspan", "rowspan", "align", "style"})
            for span in ("colspan", "rowspan"):
                if span in tag.attrs:
                    value = _bounded_integer(tag.get(span), 100)
                    if value is None:
                        raise _UnrepresentedFormatting
                    attrs[span] = value
            if "align" in tag.attrs:
                align = tag.get("align")
                if align not in {"left", "center", "right"}:
                    raise _UnrepresentedFormatting
                attrs["align"] = align
            if "style" in tag.attrs:
                # Accept a complete alignment declaration, never a substring
                # beside hiding, deletion or other unrepresented CSS.
                alignment = re.fullmatch(
                    r"\s*text-align\s*:\s*(left|center|right)\s*;?\s*",
                    str(tag["style"]),
                    re.IGNORECASE,
                )
                if alignment is None:
                    raise _UnrepresentedFormatting
                attrs["align"] = alignment[1].lower()
        classes = tag.get("class") or []
        if (name == "pre" and classes == ["highlight"]) or (
            name == "code" and len(classes) == 1 and re.fullmatch(r"language-[\w.+-]+", classes[0])
        ):
            # Known Markdown code wrappers: no source CSS is imported. Syntax
            # highlighting is disabled so arbitrary Pygments spans are absent.
            allowed.add("class")
        _only_attributes(tag, allowed)
        return attrs

    def admonition(self, tag: Tag, classes, depth: int, *, collapsible: bool) -> dict:
        allowed_classes = ADMONITION_KINDS | ({"admonition"} if not collapsible else set())
        if set(classes) - allowed_classes or len(set(classes) & ADMONITION_KINDS) > 1:
            raise _UnrepresentedFormatting
        _only_attributes(tag, {"class", "open"} if collapsible else {"class"})
        kind = next((item for item in classes if item in ADMONITION_KINDS), "note")
        title_tag = (
            tag.find("summary", recursive=False)
            if collapsible
            else tag.find("p", class_="admonition-title", recursive=False)
        )
        title = title_tag.get_text(" ", strip=True) if title_tag else ""
        title = title or kind.capitalize()
        # Titles are evidence too. Do not flatten them before checking for
        # unsupported images, active content and links through the same boundary.
        title_nodes = self.children(title_tag, depth) if title_tag is not None else []
        if title_tag is not None:
            _only_attributes(title_tag, set() if collapsible else {"class"})
            if not collapsible and title_tag.get("class") != ["admonition-title"]:
                raise _UnrepresentedFormatting
            title_tag.extract()
        return {
            "type": "admonition",
            "kind": kind,
            "title": title,
            "title_nodes": title_nodes,
            "collapsible": collapsible,
            "open": collapsible and "open" in tag.attrs,
            "children": self.children(tag, depth),
        }

    def link(self, tag: Tag, depth: int) -> list[dict]:
        children = self.children(tag, depth)
        href = tag.get("href")
        if not isinstance(href, str) or not href.strip():
            return children
        href = href.strip()
        try:
            parsed = urlsplit(href)
        except ValueError:
            # Invalid bracketed hosts and Unicode authority characters are
            # untrusted addresses, not reasons to fail the entire evidence read.
            return self.unsupported_link(children)
        if href.startswith("#"):
            return [{"type": "anchor", "fragment": unquote(href[1:]), "children": children}]
        if parsed.scheme in {"http", "https"} and parsed.netloc:
            return [{"type": "external", "href": href, "children": children}]
        if parsed.scheme == "mailto":
            return [{"type": "external", "href": href, "children": children}]
        if parsed.scheme or parsed.netloc:
            return self.unsupported_link(children)
        if parsed.query:
            # A query can identify a different evidence version. Do not turn
            # that address into an unqualified link to the current document.
            self.unsupported += 1
            return [
                *children,
                {"type": "reference", "text": f"source reference: {href}; not followed"},
            ]
        target = self.resolve(unquote(parsed.path))
        if target is not None:
            node = {"type": "document", "document": target.key, "children": children}
            if parsed.fragment:
                node["fragment"] = unquote(parsed.fragment)
            return [node]
        # A page or attachment outside the controlled scope: a reference to
        # the source, not a link into the repository or a build directory.
        return [*children, {"type": "reference", "text": f"source reference: {href}"}]

    def unsupported_link(self, children: list[dict]) -> list[dict]:
        self.unsupported += 1
        return [
            *children,
            {"type": "reference", "text": "link with an unsupported address, not followed"},
        ]

    def resolve(self, path: str) -> SafetyDocument | None:
        if not path:
            return BY_PATH.get(self.source_path)
        base = self.source_path.rpartition("/")[0]
        joined = normpath(f"{base}/{path}" if base else path)
        if joined.startswith("../") or joined == "..":
            return None
        if joined.endswith("/"):
            joined = f"{joined}index.md"
        return BY_PATH.get(joined) or BY_PATH.get(f"{joined}/index.md")


#: The extensions the safety file's own site is built with when its
#: `mkdocs.yml` names none, which is how a new safety file is scaffolded:
#: Zensical's defaults, and the two it always adds. They read more syntax
#: than `MARKDOWN_EXTENSIONS`, which Turva's reader and the PDF download use.
#: `test_editor_corpus.py` fails when this list and Zensical's drift apart.
SITE_EXTENSIONS = [
    "toc",
    "tables",
    "abbr",
    "admonition",
    "attr_list",
    "def_list",
    "footnotes",
    "md_in_html",
    "pymdownx.arithmatex",
    "pymdownx.betterem",
    "pymdownx.caret",
    "pymdownx.details",
    "pymdownx.emoji",
    "pymdownx.highlight",
    "pymdownx.inlinehilite",
    "pymdownx.keys",
    "pymdownx.magiclink",
    "pymdownx.mark",
    "pymdownx.smartsymbols",
    "pymdownx.superfences",
    "pymdownx.tabbed",
    "pymdownx.tasklist",
    "pymdownx.tilde",
]

#: Settings that change what is read, as Zensical sets them. Left out on
#: purpose: heading permalinks and syntax colouring, which decorate a page
#: without changing what it says, and the site's own emoji pictures.
SITE_EXTENSION_CONFIGS = {
    "pymdownx.arithmatex": {"generic": True},
    "pymdownx.highlight": {"use_pygments": False},
    "pymdownx.tabbed": {"alternate_style": True, "combine_header_slug": True},
    "pymdownx.tasklist": {"custom_checkbox": True},
}

READER_EXTENSION_CONFIGS = {"pymdownx.highlight": {"use_pygments": False}}

#: Turva's reader for a safety file whose site shows underline and
#: strikethrough: `MARKDOWN_EXTENSIONS` and the two add-ons that read them.
MARKED_READER_EXTENSIONS = [*MARKDOWN_EXTENSIONS, *MARK_EXTENSION_CONFIGS]
MARKED_READER_EXTENSION_CONFIGS = {**READER_EXTENSION_CONFIGS, **MARK_EXTENSION_CONFIGS}

#: The most of a safety file's `mkdocs.yml` that is read, for its extensions.
MAX_SETTINGS_BYTES = 64 * 1024

#: The two extensions Zensical adds to any list a site's settings name.
ALWAYS_ADDED = ("toc", "tables")


@dataclass(frozen=True, eq=True)
class SiteReading:
    """How a safety file's own site reads Markdown, from its `mkdocs.yml`.

    Attributes:
        extensions: The Python-Markdown extensions the site is built with.
        configs: Their settings, as Zensical gives them.
        marks: Whether the site shows underline, `^^words^^`, and
            strikethrough, `~~words~~`. Turva's reader, the page and the
            PDF read both only where it does.
        callouts: Whether the site draws a callout, such as `!!! note`, as
            a box. Where it does not, Turva's reader, the page and the PDF
            read one as the words typed, which a person can edit.
    """

    extensions: tuple[str, ...]
    configs: dict[str, dict]
    marks: bool = False
    callouts: bool = True

    __hash__ = None  # type: ignore[assignment] - holds a dict


#: A site whose settings name no extensions: Zensical's defaults. Older
#: safety files are built this way.
DEFAULT_SITE = SiteReading(tuple(SITE_EXTENSIONS), SITE_EXTENSION_CONFIGS)

#: A site whose settings name `STRICT_EXTENSIONS`, as some safety files
#: made before 18 December 2026 do. It reads as the PDF download does. Syntax colouring is left out, as
#: in `SITE_EXTENSION_CONFIGS`: it decorates a code sample without changing
#: what it says.
STRICT_SITE = SiteReading(
    (
        *ALWAYS_ADDED,
        *(name for name in STRICT_EXTENSIONS if name not in ALWAYS_ADDED),
        "pymdownx.highlight",
    ),
    {"pymdownx.highlight": {"use_pygments": False}},
)


#: A site whose settings name `STRICT_EXTENSIONS` and the two add-ons that
#: read underline and strikethrough, with exactly `MARK_EXTENSION_CONFIGS`,
#: as a safety file made from 18 to 21 December 2026 does. Turva reads it with
#: the same two add-ons, so it too reads as the PDF download does.
MARKED_SITE = SiteReading(
    (*STRICT_SITE.extensions, *MARK_EXTENSION_CONFIGS),
    {**STRICT_SITE.configs, **MARK_EXTENSION_CONFIGS},
    marks=True,
)

#: A site whose settings name `PLAIN_EXTENSIONS` and the two add-ons that
#: read underline and strikethrough, as a safety file made since 21 December
#: 2026 does. It draws no callout, so `!!! note` is the words typed, in
#: Turva, its PDF and on the site.
PLAIN_MARKED_SITE = SiteReading(
    tuple(name for name in MARKED_SITE.extensions if name not in CALLOUT_EXTENSIONS),
    MARKED_SITE.configs,
    marks=True,
    callouts=False,
)

#: A site whose settings name `PLAIN_EXTENSIONS` alone: no callouts, and
#: no underline or strikethrough.
PLAIN_SITE = SiteReading(
    tuple(name for name in STRICT_SITE.extensions if name not in CALLOUT_EXTENSIONS),
    STRICT_SITE.configs,
    callouts=False,
)


class _SettingsLoader(yaml.SafeLoader):
    """Reads `mkdocs.yml`, building nothing a tag in it names.

    A site's settings may hold tags such as `!!python/name:` and `!ENV`.
    Each is read as nothing: Turva only wants the list of extensions, and
    never runs a repository's configuration.
    """


def _ignore_tag(loader: yaml.SafeLoader, suffix: str, node: yaml.Node) -> None:
    return None


_SettingsLoader.add_multi_constructor("!", _ignore_tag)
_SettingsLoader.add_multi_constructor("tag:yaml.org,2002:python/", _ignore_tag)


def site_reading_of(settings: str | None) -> SiteReading | None:
    """How a site with these `mkdocs.yml` settings reads Markdown.

    Settings that name no extensions are read with Zensical's defaults.
    Otherwise the settings must name exactly `STRICT_EXTENSIONS`, or
    exactly `PLAIN_EXTENSIONS`, which draws no callout, in any order, with
    or without the two add-ons for underline and strikethrough, each with
    exactly its setting in `MARK_EXTENSION_CONFIGS`. Anything else, such as
    one more extension or another option, is a reading Turva cannot check,
    and no extension it names is ever loaded.

    Args:
        settings: The text of `mkdocs.yml`, or None when the file has none.

    Returns:
        The site's reading, or None when Turva cannot tell what it is.
    """
    if settings is None:
        return DEFAULT_SITE

    try:
        data = yaml.load(settings, Loader=_SettingsLoader)  # noqa: S506  # nosec B506 - a safe loader that builds nothing from tags
    except yaml.YAMLError:
        return None

    if not isinstance(data, dict):
        return None
    if "markdown_extensions" not in data:
        return DEFAULT_SITE

    named = _named_extensions(data["markdown_extensions"])
    if named is None:
        return None

    plain = {name for name, setting in named.items() if setting is None} | set(ALWAYS_ADDED)
    if plain == set(STRICT_EXTENSIONS) | set(ALWAYS_ADDED):
        unmarked, marked = STRICT_SITE, MARKED_SITE
    elif plain == set(PLAIN_EXTENSIONS) | set(ALWAYS_ADDED):
        unmarked, marked = PLAIN_SITE, PLAIN_MARKED_SITE
    else:
        return None

    marks = {name: setting for name, setting in named.items() if setting is not None}
    if not marks:
        return unmarked
    if marks == MARK_EXTENSION_CONFIGS:
        return marked

    return None


def _named_extensions(named: object) -> dict[str, dict | None] | None:
    """Each extension a site's settings name, with its setting where it has one.

    A name stands alone, or is the one key of a mapping holding its setting.
    None when the list is not one of those, or names an extension twice.
    """
    if not isinstance(named, list):
        return None

    found: dict[str, dict | None] = {}

    for entry in named:
        if isinstance(entry, str):
            name, setting = entry, None
        elif isinstance(entry, dict) and len(entry) == 1:
            ((name, setting),) = entry.items()
            if not isinstance(name, str) or not isinstance(setting, dict):
                return None
        else:
            return None
        if name in found:
            return None
        found[name] = setting

    return found


def site_reading_at(repository: SafetyFileRepository, commit: str) -> SiteReading | None:
    """How the safety file's own site read Markdown at *commit*.

    Args:
        repository: The safety file's repository.
        commit: The version whose settings count, the one the person opened.

    Returns:
        The site's reading, or None when its settings cannot be read or
        name a reading Turva cannot check.
    """
    try:
        settings = repository.committed_text(commit, "mkdocs.yml", max_bytes=MAX_SETTINGS_BYTES)
    except UnreadableSourceError as error:
        return DEFAULT_SITE if error.reason == "missing" else None

    return site_reading_of(settings)


def _parsed(
    source: str,
    extensions: list[str] = MARKDOWN_EXTENSIONS,
    configs: dict[str, dict] = READER_EXTENSION_CONFIGS,
) -> BeautifulSoup:
    """Markdown read by Python-Markdown with these extensions, as parsed HTML."""
    html = markdown.markdown(
        source,
        extensions=[*extensions, _BoundedMarkdown()],
        extension_configs=configs,
        output_format="html",
    )
    if len(html) > MAX_RENDERED_CHARACTERS:
        raise _TooComplex

    return BeautifulSoup(html, "html.parser")


def render_document(
    source: str, source_path: str, *, marks: bool = False, callouts: bool = True
) -> dict:
    """Markdown to an allowlisted node tree, with a count of what is not shown.

    `marks` reads underline and strikethrough, for a safety file whose own
    site shows them. `callouts` reads `!!! note` as a callout, for a safety
    file whose own site draws one; elsewhere it is the words typed.
    """
    converter = _Converter(source_path)
    soup = _parsed(source, *_reader(marks, callouts))
    return {"blocks": converter.children(soup, -1), "unsupported": converter.unsupported}


#: Node types that sit inside a line of text. Every other type is a block.
INLINE_TYPES = frozenset(
    {"text", "emphasis", "strong", "link", "inline_code", "break", "image", "comment"}
)

#: HTML elements a browser draws as blocks. Any other element with no plain
#: form of its own sits inside a line of text, so the spaces round it show.
_BLOCK_TAGS = frozenset(
    {
        "address", "article", "aside", "blockquote", "body", "caption", "dd", "details",
        "dialog", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form",
        "h1", "h2", "h3", "h4", "h5", "h6", "head", "header", "hgroup", "hr", "html", "li",
        "main", "menu", "nav", "ol", "p", "pre", "search", "section", "summary", "table",
        "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
    }
)  # fmt: skip

_HEADINGS = {f"h{level}": level for level in range(1, 7)}
#: The white space a browser folds: a space, tab, line feed, form feed and
#: carriage return. A non-breaking space, or any other Unicode space, is a
#: character in its own right and is never folded.
_WHITE_SPACE = re.compile(r"[ \t\n\f\r]+")

#: Elements whose text a browser shows exactly as written.
_EXACT_TAGS = frozenset({"pre", "textarea", "script", "style", "listing", "plaintext", "xmp"})
_ALIGNMENT = re.compile(r"\s*text-align\s*:\s*(left|center|right)\s*;?\s*", re.IGNORECASE)
_LANGUAGE = re.compile(r"language-([\w.+-]+)")


class _Structure:
    """Reduces parsed HTML to the plain tree `structure_of()` returns.

    Unlike `_Converter`, this is a comparison, not a display: it keeps
    comments, never refuses formatting it does not know, and drops nothing.
    Whatever has no plain form of its own becomes an `element` node holding
    its tag, every attribute and its children, so two readings differ
    whenever the HTML does.
    """

    def __init__(self) -> None:
        self.nodes = 0

    def content(self, tag: Tag, depth: int) -> list[dict]:
        """A tag's children, with white space between and around them tidied."""
        nodes: list[dict] = []

        for child in tag.children:
            node = self.node(child, depth + 1)
            if node["type"] == "text" and nodes and nodes[-1]["type"] == "text":
                nodes[-1]["text"] += node["text"]
            else:
                nodes.append(node)

        if any(parent.name in _EXACT_TAGS for parent in (tag, *tag.parents)):
            return nodes

        # Only a block has edges where a space is not drawn. Inside a link,
        # or any other element that sits in a line of text, a space at the
        # start or end is drawn like any other.
        is_block = tag.parent is None or tag.name.lower() in _BLOCK_TAGS

        return _tidied(nodes, edges_show=not is_block)

    def node(self, child, depth: int) -> dict:
        self.nodes += 1
        if self.nodes > MAX_NODES or depth > MAX_DEPTH:
            raise _TooComplex

        if isinstance(child, Comment):
            return {"type": "comment", "text": str(child)}
        if type(child) is NavigableString:
            return {"type": "text", "text": str(child)}
        if not isinstance(child, Tag):
            # A doctype, CDATA section, declaration or processing instruction.
            return {"type": "raw", "kind": type(child).__name__.lower(), "text": str(child)}

        return self.plain(child, depth) or self.element(child, depth)

    def element(self, tag: Tag, depth: int) -> dict:
        """The fallback, which keeps everything: tag, attributes and children."""
        attrs = {name: tag.attrs[name] for name in sorted(tag.attrs)}

        return {
            "type": "element",
            "tag": tag.name.lower(),
            "attrs": attrs,
            "children": self.content(tag, depth),
        }

    def plain(self, tag: Tag, depth: int) -> dict | None:
        """The plain form of what Markdown itself writes, or None for the fallback."""
        name = tag.name.lower()
        attrs = set(tag.attrs)

        if name == "p" and not attrs:
            return {"type": "paragraph", "children": self.content(tag, depth)}
        if name in _HEADINGS and attrs <= {"id"}:
            return {
                "type": "heading",
                "level": _HEADINGS[name],
                "id": tag.get("id"),
                "children": self.content(tag, depth),
            }
        if name in {"ul", "ol"}:
            return self.list_node(tag, depth)
        if name == "blockquote" and not attrs:
            return {"type": "quote", "children": self.content(tag, depth)}
        if name == "pre":
            return self.code_node(tag)
        if name == "hr" and not attrs:
            return {"type": "rule"}
        if name == "br" and not attrs:
            return {"type": "break"}
        if name in {"em", "strong"} and not attrs:
            kind = "emphasis" if name == "em" else "strong"
            return {"type": kind, "children": self.content(tag, depth)}
        if name == "a" and "href" in attrs and attrs <= {"href", "title"}:
            node = {"type": "link", "href": tag["href"], "children": self.content(tag, depth)}
            if "title" in attrs:
                node["title"] = tag["title"]
            return node
        if name == "code" and not attrs:
            return {"type": "inline_code", "text": tag.get_text()}
        if name == "img" and {"src"} <= attrs <= {"src", "alt", "title"}:
            return {"type": "image", **{key: tag[key] for key in sorted(attrs)}}
        if name == "table" and not attrs:
            return self.table_node(tag, depth)
        if name == "div" and attrs == {"class"} and "admonition" in tag["class"]:
            return self.admonition(tag, depth, collapsible=False)
        if name == "details" and attrs <= {"class", "open"}:
            return self.admonition(tag, depth, collapsible=True)

        return None

    def list_node(self, tag: Tag, depth: int) -> dict | None:
        ordered = tag.name.lower() == "ol"
        items = _only_tags(tag, {"li"})
        if items is None or set(tag.attrs) - ({"start"} if ordered else set()):
            return None
        if any(item.attrs for item in items):
            return None

        node: dict = {"type": "list", "ordered": ordered}
        if ordered:
            start = str(tag.get("start", "1"))
            if not (start.isascii() and start.isdecimal()):
                return None
            node["start"] = int(start)
        node["items"] = [{"children": self.content(item, depth + 1)} for item in items]

        return node

    def code_node(self, tag: Tag) -> dict | None:
        """A code block. Its text is kept exactly, white space and all."""
        children = [child for child in tag.children if isinstance(child, Tag) or str(child)]
        if len(children) != 1 or not isinstance(children[0], Tag) or children[0].name != "code":
            return None
        if tag.attrs not in ({}, {"class": ["highlight"]}):
            return None

        code = children[0]
        classes = code.get("class") or []
        language = _LANGUAGE.fullmatch(classes[0]) if len(classes) == 1 else None
        if set(code.attrs) - {"class"} or (classes and language is None):
            return None

        return {
            "type": "code",
            "language": language[1] if language else None,
            "text": code.get_text(),
        }

    def table_node(self, tag: Tag, depth: int) -> dict | None:
        sections = _only_tags(tag, {"thead", "tbody"})
        if sections is None or [section.name for section in sections] != ["thead", "tbody"]:
            return None
        if any(section.attrs for section in sections):
            return None

        head_rows = _only_tags(sections[0], {"tr"})
        body_rows = _only_tags(sections[1], {"tr"})
        if head_rows is None or body_rows is None or len(head_rows) != 1:
            return None

        header = self.row(head_rows[0], "th", depth)
        rows = [self.row(row, "td", depth) for row in body_rows]
        if header is None or any(row is None for row in rows):
            return None

        align = header[0]
        if any(row[0] != align for row in rows if row is not None):
            return None

        return {
            "type": "table",
            "align": align,
            "header": header[1],
            "rows": [row[1] for row in rows if row is not None],
        }

    def row(self, tag: Tag, cell_name: str, depth: int) -> tuple[list, list] | None:
        """One table row: the alignment of each cell, and the content of each."""
        cells = _only_tags(tag, {cell_name})
        if cells is None or tag.attrs:
            return None

        align: list[str | None] = []

        for cell in cells:
            if set(cell.attrs) - {"style"}:
                return None
            style = _ALIGNMENT.fullmatch(str(cell["style"])) if "style" in cell.attrs else None
            if "style" in cell.attrs and style is None:
                return None
            align.append(style[1].lower() if style else None)

        return align, [self.content(cell, depth + 2) for cell in cells]

    def admonition(self, tag: Tag, depth: int, *, collapsible: bool) -> dict | None:
        classes = [name for name in tag.get("class") or [] if name != "admonition"]
        title = tag.find(True)
        if len(classes) > 1 or not isinstance(title, Tag) or title.parent is not tag:
            return None
        if title.name != ("summary" if collapsible else "p"):
            return None
        if title.attrs != ({} if collapsible else {"class": ["admonition-title"]}):
            return None

        # The title is read on its own, then taken out so it is not also
        # read as the first paragraph of the body.
        title_nodes = self.content(title, depth + 1)
        title.extract()

        return {
            "type": "admonition",
            "kind": classes[0] if classes else None,
            "collapsible": collapsible,
            "open": collapsible and "open" in tag.attrs,
            "title": title_nodes,
            "children": self.content(tag, depth),
        }


def _only_tags(tag: Tag, names: set[str]) -> list[Tag] | None:
    """A tag's children when all are tags with these names, bar white space."""
    found: list[Tag] = []

    for child in tag.children:
        if isinstance(child, Tag) and child.name.lower() in names:
            found.append(child)
        elif type(child) is NavigableString and not child.strip():
            continue
        else:
            return None

    return found


def _tidied(nodes: list[dict], *, edges_show: bool = False) -> list[dict]:
    """Fold white space in text as a browser does, and drop what it would not show.

    A run of white space counts as one space. It counts as nothing beside a
    line break and beside another block, since neither is drawn. It counts
    as nothing at the start or end of a block too, but `edges_show` is true
    for the content of an element inside a line of text, where a space at
    either end is drawn. Text inside code is never passed here.
    """
    tidied: list[dict] = []

    for position, node in enumerate(nodes):
        if node["type"] != "text":
            tidied.append(node)
            continue

        text = _WHITE_SPACE.sub(" ", node["text"])
        before = nodes[position - 1] if position else None
        after = nodes[position + 1] if position + 1 < len(nodes) else None
        if not (_shows_a_space_beside(before) if before else edges_show):
            text = text.lstrip(" ")
        if not (_shows_a_space_beside(after) if after else edges_show):
            text = text.rstrip(" ")
        if text:
            tidied.append({"type": "text", "text": text})

    return tidied


def _shows_a_space_beside(node: dict) -> bool:
    """Whether a space next to this node is drawn: it is, beside inline content."""
    if node["type"] == "break":
        return False
    if node["type"] == "element":
        return node["tag"] not in _BLOCK_TAGS

    return node["type"] in INLINE_TYPES


def structure_of(source: str, *, marks: bool = False, callouts: bool = True) -> list[dict]:
    """The plain tree of what a reader sees in Turva and in the PDF download.

    This is what "the same document" means when a save is checked: two
    sources are the same when their structures are equal, which is far
    stricter than their words matching. It reads the source with the same
    Python-Markdown pipeline as `render_document()`, which the PDF download
    shares. `site_structure_of()` is the reading of the file's own site.

    The tree holds paragraphs, headings with their level and identifier,
    lists with their nesting and start number, tables with their rows,
    columns and alignment, quotes, code, rules, admonitions, emphasis, links
    with their addresses, images, line breaks and comments. Anything else is
    kept whole as an `element` node, so nothing is ever left out. White
    space in text is folded as a browser folds it; inside code it is exact.

    Args:
        source: The Markdown source of a document, or of one block of it.
        marks: Read underline, `^^words^^`, and strikethrough, `~~words~~`,
            as a safety file whose own site shows them is read
            (`SiteReading.marks`).
        callouts: Read `!!! note` as a callout, as a safety file whose own
            site draws one is read (`SiteReading.callouts`). Elsewhere it
            is the words typed.

    Returns:
        The top-level nodes, in order. Each is a JSON-ready dict.

    Raises:
        DocumentIntegrityError: The source is too large or too deeply nested
            to read safely.
    """
    return _structure(source, *_reader(marks, callouts))


def site_structure_of(source: str, site: SiteReading = DEFAULT_SITE) -> list[dict]:
    """The plain tree of what a reader of the safety file's own site sees.

    A safety file is also a site anyone can build from its repository. That
    site reads more syntax than Turva's reader: struck-through and marked
    text, footnotes, abbreviations, task lists, bare web addresses as links,
    and symbols such as "1st" and "(c)". The same source can therefore mean
    one thing in Turva and another on the site. A block is safe to edit only
    where `structure_of()` and this agree on it. A new safety file's site
    names `PLAIN_EXTENSIONS` and the two add-ons for underline and
    strikethrough, and then reads as Turva does.

    Args:
        source: The Markdown source of a document, or of one block of it.
        site: How the site reads Markdown, from `site_reading_at()`. The
            default, Zensical's own, is the widest reading.

    Returns:
        The top-level nodes, in order, in the form `structure_of()` gives.

    Raises:
        DocumentIntegrityError: The source is too large or too deeply nested
            to read safely.
    """
    return _structure(source, list(site.extensions), site.configs)


def _reader(marks: bool, callouts: bool = True) -> tuple[list[str], dict[str, dict]]:
    """Turva's reader: its extensions and their settings."""
    extensions, configs = (
        (MARKED_READER_EXTENSIONS, MARKED_READER_EXTENSION_CONFIGS)
        if marks
        else (MARKDOWN_EXTENSIONS, READER_EXTENSION_CONFIGS)
    )
    if not callouts:
        extensions = [name for name in extensions if name not in CALLOUT_EXTENSIONS]

    return extensions, configs


def page_reader(site: SiteReading | None) -> tuple[list[str], dict[str, dict]]:
    """The reader a page draws a file's documents and narratives with.

    Args:
        site: From `site_reading_at()`, or None when Turva cannot tell.

    Returns:
        Its extensions and their settings, so the PDF reads a narrative as
        the page does.
    """
    return _reader(site is not None and site.marks, site is None or site.callouts)


def _structure(source: str, extensions: list[str], configs: dict[str, dict]) -> list[dict]:
    structure = _Structure()

    try:
        return structure.content(_parsed(source, extensions, configs), -1)
    except (_TooComplex, RecursionError) as error:
        raise DocumentIntegrityError(
            "The document is too large or too deeply nested to check."
        ) from error


def summarise_document(repository: SafetyFileRepository, document: SafetyDocument) -> dict:
    """A document's place in the file's list. Call under `repository.snapshot()`.

    `version` and `last_changed` follow `read_document`'s rules, so the list
    and the document's own page agree: the version counts saved changes, is
    not an approval, and is None when the source cannot be read.
    """
    path = f"docs/{document.path}"
    history = repository.history(path, limit=None)
    version: int | None = len(history) or None
    try:
        repository.committed_text(repository.head_sha, path, max_bytes=MAX_SOURCE_BYTES)
    except UnreadableSourceError:
        version = None

    return {
        "key": document.key,
        "title": document.title,
        "version": version,
        "last_changed": history[0] if history else None,
    }


def read_document(repository: SafetyFileRepository, document: SafetyDocument) -> dict:
    """Read one controlled document at HEAD. Call under `repository.snapshot()`.

    Returns `available: False` with an honest reason rather than raising for a
    document that is absent or cannot be shown; unexpected storage failures
    still raise to the caller's error boundary.

    `version` counts the saved changes to the document's own file. It is not
    an approval, and it is None when the source cannot be read, so a missing
    document is never numbered. `first_saved` and `last_changed` are the
    first and latest of those changes. `source_commit` remains the exact
    reference.
    """
    head = repository.head_sha
    path = f"docs/{document.path}"
    # All of it: a limit would stop the count and lose the first save.
    history = repository.history(path, limit=None)
    site = site_reading_at(repository, head)
    payload = {
        "key": document.key,
        "title": document.title,
        "path": path,
        "source_commit": head,
        # Whether the file's own site shows underline and strikethrough, so
        # the page reads them, and an editor offers them, only there.
        "marks": site is not None and site.marks,
        # Whether it draws a callout as a box. Where it does not, a callout
        # is the words typed, and an editor reads it so.
        "callouts": site is None or site.callouts,
        "version": None,
        "first_saved": history[-1] if history else None,
        "last_changed": history[0] if history else None,
    }
    try:
        source = repository.committed_text(head, path, max_bytes=MAX_SOURCE_BYTES)
    except UnreadableSourceError as exc:
        return payload | unavailable(exc.reason)

    payload["version"] = len(history) or None

    if document.key == "hazard-log":
        hazards = repository.hazards()
        mitigations = repository.mitigations()
        if not is_current_hazard_log(
            source,
            hazards=hazards,
            mitigations=mitigations,
            name=repository.manifest.name,
            callouts=draws_callouts(repository.site_settings_at(head)),
        ):
            return payload | unavailable("hazard-log-out-of-date")

        # Imported here: plain_fields reads with this module's readers.
        from app.safetyfiles.plain_fields import first_unfaithful, page_readings  # noqa: PLC0415

        unfaithful = first_unfaithful(hazards, mitigations, page_readings(site))
        if unfaithful is not None:
            shown = unavailable("hazard-log-field-unfaithful")
            shown["message"] = shown["message"].format(field=unfaithful)
            return payload | shown

    # Source has already passed the committed-file, UTF-8 and byte bounds,
    # plus canonical hazard-log verification. It is never executed as HTML.
    return payload | shown_reading(source, document.path, site=site)


def shown_reading(
    source: str,
    source_path: str,
    *,
    messages: Mapping[str, str] = UNAVAILABLE_MESSAGES,
    site: SiteReading | None,
) -> dict:
    """What a page draws for some Markdown: its nodes, or why they cannot be drawn.

    One reader for every page that shows saved text, a document's or a
    narrative's, and the one a save is proven against, so a page never
    shows what a save did not prove.

    Turva draws only what a person can edit: each part an editor would
    lock is shown as its raw text, never drawn, by `shown_source()`.

    Args:
        source: The Markdown, already read within Turva's bounds.
        source_path: Its page inside `docs/`, so links resolve as on the
            file's own site.
        messages: The words for each reason, by default a document's.
        site: How the file's own site reads Markdown, from
            `site_reading_at()`, or None when Turva cannot tell. It says
            which parts an editor would lock, and whether underline and
            strikethrough are read.

    Returns:
        `available` True with `blocks` and `unsupported`, as
        `render_document()` gives them; or `available` False with the
        reason and its message, and the source as text for formatting
        Turva cannot show.
    """
    # Imported here: `blocks` reads documents with this module's readers.
    from app.safetyfiles.blocks import shown_source

    marks = site is not None and site.marks
    callouts = site is None or site.callouts

    try:
        rendered = render_document(
            shown_source(source, site), source_path, marks=marks, callouts=callouts
        )
    except _UnrepresentedFormatting:
        return unavailable("unsupported-formatting", messages) | {"source": source}
    except _TooComplex, RecursionError:
        return unavailable("too-complex", messages)

    return {"available": True, **rendered}


def unavailable(reason: str, messages: Mapping[str, str] = UNAVAILABLE_MESSAGES) -> dict:
    return {
        "available": False,
        "reason": reason,
        "message": messages[reason],
        "blocks": [],
        "unsupported": 0,
    }

"""Whether two readings of Markdown show a person the same thing.

A reading is the plain tree `structure_of()` gives. Two trees can differ
where nothing a person sees does: strong text holding emphasis looks the
same as emphasis holding strong text, and a heading's identifier is worked
out from its words. So readings are compared in a normal form, in which
formatting inside a line of text becomes flat runs of text, each naming
what is on it, with white space folded across them as a browser folds it.

This is a port of `normalised()` and `sameReading()` in the browser's
`frontend/src/components/markdown-editor/structure.ts`, line for line. The
browser sends a save's structures already in this form, and the server
puts its own reading in it too, so the two must agree exactly. A test runs
the same cases as the browser's.

This module imports no web framework.
"""

from __future__ import annotations

import json
import re
from collections.abc import Sequence

#: Node types that sit inside a line of text, as in `structure.ts`.
INLINE_TYPES = frozenset(
    {"text", "emphasis", "strong", "link", "inline_code", "break", "image", "comment"}
)

#: Elements a browser draws as blocks, as in `structure.ts`.
BLOCK_TAGS = frozenset(
    {
        "address", "article", "aside", "blockquote", "body", "caption", "dd", "details",
        "dialog", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form",
        "h1", "h2", "h3", "h4", "h5", "h6", "head", "header", "hgroup", "hr", "html", "li",
        "main", "menu", "nav", "ol", "p", "pre", "search", "section", "summary", "table",
        "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
    }
)  # fmt: skip

_WHITE_SPACE = re.compile(r"[ \t\n\f\r]+")
_LEADING_SPACES = re.compile(r"^ +")
_TRAILING_SPACES = re.compile(r" +$")


def shows_the_same(left: object, right: object) -> bool:
    """Whether two readings show a person the same thing.

    Everything a person can see still counts: the words, each space, what
    is bold or a link and where it goes, and the kind and order of every
    block. Both sides are compared as JSON, as the browser compares them,
    so `true` never equals `1`.

    Args:
        left: A reading, as `structure_of()` gives it or as a browser sent it.
        right: Another reading.

    Returns:
        True when the two are the same in normal form.
    """
    return stable(normalised(_nodes_in(left))) == stable(normalised(_nodes_in(right)))


def normalised(nodes: Sequence[object]) -> list[object]:
    """A reading in its normal form.

    Formatting inside a line of text becomes flat runs of text, each naming
    what is on it, with white space folded across them as a browser folds
    it. Blocks keep their kind and order. The normal form of a normal form
    is itself.

    Args:
        nodes: A reading's nodes. Anything that is not a node is kept as it
            is, so a malformed reading never compares equal to a real one.

    Returns:
        The reading in normal form.
    """
    normal: list[object] = []
    runs: list[dict] = []

    for node in nodes:
        if isinstance(node, dict) and (
            node.get("type") in INLINE_TYPES or _is_inline_element(node)
        ):
            _collect(node, [], runs)
        else:
            # A block ends the line of text before it.
            normal += [*_settled(runs), _normalised_block(node)]
            runs = []

    return [*normal, *_settled(runs)]


def stable(value: object) -> str:
    """JSON with every object's keys in order, so two equal values give equal text."""
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def _is_inline_element(node: dict) -> bool:
    return node.get("type") == "element" and str(node.get("tag")) not in BLOCK_TAGS


def _normalised_block(node: object) -> object:
    if not isinstance(node, dict):
        return node

    def children(field: str) -> list[object]:
        return normalised(_nodes_in(node.get(field)))

    kind = node.get("type")

    if kind in ("paragraph", "quote"):
        return {"type": kind, "children": children("children")}
    if kind == "heading":
        # The identifier is left out: it follows from the words.
        return {"type": "heading", "level": node.get("level"), "children": children("children")}
    if kind == "list":
        return {
            **node,
            "items": [
                {
                    "children": normalised(
                        _nodes_in(item.get("children") if isinstance(item, dict) else None)
                    )
                }
                for item in _nodes_in(node.get("items"))
            ],
        }
    if kind == "table":
        rows = node.get("rows")
        return {
            **node,
            "header": [normalised(cell) for cell in _lists_in(node.get("header"))],
            "rows": [
                [normalised(cell) for cell in _lists_in(row)]
                for row in (rows if isinstance(rows, list) else [])
            ],
        }
    if kind == "admonition":
        return {**node, "title": children("title"), "children": children("children")}
    if kind == "element":
        return {**node, "children": children("children")}

    return node


def _collect(node: dict, marks: list[str], runs: list[dict]) -> None:
    """Gather one inline node into runs, carrying the formatting it sits inside.

    A node already in normal form names its own formatting, which is kept,
    so the normal form of a normal form is itself.
    """
    own = [str(mark) for mark in node["marks"]] if isinstance(node.get("marks"), list) else []
    carried = [*marks, *own]

    def inside(mark: str) -> None:
        for child in _nodes_in(node.get("children")):
            if isinstance(child, dict):
                _collect(child, [*carried, mark], runs)
            else:
                runs.append({"type": None, "value": child, "marks": _sorted([*carried, mark])})

    kind = node.get("type")

    if kind == "break":
        # A line break looks the same inside bold text as outside it.
        runs.append({**node, "marks": []})
    elif kind in ("emphasis", "strong"):
        inside(str(kind))
    elif kind == "link":
        inside(f"link {_json_array(node.get('href'), node.get('title'))}")
    elif kind == "element" and _is_formatting(node):
        inside(str(node.get("tag")))
    elif kind == "element":
        runs.append(
            {
                **node,
                "children": normalised(_nodes_in(node.get("children"))),
                "marks": _sorted(carried),
            }
        )
    else:
        runs.append({**node, "marks": _sorted(carried)})


#: The elements the editor makes as formatting: underline and
#: strikethrough, with no attribute. Each becomes formatting on the words
#: inside it, as bold does, so they compare the same however the Markdown
#: nests them with bold, italic, a link or each other, and however it
#: splits them. An editor cannot record either. One holding a block, as
#: raw HTML can, stays an element.
FORMATTING_TAGS = frozenset({"ins", "del"})


def _is_formatting(node: dict) -> bool:
    return (
        str(node.get("tag")) in FORMATTING_TAGS
        and node.get("attrs") == {}
        # An HTML block such as `<del>` around paragraphs stays an element.
        and all(
            isinstance(child, dict)
            and (child.get("type") in INLINE_TYPES or _is_inline_element(child))
            for child in _nodes_in(node.get("children"))
        )
    )


def _json_array(href: object, title: object) -> str:
    """`JSON.stringify([href, title ?? null])`, as the browser writes it."""
    return json.dumps([href, title], ensure_ascii=False, separators=(",", ":"))


def _sorted(marks: list[str]) -> list[str]:
    """Marks without repeats, in the order JavaScript's `sort()` gives: by UTF-16 code unit."""
    return sorted(set(marks), key=lambda mark: mark.encode("utf-16-be"))


def _settled(runs: list[dict]) -> list[dict]:
    """Fold white space across the runs of one line of text.

    A run of spaces counts once, in the first run that holds it. It counts
    as nothing at either end of the line and beside a line break.
    """
    line: list[dict] = []
    space_would_not_show = True

    def trim_end() -> None:
        while line and line[-1].get("type") == "text":
            last = line[-1]
            last["text"] = _TRAILING_SPACES.sub("", str(last.get("text")))
            if last["text"] != "":
                return
            line.pop()

    for run in runs:
        if run.get("type") == "break":
            trim_end()
            line.append(run)
            space_would_not_show = True
            continue
        if run.get("type") != "text":
            line.append(run)
            space_would_not_show = False
            continue

        text = _WHITE_SPACE.sub(" ", str(run.get("text")))
        last = line[-1] if line else None

        if space_would_not_show:
            text = _LEADING_SPACES.sub("", text)
        if text == "":
            continue

        if last is not None and last.get("type") == "text" and last["marks"] == run["marks"]:
            last["text"] = f"{last['text']}{text}"
        else:
            line.append({**run, "text": text})
        space_would_not_show = text.endswith(" ")

    trim_end()

    return line


def _nodes_in(value: object) -> list[object]:
    return value if isinstance(value, list) else []


def _lists_in(value: object) -> list[list[object]]:
    return [_nodes_in(inner) for inner in value] if isinstance(value, list) else []

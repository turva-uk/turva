"""Check the built public site, not only plausible-looking theme configuration.

Run after the locked Zensical build: python -m unittest discover -s docs/tests -v.
No browser, external network access or application instance is required.
"""

import tempfile
import unittest
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

import yaml

DOCS = Path(__file__).resolve().parents[1]
SITE = DOCS / "site"

#: Elements HTML never closes, so they are never left open on the stack.
VOID_ELEMENTS = frozenset(
    {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "wbr"}
)

#: Elements a person can use to send or buy something from the page itself.
FORM_CONTROLS = frozenset({"form", "button", "input", "select", "textarea"})


@dataclass
class Element:
    """One element of a page, with what sits inside it."""

    tag: str
    classes: frozenset[str]
    ancestors: tuple[Element, ...]
    text: list[str] = field(default_factory=list)
    links: list[str] = field(default_factory=list)
    descendants: list[Element] = field(default_factory=list)

    @property
    def words(self) -> str:
        return " ".join(" ".join(self.text).split())

    def inside(self, css_class: str) -> bool:
        return any(css_class in ancestor.classes for ancestor in self.ancestors)


class Page(HTMLParser):
    def __init__(self, path: Path) -> None:
        super().__init__(convert_charrefs=True)
        self.source = path.read_text(encoding="utf-8")
        self.ids: set[str] = set()
        self.links: list[str] = []
        self.assets: list[str] = []
        self.text: list[str] = []
        self.elements: list[Element] = []
        self.open: list[Element] = []
        self.h1_count = 0
        self.feed(self.source)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        element = Element(tag, frozenset((values.get("class") or "").split()), tuple(self.open))

        for ancestor in self.open:
            ancestor.descendants.append(element)
        self.elements.append(element)
        if tag not in VOID_ELEMENTS:
            self.open.append(element)

        if identity := values.get("id"):
            self.ids.add(identity)
        if tag == "h1":
            self.h1_count += 1
        if tag == "a" and (href := values.get("href")):
            self.links.append(href)
            for ancestor in self.open:
                ancestor.links.append(href)
        if tag in {"link", "img", "script"}:
            if asset := values.get("src") or values.get("href"):
                self.assets.append(asset)

    def handle_endtag(self, tag: str) -> None:
        # Close back to the matching element, so one stray end tag cannot
        # leave the rest of the page inside the wrong element.
        for index in range(len(self.open) - 1, -1, -1):
            if self.open[index].tag == tag:
                del self.open[index:]
                return

    def handle_data(self, data: str) -> None:
        self.text.append(data)
        for element in self.open:
            element.text.append(data)

    @property
    def words(self) -> str:
        return " ".join(" ".join(self.text).split())


def planned_option_problems(page: Page) -> list[str]:
    """Each way the page's planned hosting options could read as available.

    The safety point is that a planned service never reads as one a person
    can have now. It is checked by structure, not by the words, so a changed
    date or a price set later needs no change here: every section inside
    `turva-hosting-options` must hold an availability note with words in it,
    no form control, and no link but an email enquiry.
    """
    planned = [
        element
        for element in page.elements
        if element.tag == "section" and element.inside("turva-hosting-options")
    ]

    if not planned:
        return ["The page shows no planned hosting options"]

    problems: list[str] = []

    for option in planned:
        name = option.words[:60]
        notes = [d for d in option.descendants if "turva-availability" in d.classes]

        if not notes:
            problems.append(f"{name}: no availability note")
        problems.extend(f"{name}: an availability note has no words" for n in notes if not n.words)
        problems.extend(
            f"{name}: offers a {d.tag}" for d in option.descendants if d.tag in FORM_CONTROLS
        )
        problems.extend(
            f"{name}: links to {link}" for link in option.links if urlsplit(link).scheme != "mailto"
        )

    return problems


class PlannedOptionCheckTests(unittest.TestCase):
    """Canaries: the planned hosting option check fails on each way to break it."""

    def problems(self, options: str) -> list[str]:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "index.html"
            path.write_text(f'<div class="turva-hosting-options">{options}</div>')

            return planned_option_problems(Page(path))

    def test_a_planned_option_with_a_note_and_an_email_enquiry_passes(self) -> None:
        self.assertEqual(self.problems(PLANNED_OPTION), [])

    def test_no_planned_options_fails(self) -> None:
        self.assertEqual(self.problems(""), ["The page shows no planned hosting options"])

    def test_each_way_to_read_as_available_fails(self) -> None:
        broken = {
            "no note": PLANNED_OPTION.replace('class="turva-availability"', ""),
            "an empty note": PLANNED_OPTION.replace(
                "<strong>Coming soon</strong><br>Not yet available", " "
            ),
            "a checkout link": PLANNED_OPTION.replace("mailto:sales@example.org", "/checkout"),
            "a web link": PLANNED_OPTION.replace("mailto:", "https://"),
            "a button": PLANNED_OPTION.replace("</section>", "<button>Buy</button></section>"),
            "a form": PLANNED_OPTION.replace("</section>", "<form><input></form></section>"),
        }

        for case, options in broken.items():
            with self.subTest(case=case):
                self.assertNotEqual(self.problems(options), [])

    def test_only_the_broken_option_is_named(self) -> None:
        second = PLANNED_OPTION.replace("Hosting", "Accounts").replace("mailto:", "/")

        problems = self.problems(PLANNED_OPTION + second)

        self.assertEqual(len(problems), 1)
        self.assertTrue(problems[0].startswith("Accounts"))


#: One planned hosting option as the homepage writes it, with a fictional address.
PLANNED_OPTION = (
    '<section><h3 id="x">Hosting</h3>'
    '<p class="turva-availability"><strong>Coming soon</strong><br>Not yet available</p>'
    '<a href="mailto:sales@example.org">Enquire</a></section>'
)


class PublicSiteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        if not (SITE / "index.html").is_file():
            raise RuntimeError("Build docs/site with the locked Zensical dependencies first")
        cls.pages = {p.relative_to(SITE): Page(p) for p in SITE.rglob("*.html")}
        cls.home = cls.pages[Path("index.html")]

    def test_home_uses_the_landing_template_and_one_main_heading(self) -> None:
        self.assertIn('class="turva-home"', self.home.source)
        self.assertIn('class="turva-hero"', self.home.source)
        self.assertEqual(self.home.h1_count, 1)
        self.assertIn("Explore self-hosting", self.home.words)
        self.assertIn("Read the documentation", self.home.words)

    def test_planned_hosting_options_say_they_are_not_available_yet(self) -> None:
        self.assertTrue({"self-host", "private-hosting", "managed-accounts"} <= self.home.ids)
        self.assertEqual(planned_option_problems(self.home), [])

    def test_entry_pages_do_not_erase_the_safety_or_documentation_boundary(self) -> None:
        for path in ["index.html", "self-hosting/index.html", "getting-started/index.html"]:
            with self.subTest(path=path):
                words = self.pages[Path(path)].words.lower()
                self.assertIn("pre-release", words)
                self.assertIn("not yet suitable", words)
        for path in ["planning-a-deployment", "backup-and-recovery"]:
            with self.subTest(path=path):
                self.assertIn(
                    "Guide planned, not yet complete",
                    self.pages[Path(f"self-hosting/{path}/index.html")].words,
                )

    def test_every_page_uses_the_brand_assets_without_external_font_requests(self) -> None:
        for path, page in self.pages.items():
            with self.subTest(path=path):
                self.assertIn("stylesheets/extra.css", page.source)
                self.assertIn("assets/turva-mark.svg", page.source)
                self.assertIn('aria-label="Turva website"', page.source)
                self.assertNotIn("fonts.googleapis.com", page.source)
                self.assertNotIn("fonts.gstatic.com", page.source)

    def test_all_internal_links_assets_and_fragments_resolve(self) -> None:
        for path, page in self.pages.items():
            base = "https://turva.org/" + path.as_posix()
            for link in [*page.links, *page.assets]:
                url = urlsplit(urljoin(base, link))
                if url.scheme not in {"http", "https"} or url.netloc != "turva.org":
                    continue
                relative = unquote(url.path).lstrip("/")
                target = SITE / relative
                if target.is_dir():
                    target /= "index.html"
                with self.subTest(page=path, link=link):
                    self.assertTrue(target.is_file(), f"Missing local destination: {target}")
                    if url.fragment and target.suffix == ".html" and target.is_file():
                        self.assertIn(
                            unquote(url.fragment), self.pages[target.relative_to(SITE)].ids
                        )

    def test_every_document_is_listed_in_navigation(self) -> None:
        config = yaml.safe_load((DOCS / "mkdocs.yml").read_text(encoding="utf-8"))

        def destinations(value: object) -> set[str]:
            if isinstance(value, str):
                return {value}
            if isinstance(value, dict):
                return set().union(*(destinations(item) for item in value.values()))
            if isinstance(value, list):
                return set().union(*(destinations(item) for item in value))
            return set()

        markdown = {p.relative_to(DOCS / "docs").as_posix() for p in (DOCS / "docs").rglob("*.md")}
        self.assertEqual(markdown, destinations(config["nav"]))

    def test_font_files_and_their_licences_are_in_the_built_site(self) -> None:
        fonts = SITE / "assets/fonts"
        for family in ["atkinson-hyperlegible-next", "finlandica"]:
            with self.subTest(family=family):
                self.assertTrue((fonts / f"{family}-latin-wght-normal.woff2").is_file())
                self.assertIn(
                    "SIL OPEN FONT LICENSE", (fonts / f"{family}-licence.txt").read_text()
                )

    def test_home_content_remains_searchable(self) -> None:
        index = (SITE / "search.json").read_text(encoding="utf-8")
        self.assertIn("Clinical safety evidence", index)
        self.assertIn("Choose how to run Turva", index)
        self.assertIn("Self-hosting", index)


if __name__ == "__main__":
    unittest.main()

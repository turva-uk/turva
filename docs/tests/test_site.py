"""Check the built public site, not only plausible-looking theme configuration.

Run after the locked Zensical build: python -m unittest discover -s docs/tests -v.
No browser, external network access or application instance is required.
"""

import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

import yaml

DOCS = Path(__file__).resolve().parents[1]
SITE = DOCS / "site"


class Page(HTMLParser):
    def __init__(self, path: Path) -> None:
        super().__init__(convert_charrefs=True)
        self.source = path.read_text(encoding="utf-8")
        self.ids: set[str] = set()
        self.links: list[str] = []
        self.assets: list[str] = []
        self.text: list[str] = []
        self.h1_count = 0
        self.feed(self.source)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if identity := values.get("id"):
            self.ids.add(identity)
        if tag == "h1":
            self.h1_count += 1
        if tag == "a" and (href := values.get("href")):
            self.links.append(href)
        if tag in {"link", "img", "script"}:
            if asset := values.get("src") or values.get("href"):
                self.assets.append(asset)

    def handle_data(self, data: str) -> None:
        self.text.append(data)

    @property
    def words(self) -> str:
        return " ".join(" ".join(self.text).split())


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

    def test_hosting_options_keep_their_distinct_dates_and_unknown_prices(self) -> None:
        self.assertTrue({"self-host", "private-hosting", "managed-accounts"} <= self.home.ids)
        self.assertIn("Coming soon Q1 2027", self.home.words)
        self.assertIn("Coming Q2 2027", self.home.words)
        self.assertEqual(self.home.words.count("Pricing TBA"), 2)
        self.assertIn("not yet available to purchase", self.home.words)
        self.assertTrue(any(urlsplit(link).path == "sales@turva.org" for link in self.home.links))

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
        self.assertIn("Pricing TBA", index)
        self.assertIn("Self-hosting", index)


if __name__ == "__main__":
    unittest.main()

/* Zensical's search dialog lives in an open shadow root, so the page's
   extra.css cannot theme its text. Add the same-origin theme there without
   changing the search engine, query, results or keyboard behaviour. */
(() => {
  const stylesheet = new URL(
    "../stylesheets/search.css",
    document.currentScript.src,
  ).href;

  function themeShadowRoots() {
    for (const element of document.querySelectorAll("*")) {
      const root = element.shadowRoot;
      if (!root || root.querySelector("link[data-turva-search-theme]")) continue;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = stylesheet;
      link.dataset.turvaSearchTheme = "";
      root.append(link);
    }
  }

  themeShadowRoots();

  // Highlighted code contains otherwise unnamed line-anchor links. Keep their
  // fragment destinations, name them, and avoid a tab stop for every code line.
  for (const anchor of document.querySelectorAll('a[id^="__codelineno-"]')) {
    const [, block, line] = anchor.id.split("-");
    anchor.setAttribute("aria-label", `Code block ${Number(block) + 1}, line ${line}`);
    anchor.tabIndex = -1;
  }

  new MutationObserver(themeShadowRoots).observe(document.body, {
    childList: true,
    subtree: true,
  });
})();

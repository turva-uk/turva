import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(
  new URL("../docs/javascripts/site.js", import.meta.url),
  "utf8",
);

function fixture() {
  const links = [];
  const root = {
    querySelector: () => links[0] ?? null,
    append: (element) => links.push(element),
  };
  const anchor = {
    id: "__codelineno-2-7",
    href: "#__codelineno-2-7",
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
  };
  let callback;
  let observation;
  const document = {
    currentScript: { src: "https://turva.org/javascripts/site.js" },
    body: {},
    querySelectorAll: (selector) =>
      selector === "*" ? [{ shadowRoot: root }, {}] : [anchor],
    createElement: () => ({ dataset: {} }),
  };
  class MutationObserver {
    constructor(fn) {
      callback = fn;
    }
    observe(target, options) {
      observation = { target, options };
    }
  }
  vm.runInNewContext(source, { document, URL, MutationObserver });
  return { links, root, anchor, callback, observation, document };
}

test("the search stylesheet stays same-origin and is attached only once", () => {
  const { links, callback } = fixture();
  assert.equal(links.length, 1);
  assert.equal(links[0].rel, "stylesheet");
  assert.equal(links[0].href, "https://turva.org/stylesheets/search.css");
  assert.equal(links[0].dataset.turvaSearchTheme, "");
  callback();
  assert.equal(links.length, 1);
});

test("code anchors keep their destinations and gain accessible names", () => {
  const { anchor } = fixture();
  assert.equal(anchor.id, "__codelineno-2-7");
  assert.equal(anchor.href, "#__codelineno-2-7");
  assert.equal(anchor.attributes["aria-label"], "Code block 3, line 7");
  assert.equal(anchor.tabIndex, -1);
});

test("a later mounted search root is picked up without a search-engine replacement", () => {
  const { links, callback, observation, document } = fixture();
  assert.equal(observation.target, document.body);
  assert.equal(observation.options.childList, true);
  assert.equal(observation.options.subtree, true);
  links.length = 0;
  callback();
  assert.equal(links.length, 1);
});

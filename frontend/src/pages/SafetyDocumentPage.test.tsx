import { MantineProvider } from "@mantine/core";
import type { ReactElement } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Link, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { DocumentNode, SafetyDocumentDetail, SavedChange } from "../api/types";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { PageMessageProvider } from "../components/page-message";
import type { OpenedBlock, SaveEntry } from "../components/markdown-editor/blocks";
import { structureOf } from "../components/markdown-editor/structure";
import {
  SAMPLE_DOCUMENT_BLOCKS,
  SAMPLE_HTML_PART,
} from "../components/markdown-editor/sampleDocument";
import documentClasses from "../components/safety/DocumentNodes.module.css";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import { SafetyDocumentPage } from "./SafetyDocumentPage";

afterEach(() => vi.restoreAllMocks());

const DOCUMENTS = [
  { key: "overview", title: "Overview" },
  { key: "risk-management-plan", title: "Clinical risk management plan" },
  { key: "hazard-log", title: "Hazard log" },
  { key: "safety-case-report", title: "Clinical safety case report" },
];

function detail(
  blocks: DocumentNode[],
  overrides: Partial<SafetyDocumentDetail["document"]> = {},
): SafetyDocumentDetail {
  return {
    safety_file: {
      name: "Fictional file",
      slug: "demo",
    } as SafetyDocumentDetail["safety_file"],
    documents: DOCUMENTS,
    head_sha: "0123456789abcdef0123456789abcdef01234567",
    first_saved: {
      short_sha: "89abcdef",
      subject: "feat: create the file",
      author_name: "Fictional Creator",
      author_email: "creator@example.org",
      committed_at: "2026-10-02T12:00:00Z",
    },
    last_changed: {
      short_sha: "01234567",
      subject: "feat: scaffold",
      author_name: "Fictional CSO",
      author_email: "cso@example.org",
      committed_at: "2026-11-10T10:00:00Z",
    },
    document: {
      key: "overview",
      title: "Overview",
      path: "docs/index.md",
      source_commit: "0123456789abcdef0123456789abcdef01234567",
      version: 3,
      available: true,
      blocks,
      unsupported: 0,
      ...overrides,
    },
    can_edit: false,
    blocks: null,
    editing_unavailable: null,
    changed_since: null,
  };
}

/**
 * Render the document page at `path`, in a data router, as the app does:
 * the editor's leave guard blocks links only in one.
 */
function renderAt(path: string, page: ReactElement) {
  const router = createMemoryRouter(
    [
      {
        path: "/safety-files/:slug/documents/:documentKey",
        // MainLayout holds the page messages in the app, inside the router.
        element: <PageMessageProvider>{page}</PageMessageProvider>,
      },
    ],
    { initialEntries: [path] },
  );

  render(
    <MantineProvider>
      <RouterProvider router={router} />
    </MantineProvider>,
  );
}

/** Open `path`, with a link to the plan outside the page, to leave any document by. */
function show(path = "/safety-files/demo/documents/overview") {
  renderAt(
    path,
    <>
      <Link to="/safety-files/demo/documents/risk-management-plan/">Go to the plan</Link>
      <SafetyDocumentPage />
    </>,
  );
}

/** Open `path` with the side bar beside the page, to check its trail. */
function showWithSideBar(path: string) {
  renderAt(
    path,
    <NavSublinkProvider>
      <SideNav onSignOut={() => undefined} />
      <SafetyDocumentPage />
    </NavSublinkProvider>,
  );
}

/** What the list at the top of the page says beside `label`. */
function detailBeside(label: string): HTMLElement {
  const value = screen.getByText(label).nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`Nothing is shown beside ${label}`);

  return value;
}

const text = (value: string): DocumentNode => ({ type: "text", text: value });

/** A link inside a document to the file's clinical risk management plan. */
const PLAN_LINK: DocumentNode = {
  type: "document",
  document: "risk-management-plan",
  children: [text("Read the plan")],
};

it("renders the committed document with its version and table structure", async () => {
  const spy = vi.spyOn(api, "get").mockResolvedValue(
    detail([
      { type: "element", tag: "h1", attrs: { id: "overview" }, children: [text("Fictional")] },
      {
        type: "admonition",
        kind: "danger",
        title: "Residual risk requires elimination: HAZ-002",
        collapsible: false,
        children: [{ type: "element", tag: "p", children: [text("Do not go live.")] }],
      },
      {
        type: "element",
        tag: "table",
        children: [
          {
            type: "element",
            tag: "tbody",
            children: [
              {
                type: "element",
                tag: "tr",
                children: [
                  { type: "element", tag: "th", children: [text("Severity")] },
                  {
                    type: "element",
                    tag: "td",
                    attrs: { align: "center" },
                    children: [text("4")],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]),
  );
  show();
  expect(
    await screen.findByRole("heading", { name: "Overview", level: 1 }),
  ).toBeInTheDocument();
  expect(spy).toHaveBeenCalledWith("/safety-files/demo/documents/overview/", expect.anything());
  // One version, with who last changed the document and when (TH-004).
  expect(screen.getAllByText("Version:")).toHaveLength(1);
  expect(
    screen
      .getAllByText(/^(Updated by|Version|Created|Updated):$/)
      .map((label) => label.textContent),
  ).toEqual(["Updated by:", "Version:", "Created:", "Updated:"]);
  expect(screen.queryByText("View:")).not.toBeInTheDocument();
  expect(screen.queryByText("Version numbers do not show approval")).not.toBeInTheDocument();
  expect(detailBeside("Version:")).toHaveTextContent(/^3 \(saved changes, not approval\)$/);
  expect(detailBeside("Created:")).toHaveTextContent(/^2 Oct 2026, \d{2}:00$/);
  expect(detailBeside("Created:").querySelector("time")).toHaveAttribute(
    "datetime",
    "2026-10-02T12:00:00Z",
  );
  expect(detailBeside("Updated:")).toHaveTextContent(/^10 Nov 2026, \d{2}:00$/);
  expect(detailBeside("Updated:").querySelector("time")).toHaveAttribute(
    "datetime",
    "2026-11-10T10:00:00Z",
  );
  expect(detailBeside("Updated by:")).toHaveTextContent(/^Fictional CSO$/);
  // Human-readable versions do not replace exact snapshot identity (TH-004/TH-007).
  const provenance = screen.getByText("Source details").closest("details");
  expect(provenance).not.toHaveAttribute("open");
  expect(provenance).toHaveTextContent("0123456789abcdef0123456789abcdef01234567");
  expect(provenance).toHaveTextContent("docs/index.md");
  expect(provenance).toHaveTextContent("feat: scaffold");
  expect(document.getElementById("doc-overview")).toHaveTextContent("Fictional");
  // One h1 per page: the document's own outline sits beneath the page title.
  expect(document.getElementById("doc-overview")?.tagName).toBe("H2");
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(
    screen.getByRole("complementary", { name: /Residual risk requires elimination/ }),
  ).toHaveTextContent("Do not go live.");
  const region = screen.getByRole("region", { name: /Table/ });
  expect(region).toHaveAttribute("tabindex", "0");
  expect(within(region).getByRole("cell", { name: "4" })).toHaveClass(
    documentClasses.alignCenter ?? "missing-css-module-class",
  );
  // The file's Documents page lists its documents, so this page does not.
  expect(screen.queryByRole("navigation", { name: "Safety documents" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Hazard log" })).toBeNull();
});

it("opens exact source details with the keyboard without changing the document version", async () => {
  vi.spyOn(api, "get").mockResolvedValue(detail([text("Recorded evidence")]));
  show();
  const summary = await screen.findByText("Source details");
  const user = userEvent.setup();
  for (let attempt = 0; document.activeElement !== summary && attempt < 10; attempt += 1) {
    await user.tab();
  }
  expect(summary).toHaveFocus();
  // Native details activation is exercised in the real-browser check as well.
  await user.click(summary);
  expect(summary.closest("details")).toHaveAttribute("open");
  expect(detailBeside("Version:")).toHaveTextContent("3 (saved changes, not approval)");
  expect(screen.getByText(/Saved safety-file reference:/)).toBeVisible();
  // Each detail's name is bold, and its value is in the body font, never
  // in code: a reference or a path reads like the words around it.
  for (const label of ["Saved safety-file reference:", "Source file:", "Last change:"]) {
    const name = screen.getByText(label);
    const line = name.closest("p");

    expect(name).toHaveStyle({ fontWeight: "700" });
    expect(line?.textContent?.length).toBeGreaterThan(label.length + 1);
    expect(line?.querySelector("code")).toBeNull();
  }
  // The page offers Edit document, so it never calls itself read-only.
  expect(screen.queryByText(/read-only/i)).not.toBeInTheDocument();
});

it.each(["", "abc123", "<script>not-a-version</script>", "f".repeat(40)])(
  "warns if the exact source identity is missing, malformed or mismatched: %s",
  async (source_commit) => {
    vi.spyOn(api, "get").mockResolvedValue(
      detail([text("Recorded evidence")], { source_commit }),
    );
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Source version unavailable");
    expect(screen.queryByText(/Saved safety-file reference:/)).not.toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
  },
);

it.each([null, 0, -1, 1.5, Number.NaN])(
  "says the version is unavailable rather than guess: %s",
  async (version) => {
    vi.spyOn(api, "get").mockResolvedValue(detail([text("Recorded evidence")], { version }));
    show();

    await screen.findByText("Recorded evidence");
    expect(detailBeside("Version:")).toHaveTextContent(/^Unavailable$/);
    expect(detailBeside("Updated by:")).toHaveTextContent(/^Fictional CSO$/);
  },
);

it("says so when no changes are recorded", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    ...detail([text("Recorded evidence")]),
    first_saved: null,
    last_changed: null,
  });
  show();

  await screen.findByText("Recorded evidence");
  expect(detailBeside("Version:")).toHaveTextContent(/^3 \(saved changes, not approval\)$/);
  expect(detailBeside("Created:")).toHaveTextContent(/^Not recorded$/);
  expect(detailBeside("Updated:")).toHaveTextContent(/^Not recorded$/);
  expect(detailBeside("Updated by:")).toHaveTextContent(/^Not recorded$/);
});

it("never executes, fetches or styles from document content", async () => {
  vi.spyOn(api, "get").mockResolvedValue(
    detail(
      [
        {
          type: "element",
          tag: "p",
          children: [
            text('<script>alert("x")</script><img src=x onerror=alert(1)>'),
            {
              type: "unsupported",
              description: "An image (diagram) is not displayed in Turva.",
            },
            { type: "external", href: "javascript:alert(1)", children: [text("disguised")] },
            { type: "external", href: "https://digital.nhs.uk/", children: [text("NHS")] },
            { type: "reference", text: "source reference: hazards/HAZ-001.md" },
            {
              type: "document",
              document: "risk-management-plan",
              fragment: "4-risk-assessment",
              children: [text("the plan")],
            },
          ],
        },
        // A tag outside the allowlist is never created, even if the API sent it.
        { type: "element", tag: "script", children: [text("alert(2)")] },
        { type: "element", tag: "img", attrs: { id: "x" } },
      ],
      { unsupported: 1 },
    ),
  );
  show();
  await screen.findByRole("heading", { name: "Overview", level: 1 });
  const main = document.querySelector(
    `.${documentClasses.document ?? "missing-css-module-class"}`,
  );
  if (!(main instanceof HTMLElement)) throw new Error("The document did not render");
  expect(main.querySelector("script, img, iframe, style, [style], [onerror]")).toBeNull();
  expect(main).toHaveTextContent('<script>alert("x")</script>');
  expect(screen.getByText(/Not shown: An image \(diagram\)/)).toBeInTheDocument();
  expect(screen.getByText("disguised").closest("a")).toBeNull();
  expect(screen.getByRole("link", { name: /NHS/ })).toHaveAttribute(
    "rel",
    "noopener noreferrer nofollow",
  );
  expect(screen.getByRole("link", { name: "the plan" })).toHaveAttribute(
    "href",
    "/safety-files/demo/documents/risk-management-plan/#doc-4-risk-assessment",
  );
  expect(screen.getByText(/source reference: hazards\/HAZ-001.md/)).toBeInTheDocument();
  expect(screen.getByText("Some content is not shown")).toBeInTheDocument();
});

it("shows an unavailable document honestly rather than as empty", async () => {
  vi.spyOn(api, "get").mockResolvedValue(
    detail([], {
      key: "hazard-log",
      title: "Hazard log",
      available: false,
      reason: "hazard-log-out-of-date",
      message: "The committed hazard log does not match the recorded hazard assessments.",
      source: "This untrusted extra field must not display a stale hazard log.",
    }),
  );
  show("/safety-files/demo/documents/hazard-log");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The committed hazard log does not match",
  );
  // The message shows under the page's title, and the document says so in place.
  expectDirectlyBelowTitle(screen.getByText("This document cannot be shown"));
  expect(screen.getByText("Not available.")).toBeInTheDocument();
  expect(screen.queryByText(/no content in the committed version/)).toBeNull();
  expect(screen.queryByText(/untrusted extra field/)).toBeNull();
});

it("reports a failed or forbidden read as an error, not an empty document", async () => {
  vi.spyOn(api, "get").mockRejectedValue(new ApiError(404, "Not found."));
  show("/safety-files/demo/documents/overview");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "That document does not exist in this safety file, or you do not have access to it.",
  );
});

it("follows a link to another document by keyboard", async () => {
  const spy = vi.spyOn(api, "get").mockResolvedValue(detail([PLAN_LINK]));
  show();
  await screen.findByRole("heading", { name: "Overview", level: 1 });
  const user = userEvent.setup();
  const plan = screen.getByRole("link", { name: "Read the plan" });
  for (let attempts = 0; document.activeElement !== plan && attempts < 20; attempts += 1) {
    await user.tab();
  }
  expect(plan).toHaveFocus();
  await user.keyboard("{Enter}");
  expect(spy).toHaveBeenLastCalledWith(
    "/safety-files/demo/documents/risk-management-plan/",
    expect.anything(),
  );
});

it.each(["#doc-overview%", "#doc-%E0%A4%A"])(
  "does not crash when a fragment has malformed percent encoding: %s",
  async (hash) => {
    vi.spyOn(api, "get").mockResolvedValue(detail([text("Recorded evidence")]));
    show(`/safety-files/demo/documents/overview${hash}`);
    expect(await screen.findByText("Recorded evidence")).toBeInTheDocument();
  },
);

it("encodes document fragments once and scrolls to the literal heading id", async () => {
  const scroll = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: scroll,
  });
  const fragment = "100% reviewed";
  vi.spyOn(api, "get").mockResolvedValue(
    detail([
      { type: "element", tag: "h2", attrs: { id: fragment }, children: [text("Section")] },
      { type: "anchor", fragment, children: [text("Here")] },
      {
        type: "document",
        document: "risk-management-plan",
        fragment,
        children: [text("There")],
      },
    ]),
  );
  show("/safety-files/demo/documents/overview#doc-100%25%20reviewed");
  await screen.findByText("Section");
  // The page scrolls in an effect after the heading appears, so wait for
  // the call rather than checking at once: under a full parallel run the
  // check could come first.
  await waitFor(() => expect(scroll).toHaveBeenCalled());
  expect(scroll.mock.contexts[0]).toBe(document.getElementById("doc-100% reviewed"));
  expect(screen.getByRole("link", { name: "Here" })).toHaveAttribute(
    "href",
    "#doc-100%25%20reviewed",
  );
  expect(screen.getByRole("link", { name: "There" })).toHaveAttribute(
    "href",
    "/safety-files/demo/documents/risk-management-plan/#doc-100%25%20reviewed",
  );
});

it("shows omitted heading content in both ordinary and collapsible admonitions", async () => {
  vi.spyOn(api, "get").mockResolvedValue(
    detail(
      [false, true].map((collapsible) => ({
        type: "admonition",
        kind: "warning",
        title: "Warning",
        title_nodes: [
          text("Warning "),
          { type: "unsupported", description: "An image (Diagram) is not displayed in Turva." },
        ],
        collapsible,
        children: [text("Recorded evidence")],
      })),
      { unsupported: 2 },
    ),
  );
  show();
  await screen.findByRole("heading", { name: "Overview" });
  expect(screen.getAllByText(/Not shown: An image \(Diagram\)/)).toHaveLength(2);
  expectDirectlyBelowTitle(screen.getByText("Some content is not shown"));
  expect(document.querySelector(`.${documentClasses.document} summary`)).toHaveTextContent(
    "Not shown: An image (Diagram)",
  );
  expect(screen.getByText("Some content is not shown")).toBeInTheDocument();
  expect(document.querySelector(".safety-document img")).toBeNull();
});

it("shows unsupported formatting only as exact, escaped committed source", async () => {
  const source =
    '<span style="text-decoration:line-through">Approved for deployment</span>\n' +
    '</code></pre><script>alert(1)</script><img src="https://example.org/pixel">';
  vi.spyOn(api, "get").mockResolvedValue(
    detail([text("Misleading converted approval")], {
      available: false,
      reason: "unsupported-formatting",
      message: "No formatted interpretation is shown. Review the committed Markdown source.",
      source,
    }),
  );
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent("Formatted view unavailable");
  const region = screen.getByRole("region", { name: "Committed Markdown source" });
  expect(region).toHaveAttribute("tabindex", "0");
  expect(region.querySelector("code")?.textContent).toBe(source);
  expect(region.querySelector("script, img, iframe, style, span, [style]")).toBeNull();
  expect(screen.queryByText("Misleading converted approval")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  const user = userEvent.setup();
  for (let attempts = 0; document.activeElement !== region && attempts < 20; attempts += 1) {
    await user.tab();
  }
  expect(region).toHaveFocus();
});

it.each([
  "/safety-files/%2E/documents/overview",
  "/safety-files/demo/documents/%2E%2E",
  "/safety-files/ward%2Flist/documents/overview",
])("refuses invalid route identities before constructing a request: %s", async (path) => {
  const spy = vi.spyOn(api, "get");
  show(path);
  expect(await screen.findByRole("alert")).toHaveTextContent("identifier is invalid");
  expect(spy).not.toHaveBeenCalled();
  // The side bar leads back to the list, so the page has no link of its own.
  expect(screen.queryByRole("link", { name: "All safety files" })).not.toBeInTheDocument();
});

// The app's own links end in a slash, and an address typed by hand may not.
it.each(["/safety-files/demo/documents/overview", "/safety-files/demo/documents/overview/"])(
  "names the document three deep in the side bar, with no link back: %s",
  async (path) => {
    vi.spyOn(api, "get").mockResolvedValue(detail([text("Recorded evidence")]));
    showWithSideBar(path);

    const navigation = screen.getByRole("navigation", { name: "Main navigation" });
    const current = await within(navigation).findByRole("link", { name: "Overview" });
    const links = within(navigation).getAllByRole("link");
    const trail = links.slice(0, 4);

    expect(trail.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Safety files", "/safety-files"],
      ["Fictional file", "/safety-files/demo"],
      ["Documents", "/safety-files/demo/documents"],
      ["Overview", "/safety-files/demo/documents/overview"],
    ]);
    // Only the open page is marked.
    expect(links.filter((link) => link.hasAttribute("aria-current"))).toEqual([current]);
    expect(screen.queryByRole("link", { name: /^Back to/ })).not.toBeInTheDocument();
  },
);

it("moves the side bar's trail to the next document", async () => {
  vi.spyOn(api, "get")
    .mockResolvedValueOnce(detail([PLAN_LINK]))
    .mockResolvedValueOnce(
      detail([text("Plan text")], {
        key: "risk-management-plan",
        title: "Clinical risk management plan",
      }),
    );
  showWithSideBar("/safety-files/demo/documents/overview/");

  const navigation = screen.getByRole("navigation", { name: "Main navigation" });
  await within(navigation).findByRole("link", { name: "Overview" });
  await userEvent.setup().click(screen.getByRole("link", { name: "Read the plan" }));

  expect(
    await within(navigation).findByRole("link", { name: "Clinical risk management plan" }),
  ).toHaveAttribute("aria-current", "page");
  expect(within(navigation).queryByRole("link", { name: "Overview" })).not.toBeInTheDocument();
});

it("keeps deleted text visibly deleted and preserves an initially open details block", async () => {
  vi.spyOn(api, "get").mockResolvedValue(
    detail([
      { type: "element", tag: "del", children: [text("Approved for deployment")] },
      {
        type: "admonition",
        kind: "warning",
        title: "Check before use",
        collapsible: true,
        open: true,
        children: [text("Not approved")],
      },
    ]),
  );
  show();
  expect((await screen.findByText("Approved for deployment")).tagName).toBe("DEL");
  expect(document.querySelector(`.${documentClasses.document} details`)).toHaveAttribute(
    "open",
  );
});

it("does not flatten unsupported response formatting or navigate a dot-segment document link", async () => {
  vi.spyOn(api, "get").mockResolvedValue(
    detail([
      { type: "element", tag: "unrecognised-deletion", children: [text("Disguised approval")] },
      { type: "document", document: "..", children: [text("Invalid destination")] },
    ]),
  );
  show();
  expect(await screen.findByText(/unsupported document formatting/)).toBeInTheDocument();
  expect(screen.queryByText("Disguised approval")).toBeNull();
  expect(screen.getByText(/Invalid destination/).closest("a")).toBeNull();
  expect(screen.getByText(/invalid document identifier/)).toBeInTheDocument();
});

it("removes a previous source view while another document loads", async () => {
  let resolvePlan: (value: SafetyDocumentDetail) => void = () => {};
  vi.spyOn(api, "get")
    .mockResolvedValueOnce(
      detail([], {
        available: false,
        reason: "unsupported-formatting",
        source: "Previous committed source",
        message: "Formatted view unavailable.",
      }),
    )
    .mockImplementationOnce(
      () =>
        new Promise<SafetyDocumentDetail>((resolve) => {
          resolvePlan = resolve;
        }),
    );
  show();
  await screen.findByText("Previous committed source");
  await userEvent.setup().click(screen.getByRole("link", { name: "Go to the plan" }));
  expect(screen.queryByText("Previous committed source")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("Loading the document");
  resolvePlan(
    detail([text("Plan content")], {
      key: "risk-management-plan",
      title: "Clinical risk management plan",
    }),
  );
  expect(await screen.findByText("Plan content")).toBeInTheDocument();
});

/* ------------------------------------------------------------------ */
/*  Editing                                                            */
/* ------------------------------------------------------------------ */

const OPENED_HEAD = "0123456789abcdef0123456789abcdef01234567";

/** The overview, for somebody who may edit it, with the parts the editor opens. */
function editable(overrides: Partial<SafetyDocumentDetail> = {}): SafetyDocumentDetail {
  return {
    ...detail([{ type: "element", tag: "p", children: [text("Fictional overview.")] }]),
    can_edit: true,
    blocks: [...SAMPLE_DOCUMENT_BLOCKS],
    ...overrides,
  };
}

/** Open the editor, and change the draft by deleting the locked HTML part. */
async function editAndChange(): Promise<void> {
  await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));

  const part = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(
      `[data-locked-part="${String(SAMPLE_HTML_PART)}"]`,
    );

    if (!found) throw new Error("The locked part is not drawn");

    return found;
  });

  await userEvent.click(within(part).getByRole("button", { name: "Delete this part" }));
  await userEvent.click(
    within(await screen.findByRole("dialog", { name: "Delete this part?" })).getByRole(
      "button",
      {
        name: "Delete this part",
      },
    ),
  );
  await waitFor(() =>
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull(),
  );
}

it("offers Edit only to somebody who may edit, with parts to edit", async () => {
  vi.spyOn(api, "get").mockResolvedValue(editable({ can_edit: false, blocks: null }));
  show();

  await screen.findByText("Fictional overview.");
  expect(screen.queryByRole("button", { name: "Edit document" })).toBeNull();
});

it("never offers Edit on the hazard log, whatever the response holds", async () => {
  vi.spyOn(api, "get").mockResolvedValue(
    editable({
      document: { ...editable().document, key: "hazard-log", title: "Hazard log" },
      editing_unavailable: "The hazard log is written by Turva from the hazards themselves.",
    }),
  );
  show("/safety-files/demo/documents/hazard-log");

  expect(
    await screen.findByText("The hazard log is written by Turva from the hazards themselves."),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Edit document" })).toBeNull();
});

it("saves against the version that was opened, then shows what Git now holds", async () => {
  vi.spyOn(api, "get").mockResolvedValue(editable());

  const put = vi.spyOn(api, "put").mockResolvedValue(
    editable({
      head_sha: "f".repeat(40),
      document: {
        ...editable().document,
        source_commit: "f".repeat(40),
        version: 4,
        blocks: [{ type: "element", tag: "p", children: [text("The saved overview.")] }],
      },
      last_changed: {
        short_sha: "ffffffff",
        subject: "docs: edit the overview",
        author_name: "Fictional Editor",
        author_email: "editor@example.org",
        committed_at: "2026-12-07T10:00:00Z",
      },
    }),
  );

  show();
  await editAndChange();
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(put).toHaveBeenCalledOnce();

  const [path, body] = put.mock.calls[0] ?? [];

  expect(path).toBe("/safety-files/demo/documents/overview/");
  expect(body).toMatchObject({ expected_head: OPENED_HEAD });
  expect(
    (body as { entries: SaveEntry[] }).entries.map((entry) =>
      "kept" in entry ? entry.kept : "written",
    ),
  ).toEqual([0, 1, 2, 4]);

  expect(await screen.findByText("The saved overview.")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Turva saved version 4");
  expect(detailBeside("Version:")).toHaveTextContent("4");
  expect(detailBeside("Updated by:")).toHaveTextContent("Fictional Editor");
  expect(screen.queryByRole("textbox", { name: "Overview" })).toBeNull();
  expect(screen.getByRole("button", { name: "Edit document" })).toHaveFocus();
});

it("stays in the editor when more was typed during the save, then shows what was saved", async () => {
  vi.spyOn(api, "get").mockResolvedValue(editable());

  let answer: (saved: SafetyDocumentDetail) => void = () => {};
  vi.spyOn(api, "put").mockImplementation(
    () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
  );

  show();
  await editAndChange();
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  // Typed while the save is sent: the text stays editable.
  act(() => {
    const dom = document.querySelector(".ProseMirror");

    if (dom === null || !("editor" in dom) || !(dom.editor instanceof Editor)) {
      throw new Error("No document editor on the page");
    }
    dom.editor.commands.insertContentAt(0, {
      type: "paragraph",
      content: [{ type: "text", text: "Typed during the save." }],
    });
  });
  await act(async () =>
    answer(
      editable({
        head_sha: "f".repeat(40),
        document: {
          ...editable().document,
          source_commit: "f".repeat(40),
          version: 4,
          blocks: [{ type: "element", tag: "p", children: [text("The saved overview.")] }],
        },
      }),
    ),
  );

  expect(await screen.findByText("Saved, but your newest edits are not")).toBeVisible();
  expect(screen.getByText("Typed during the save.")).toBeInTheDocument();
  expect(screen.queryByText("The saved overview.")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await userEvent.click(
    within(await screen.findByRole("dialog", { name: "Discard your changes?" })).getByRole(
      "button",
      { name: "Discard changes" },
    ),
  );

  expect(await screen.findByText("The saved overview.")).toBeVisible();
  expect(detailBeside("Version:")).toHaveTextContent("4");
});

it.each([
  [403, "You no longer have editing rights for this safety file."],
  [422, "Nothing was saved. A part would read differently on the site."],
  [503, "Turva could not complete the save."],
])(
  "keeps the draft after a %s, and never fetches the document into the editor",
  async (status, message) => {
    const get = vi.spyOn(api, "get").mockResolvedValue(editable());

    vi.spyOn(api, "put").mockRejectedValue(new ApiError(status, message));
    show();
    await editAndChange();

    // Loading the page, then Edit asking for the latest version.
    const before = get.mock.calls.length;

    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Overview" })).toBeInTheDocument();
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull();
    expect(before).toBe(2);
    expect(get).toHaveBeenCalledTimes(before);
  },
);

it("puts the error for a failed save directly below the title", async () => {
  vi.spyOn(api, "get").mockResolvedValue(editable());
  vi.spyOn(api, "put").mockRejectedValue(new ApiError(409, "Changed."));
  show();
  await editAndChange();
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  expectDirectlyBelowTitle(await screen.findByRole("alert"));
});

it("says directly below the title that there is nothing to save, when Save is pressed before any change", async () => {
  vi.spyOn(api, "get").mockResolvedValue(editable());
  const put = vi.spyOn(api, "put");
  show();
  await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));
  await userEvent.click(await screen.findByRole("button", { name: "Save" }));

  const nothing = (await screen.findByText("Nothing to save")).closest<HTMLElement>(
    '[role="alert"]',
  );
  if (!nothing) throw new Error("The message is not an alert");
  expect(nothing).toHaveTextContent("You have not changed the document.");
  expect(nothing).toHaveFocus();
  expectDirectlyBelowTitle(nothing);
  expect(put).not.toHaveBeenCalled();
});

it("leaves the editor on Cancel when nothing has changed, showing the document again", async () => {
  vi.spyOn(api, "get").mockResolvedValue(editable());
  show();
  await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));
  await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));

  expect(await screen.findByText("Fictional overview.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Edit document" })).toHaveFocus();
});

it("moves focus into the document as the editor opens", async () => {
  vi.spyOn(api, "get").mockResolvedValue(editable());
  show();
  await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));

  const editor = await screen.findByRole("textbox", { name: "Overview" });

  await waitFor(() => expect(editor).toHaveFocus());
});

describe("review: what the page says after a save", () => {
  it("says nothing needed saving when Turva made no new version", async () => {
    vi.spyOn(api, "get").mockResolvedValue(editable());
    // The same version back: the server committed nothing.
    vi.spyOn(api, "put").mockResolvedValue(editable());
    show();
    await editAndChange();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    const status = await screen.findByRole("status");

    expect(status).toHaveTextContent("Nothing needed saving");
    expect(status).not.toHaveTextContent("Turva saved version");
    // A page message, directly below the title, until the editor opens again.
    expectDirectlyBelowTitle(status);
    expect(within(status).getByRole("button", { name: "Dismiss" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Edit document" }));
    await waitFor(() => expect(screen.queryByText("Nothing needed saving")).toBeNull());
  });

  it("does not name a version that the response does not hold", async () => {
    vi.spyOn(api, "get").mockResolvedValue(editable());
    vi.spyOn(api, "put").mockResolvedValue(
      editable({
        head_sha: "f".repeat(40),
        document: { ...editable().document, source_commit: "f".repeat(40), version: null },
      }),
    );
    show();
    await editAndChange();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    const status = await screen.findByRole("status");

    expect(status).toHaveTextContent("Turva saved the Overview");
    expect(status).not.toHaveTextContent("Unavailable");
  });
});

/* ------------------------------------------------------------------ */
/*  A conflict reopens the editor on the newer version                 */
/* ------------------------------------------------------------------ */

const NEWER_HEAD = "b".repeat(40);
const NEWEST_HEAD = "c".repeat(40);

const OKAFOR: SavedChange = {
  short_sha: "bbbbbbbb",
  subject: "docs: retitle the conclusion",
  author_name: "Joseph Okafor",
  author_email: "j.okafor@example.org",
  committed_at: "2026-12-07T14:20:00Z",
  by_you: false,
};

/** The sample document with its heading changed, as a newer version would hold it. */
function newerVersion(
  head: string,
  heading: string,
  author: SavedChange,
): SafetyDocumentDetail {
  const [first, ...rest] = SAMPLE_DOCUMENT_BLOCKS;

  if (!first) throw new Error("No first block");

  const changed: OpenedBlock = {
    ...first,
    text: heading,
    sha256: `fictional hash of ${heading}`,
    structure: structureOf(heading),
  };

  return editable({
    head_sha: head,
    document: { ...editable().document, source_commit: head },
    blocks: [changed, ...rest],
    changed_since: {
      commits: [author],
      blocks: [0, null, null, null, null],
      deleted: [{ id: 0, commit: 0 }],
      unavailable: null,
    },
  });
}

/** Answer a plain read with the opened version, and a read `?since=` from `answers`. */
function versions(answers: Record<string, SafetyDocumentDetail | Error>) {
  return vi.spyOn(api, "get").mockImplementation((path: string) => {
    const since = /[?]since=([a-f0-9]{40})$/.exec(path)?.[1];

    if (since === undefined) return Promise.resolve(editable());

    const answer = answers[since];

    if (answer instanceof Error) return Promise.reject(answer);
    if (!answer) return Promise.reject(new ApiError(400, "Unknown version."));

    return Promise.resolve(answer);
  });
}

/** The carried-over change, once its view has drawn. */
async function carriedChange(): Promise<HTMLElement> {
  return waitFor(() => {
    const part = document.querySelector<HTMLElement>('[data-carried-change="0"]');

    if (!part || within(part).queryAllByRole("radio").length === 0) {
      throw new Error("No carried-over change");
    }

    return part;
  });
}

function keptOf(body: unknown): (number | string)[] {
  return (body as { entries: SaveEntry[] }).entries.map((entry) =>
    "kept" in entry ? entry.kept : "written",
  );
}

describe("a conflict reopens the editor on the newer version", () => {
  it("asks for the newer version since the one opened, and reopens with the change marked", async () => {
    const get = versions({
      [OPENED_HEAD]: newerVersion(NEWER_HEAD, "## 6. Conclusion", OKAFOR),
    });

    vi.spyOn(api, "put").mockRejectedValueOnce(new ApiError(409, "Changed."));
    show();
    await editAndChange();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    const message = await screen.findByRole("alert");

    expect(message).toHaveTextContent("A newer version was saved while you were editing");
    expect(message).toHaveTextContent(
      "Nothing has been saved yet. Decide each marked part, then save.",
    );
    expectDirectlyBelowTitle(message);
    expect(get).toHaveBeenLastCalledWith(
      `/safety-files/demo/documents/overview/?since=${OPENED_HEAD}`,
      undefined,
    );

    const change = await carriedChange();

    expect(within(change).getByRole("radiogroup")).toHaveAccessibleDescription(
      /check your deletion still fits/,
    );
    expect(
      screen.getByRole("group", { name: /^Changed by Joseph Okafor, / }),
    ).toHaveTextContent("6. Conclusion");
  });

  it("saves nothing while a part is undecided", async () => {
    versions({ [OPENED_HEAD]: newerVersion(NEWER_HEAD, "## 6. Conclusion", OKAFOR) });

    const put = vi.spyOn(api, "put").mockRejectedValueOnce(new ApiError(409, "Changed."));

    show();
    await editAndChange();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await carriedChange();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    // Counted directly below the title, with focus there, and said in the
    // summary; the part shows its own error.
    const problems = (
      await screen.findByText("Please check the highlighted parts")
    ).closest<HTMLElement>('[role="alert"]');
    if (!problems) throw new Error("The count is not an alert");
    expect(problems).toHaveTextContent("1 part needs attention.");
    expect(problems).toHaveFocus();
    expectDirectlyBelowTitle(problems);
    expect(screen.getAllByText("1 part still needs your decision.")).toHaveLength(1);
    expect(screen.getAllByText("Choose which to keep.").length).toBeGreaterThan(0);
    expect(put).toHaveBeenCalledOnce();
  });

  it("checks the next save against the newer version, with its ids", async () => {
    versions({ [OPENED_HEAD]: newerVersion(NEWER_HEAD, "## 6. Conclusion", OKAFOR) });

    const put = vi
      .spyOn(api, "put")
      .mockRejectedValueOnce(new ApiError(409, "Changed."))
      .mockResolvedValueOnce(newerVersion(NEWEST_HEAD, "## 6. Conclusion", OKAFOR));

    show();
    await editAndChange();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.click(
      within(await carriedChange()).getByRole("radio", { name: "Keep your deletion" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(put).toHaveBeenCalledTimes(2));

    const [, body] = put.mock.calls[1] ?? [];

    expect(body).toMatchObject({ expected_head: NEWER_HEAD });
    expect(keptOf(body)).toEqual([0, 1, 2, 4]);
    expect((body as { entries: SaveEntry[] }).entries[0]).toMatchObject({
      hash: "fictional hash of ## 6. Conclusion",
    });
  });

  it("compares again when yet another person saves meanwhile", async () => {
    const patel = { ...OKAFOR, author_name: "Dr Anita Patel", short_sha: "cccccccc" };
    const get = versions({
      [OPENED_HEAD]: newerVersion(NEWER_HEAD, "## 6. Conclusion", OKAFOR),
      [NEWER_HEAD]: newerVersion(NEWEST_HEAD, "## 6. Conclusion and review", patel),
    });

    vi.spyOn(api, "put").mockRejectedValue(new ApiError(409, "Changed."));
    show();
    await editAndChange();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.click(
      within(await carriedChange()).getByRole("radio", { name: "Keep your deletion" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith(
        `/safety-files/demo/documents/overview/?since=${NEWER_HEAD}`,
        undefined,
      ),
    );
    expect(
      await screen.findByRole("group", { name: /^Changed by Dr Anita Patel, / }),
    ).toHaveTextContent("6. Conclusion and review");
    expect(
      within(await carriedChange()).getByRole("radiogroup", {
        description: /check your deletion still fits/,
      }),
    ).toBeInTheDocument();
  });

  it.each([
    [
      "the newer version cannot be fetched",
      new ApiError(503, "Turva is busy."),
      "Turva could not fetch the newer version: Turva is busy.",
    ],
    [
      "since is refused",
      new ApiError(400, "That is not an earlier version of this file."),
      "Turva could not fetch the newer version: That is not an earlier version of this file.",
    ],
    [
      "the newer version cannot be opened for editing",
      { ...newerVersion(NEWER_HEAD, "## 6. Conclusion", OKAFOR), can_edit: false },
      "Turva cannot open the newer version for editing.",
    ],
    [
      "no newer version is found",
      editable({ changed_since: { commits: [], blocks: [], deleted: [], unavailable: null } }),
      "Turva found no newer version than the one you opened.",
    ],
    [
      "Turva cannot say what changed",
      { ...newerVersion(NEWER_HEAD, "## 6. Conclusion", OKAFOR), changed_since: null },
      "Turva could not say what changed since you opened the document.",
    ],
    [
      "the comparison cannot be made",
      {
        ...newerVersion(NEWER_HEAD, "## 6. Conclusion", OKAFOR),
        // Two parts with one id: no comparison can match them.
        blocks: [...SAMPLE_DOCUMENT_BLOCKS, ...SAMPLE_DOCUMENT_BLOCKS],
      },
      "Turva could not compare your changes with the newer version",
    ],
  ])("falls back to the read-only screen when %s, saying why", async (_, answer, reason) => {
    versions({ [OPENED_HEAD]: answer });
    vi.spyOn(api, "put").mockRejectedValueOnce(new ApiError(409, "Changed."));
    show();
    await editAndChange();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("Nothing was saved: this document changed");
    expect(alert).toHaveTextContent(reason);
    expect(within(alert).getByRole("link", { name: /Open the latest version/ })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Overview" })).toHaveAttribute(
      "contenteditable",
      "false",
    );
    // The draft is still on screen: the deleted part stays deleted.
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/*  Edit opens the latest version, and an open editor hears of newer   */
/* ------------------------------------------------------------------ */

/** A newer version, with the save that made it as the document's last change. */
function savedBy(head: string, heading: string, author: SavedChange): SafetyDocumentDetail {
  return { ...newerVersion(head, heading, author), last_changed: author, changed_since: null };
}

/** Answer the page's reads in turn, then the last answer for every read after. */
function reads(...answers: (SafetyDocumentDetail | Error)[]) {
  let next = 0;

  return vi.spyOn(api, "get").mockImplementation(() => {
    const answer = answers[Math.min(next, answers.length - 1)];

    next += 1;
    if (answer instanceof Error) return Promise.reject(answer);
    if (!answer) return Promise.reject(new Error("No answer"));

    return Promise.resolve(answer);
  });
}

describe("Edit opens the latest version", () => {
  it("opens on a version saved since the page loaded, and says who saved it", async () => {
    reads(editable(), savedBy(NEWER_HEAD, "## 6. Conclusion", OKAFOR));

    const put = vi.spyOn(api, "put").mockResolvedValue(editable());

    show();
    await editAndChange();

    const notice = screen.getByRole("status");

    expect(notice).toHaveTextContent("This document changed since you opened this page");
    expect(notice).toHaveTextContent(
      "You are editing the latest version, saved by Joseph Okafor",
    );
    expect(screen.getByRole("textbox", { name: "Overview" })).toHaveTextContent(
      "6. Conclusion",
    );

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(put).toHaveBeenCalledOnce());
    expect(put.mock.calls[0]?.[1]).toMatchObject({ expected_head: NEWER_HEAD });
  });

  it("says you saved it, not your own name, when the newer version was your own save", async () => {
    const yours = { ...OKAFOR, author_name: "Dr Anita Patel", by_you: true };
    const newer = savedBy(NEWER_HEAD, "## 6. Conclusion", {
      ...OKAFOR,
      author_name: "Dr Anita Patel",
    });

    reads(editable(), newer, {
      ...newer,
      changed_since: {
        commits: [yours],
        blocks: null,
        deleted: null,
        unavailable: "Fictional.",
      },
    });
    show();
    await editAndChange();

    expect(screen.getByRole("status")).toHaveTextContent(
      "You are editing the latest version, saved by you",
    );
    expect(screen.queryByText(/Dr Anita Patel/)).toBeNull();
  });

  it("opens quietly on the file's newer version when only another part of the file changed", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue(editable());

    reads(
      editable(),
      editable({
        head_sha: NEWER_HEAD,
        document: { ...editable().document, source_commit: NEWER_HEAD },
      }),
    );
    show();
    await editAndChange();

    expect(screen.queryByText("This document changed since you opened this page")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(put).toHaveBeenCalledOnce());
    expect(put.mock.calls[0]?.[1]).toMatchObject({ expected_head: NEWER_HEAD });
  });

  it("opens nothing when it cannot check, and says so directly below the title", async () => {
    reads(editable(), new ApiError(503, "Turva is busy."));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("The editor did not open");
    expect(alert).toHaveTextContent(
      "Turva could not check for a newer version, so the editor did not open: Turva is busy. Try again.",
    );
    expectDirectlyBelowTitle(alert);
    // A page message: a failure takes focus, and the person closes it.
    expect(alert).toHaveFocus();
    expect(screen.queryByRole("textbox", { name: "Overview" })).toBeNull();
    expect(screen.getByRole("button", { name: "Edit document" })).toBeInTheDocument();
    await userEvent.click(within(alert).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("The editor did not open")).toBeNull();
  });

  it("opens nothing when editing rights went since the page loaded", async () => {
    reads(editable(), editable({ can_edit: false, blocks: null }));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You can no longer edit this document.",
    );
    expect(screen.queryByRole("textbox", { name: "Overview" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit document" })).toBeNull();
  });

  it("asks once when Edit is pressed twice", async () => {
    let answer: (value: SafetyDocumentDetail) => void = () => undefined;
    const get = vi
      .spyOn(api, "get")
      .mockResolvedValueOnce(editable())
      .mockImplementationOnce(
        () => new Promise<SafetyDocumentDetail>((resolve) => (answer = resolve)),
      );

    show();

    const edit = await screen.findByRole("button", { name: "Edit document" });

    edit.click();
    edit.click();
    answer(editable());

    expect(await screen.findByRole("textbox", { name: "Overview" })).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });
});

/**
 * The page's notice of a newer save. It is one of two status messages: the
 * other is the line beside Save.
 */
async function newerNotice(): Promise<HTMLElement> {
  const notice = await screen.findByTestId("form-status");

  expect(notice).toHaveAttribute("role", "status");

  return notice;
}

describe("an open editor hears of a newer version", () => {
  it("says so when the person comes back to the tab, and leaves the draft alone", async () => {
    const get = reads(editable(), editable());
    const put = vi.spyOn(api, "put").mockResolvedValue(editable());

    show();
    await editAndChange();
    get.mockResolvedValue(savedBy(NEWER_HEAD, "## Only in the newer version", OKAFOR));
    window.dispatchEvent(new Event("focus"));

    const notice = await newerNotice();

    expect(notice).toHaveTextContent("A newer version was saved while you are editing");
    expect(notice).toHaveTextContent("Joseph Okafor saved the Overview on");
    expect(notice).toHaveTextContent("none of theirs have been put into them");
    expect(
      within(notice).getByRole("link", { name: /Open the latest version/ }),
    ).toHaveAttribute("href", "/safety-files/demo/documents/overview");
    const line = screen.getByText(
      "A newer version has been saved. When you save, Turva shows you each difference to decide.",
    );

    expect(line).toBeVisible();
    // Announced as it appears, without moving focus.
    expect(line.closest('[role="status"]')).not.toBeNull();

    // The draft is as the person left it, and still checked against the version opened.
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull();
    expect(screen.getByRole("textbox", { name: "Overview" })).not.toHaveTextContent(
      "Only in the newer version",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(put).toHaveBeenCalledOnce());
    expect(put.mock.calls[0]?.[1]).toMatchObject({ expected_head: OPENED_HEAD });
  });

  it("asks again every minute while the editor is open", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const get = reads(editable(), editable());

      show();
      await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));
      await screen.findByRole("textbox", { name: "Overview" });
      get.mockResolvedValue(savedBy(NEWER_HEAD, "## 6. Conclusion", OKAFOR));

      vi.advanceTimersByTime(59_000);
      expect(get).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(1_000);
      expect(get).toHaveBeenCalledTimes(3);
      expect(await newerNotice()).toHaveTextContent(
        "A newer version was saved while you are editing",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays dismissed for the same save, keeps the line beside Save, and speaks again for the next save", async () => {
    const get = reads(editable(), editable());

    show();
    await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));
    await screen.findByRole("textbox", { name: "Overview" });
    get.mockResolvedValue(savedBy(NEWER_HEAD, "## Only in the newer version", OKAFOR));
    window.dispatchEvent(new Event("focus"));

    const notice = await newerNotice();

    await userEvent.click(within(notice).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText("A newer version was saved while you are editing")).toBeNull();

    // The next check finds the same save: the notice stays gone, the line stays.
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(4));
    expect(screen.queryByText("A newer version was saved while you are editing")).toBeNull();
    expect(
      screen.getByText(
        "A newer version has been saved. When you save, Turva shows you each difference to decide.",
      ),
    ).toBeVisible();

    // Another save after that one is news again.
    get.mockResolvedValue(
      savedBy(NEWEST_HEAD, "## Newer still", {
        ...OKAFOR,
        short_sha: "cccccccc",
        committed_at: "2026-12-07T15:05:00Z",
      }),
    );
    window.dispatchEvent(new Event("focus"));
    expect(await newerNotice()).toHaveTextContent(
      "A newer version was saved while you are editing",
    );
  });

  it("says nothing when only another part of the file changed", async () => {
    const get = reads(editable(), editable());

    show();
    await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));
    await screen.findByRole("textbox", { name: "Overview" });
    get.mockResolvedValue(editable({ head_sha: NEWER_HEAD }));
    window.dispatchEvent(new Event("focus"));

    await waitFor(() => expect(get).toHaveBeenCalledTimes(3));
    expect(screen.queryByText("A newer version was saved while you are editing")).toBeNull();
  });

  it("stops asking once the editor closes", async () => {
    const get = reads(editable(), editable());

    show();
    await userEvent.click(await screen.findByRole("button", { name: "Edit document" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await screen.findByText("Fictional overview.");
    window.dispatchEvent(new Event("focus"));

    expect(get).toHaveBeenCalledTimes(2);
  });
});

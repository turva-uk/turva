import { MantineProvider } from "@mantine/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { ExtractionSummary, SupplierSourceDetail, SupplierSourceList } from "../api/types";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { PageMessageProvider } from "../components/page-message";
import { PageHeader } from "../components/typography";
import { NEWER_EDITS_NOT_SAVED, SAVE_IN_PROGRESS_MESSAGE } from "../components/warnings";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import {
  SAMPLE_EXTRACTION,
  SAMPLE_FILE,
  SAMPLE_HEAD,
  SAMPLE_SOURCE,
  SAMPLE_SOURCE_HISTORY,
  WITHDRAWN_SOURCE,
} from "../test/safetyFile";
import {
  SupplierSourcePage,
  SupplierSourcesPage,
  SupplierSourceUploadPage,
} from "./SupplierSourcePages";

afterEach(() => vi.restoreAllMocks());

const LIST: SupplierSourceList = {
  safety_file: SAMPLE_FILE,
  can_edit: true,
  can_upload: true,
  sources: [SAMPLE_SOURCE, WITHDRAWN_SOURCE],
  head_sha: SAMPLE_HEAD,
};

const DETAIL: SupplierSourceDetail = {
  safety_file: SAMPLE_FILE,
  can_edit: true,
  source: SAMPLE_SOURCE,
  history: SAMPLE_SOURCE_HISTORY,
  extractions: [],
  review: { extraction: null, outstanding: [], complete: false },
  head_sha: SAMPLE_HEAD,
};

// The upload page's title leads with the safety file's name.
const UPLOAD_HEADING = "BP@Home remote blood pressure monitoring: Upload a supplier document";

const WORD = new File(["PK"], "EXR CSCR v3.1 FINAL.docx", {
  type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
});

/**
 * Open `path` in a data router, as the app does: the upload page's leave
 * guard blocks links only in one. `from` is a page opened before it, for
 * the back button to return to.
 */
function show(path: string, from?: string) {
  const router = createMemoryRouter(
    [
      {
        element: (
          <NavSublinkProvider>
            <SideNav onSignOut={() => undefined} />
            {/* MainLayout holds the page messages in the app. */}
            <PageMessageProvider>
              <Outlet />
            </PageMessageProvider>
          </NavSublinkProvider>
        ),
        children: [
          { path: "/safety-files/:slug/sources/new", element: <SupplierSourceUploadPage /> },
          { path: "/safety-files/:slug/sources/:sourceId", element: <SupplierSourcePage /> },
          { path: "/safety-files/:slug/sources", element: <SupplierSourcesPage /> },
          {
            path: "/safety-files/:slug/sources/:sourceId/read",
            element: <PageHeader title="Reading the hazard table" />,
          },
          { path: "/safety-files/:slug", element: <h1>The safety file</h1> },
          { path: "*", element: <p>Opened {"page"}</p> },
        ],
      },
    ],
    from ? { initialEntries: [from, path], initialIndex: 1 } : { initialEntries: [path] },
  );

  render(
    <MantineProvider>
      <RouterProvider router={router} />
    </MantineProvider>,
  );

  return router;
}

function trail(): [string | null, string | null][] {
  const navigation = screen.getByRole("navigation", { name: "Main navigation" });
  return within(navigation)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("href")?.startsWith("/safety-files"))
    .map((link) => [link.textContent, link.getAttribute("href")]);
}

it("lists the file's supplier documents, naming a missing original", async () => {
  vi.spyOn(api, "get").mockResolvedValue(LIST);
  show("/safety-files/bp-at-home/sources");

  expect(await screen.findAllByText("ExampleRecord clinical safety case report")).toHaveLength(
    2,
  );
  expect(screen.getByText("SRC-002")).toBeInTheDocument();
  // The numbering is spelled out once, where the numbers first appear.
  expect(screen.getByText(/numbered SRC-001 onwards, SRC for source\./)).toBeInTheDocument();
  expect(screen.getAllByText("Not available").length).toBeGreaterThan(0);
  expect(
    screen.getByRole("button", { name: "Upload a supplier document" }),
  ).toBeInTheDocument();
  expect(trail()).toEqual([
    ["Safety files", "/safety-files"],
    [SAMPLE_FILE.name, "/safety-files/bp-at-home"],
    ["Supplier documents", "/safety-files/bp-at-home/sources"],
  ]);
});

it("offers no upload to someone who may only read the file", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ ...LIST, can_edit: false, can_upload: false });
  show("/safety-files/bp-at-home/sources");

  await screen.findByText("Supplier documents", { selector: "h1" });
  expect(screen.queryByRole("button", { name: "Upload a supplier document" })).toBeNull();
});

it("sends a team member on to the upload form while there are no documents", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ ...LIST, sources: [] });
  show("/safety-files/bp-at-home/sources");

  expect(await screen.findByText(UPLOAD_HEADING, { selector: "h1" })).toBeInTheDocument();
  expect(screen.queryByText("No supplier documents yet.")).toBeNull();
});

it("shows someone outside the team the empty list, with nothing to press", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    ...LIST,
    can_edit: false,
    can_upload: false,
    sources: [],
  });
  show("/safety-files/bp-at-home/sources");

  expect(await screen.findByText("No supplier documents yet.")).toBeInTheDocument();
  expect(screen.getByText("Supplier documents", { selector: "h1" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Upload a supplier document" })).toBeNull();
});

it("offers no upload on a file without a team, which would refuse it", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ ...LIST, can_upload: false, sources: [] });
  show("/safety-files/bp-at-home/sources");

  expect(await screen.findByText("No supplier documents yet.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Upload a supplier document" })).toBeNull();
});

it("says a file without a team must be adopted before an upload", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ ...LIST, can_upload: false, sources: [] });
  show("/safety-files/bp-at-home/sources/new");

  expect(await screen.findByText("No clinical safety team yet")).toBeInTheDocument();
  expect(screen.getByText(UPLOAD_HEADING, { selector: "h1" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
});

it("cancels back to the safety file while it has no documents", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ ...LIST, sources: [] });
  show("/safety-files/bp-at-home/sources/new");
  await screen.findByText(UPLOAD_HEADING, { selector: "h1" });

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(await screen.findByText("The safety file", { selector: "h1" })).toBeInTheDocument();
});

it("cancels back to the list once the file has documents", async () => {
  vi.spyOn(api, "get").mockResolvedValue(LIST);
  show("/safety-files/bp-at-home/sources/new");
  await screen.findByText(UPLOAD_HEADING, { selector: "h1" });

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(await screen.findByText("Supplier documents", { selector: "h1" })).toBeInTheDocument();
});

it("shows one document three deep in the side bar, with its download", async () => {
  vi.spyOn(api, "get").mockResolvedValue(DETAIL);
  show("/safety-files/bp-at-home/sources/SRC-001");

  await screen.findByText(/Not verified by Turva/);
  expect(screen.getByRole("button", { name: "Download the original" })).toBeInTheDocument();
  expect(trail()).toEqual([
    ["Safety files", "/safety-files"],
    [SAMPLE_FILE.name, "/safety-files/bp-at-home"],
    ["Supplier documents", "/safety-files/bp-at-home/sources"],
    ["SRC-001", "/safety-files/bp-at-home/sources/SRC-001"],
  ]);
});

it("downloads the original at the version the page opened", async () => {
  vi.spyOn(api, "get").mockResolvedValue(DETAIL);
  const download = vi.spyOn(api, "download").mockResolvedValue(new Blob(["PK"]));
  URL.createObjectURL = vi.fn(() => "blob:fictional");
  URL.revokeObjectURL = vi.fn();
  show("/safety-files/bp-at-home/sources/SRC-001");

  await userEvent.click(await screen.findByRole("button", { name: "Download the original" }));

  await waitFor(() => expect(download).toHaveBeenCalledOnce());
  expect(download.mock.calls[0]?.[0]).toBe(
    `/safety-files/bp-at-home/sources/SRC-001/original/?version=${SAMPLE_HEAD}`,
  );
});

it("says a failed download directly below the title", async () => {
  vi.spyOn(api, "get").mockResolvedValue(DETAIL);
  vi.spyOn(api, "download").mockRejectedValue(
    new ApiError(
      503,
      "Turva could not find this supplier's original whole in the safety file.",
    ),
  );
  show("/safety-files/bp-at-home/sources/SRC-001");

  await userEvent.click(await screen.findByRole("button", { name: "Download the original" }));

  const status = await screen.findByText("Could not download the original");
  expectDirectlyBelowTitle(status);
  // A failure takes focus, and its reason is said again in red by the button.
  const alert = screen.getByRole("alert");
  expect(alert).toHaveFocus();
  expect(
    screen.getAllByText(
      "Turva could not find this supplier's original whole in the safety file.",
    ),
  ).toHaveLength(2);

  // Another try takes the last try's failure away, rather than stacking a second.
  await userEvent.click(screen.getByRole("button", { name: "Download the original" }));
  await waitFor(() =>
    expect(screen.getAllByText("Could not download the original")).toHaveLength(1),
  );
});

async function fillIn() {
  await screen.findByText(UPLOAD_HEADING, { selector: "h1" });
  await userEvent.type(screen.getByLabelText(/Document title/), "ExampleRecord safety case");
  await userEvent.type(
    screen.getByRole("textbox", { name: /^Supplier$/ }),
    "Example Supplier Ltd",
  );
  await userEvent.click(screen.getByLabelText("This document holds no patient data"));
  const input = document.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) throw new Error("No file input");
  Object.defineProperty(input, "files", { value: [WORD] });
  fireEvent.change(input);
  await screen.findByText("Chosen: EXR CSCR v3.1 FINAL.docx");
}

it("uploads with the version the list opened, then opens the reading", async () => {
  vi.spyOn(api, "get").mockResolvedValueOnce(LIST).mockResolvedValue(DETAIL);
  const upload = vi
    .spyOn(api, "upload")
    .mockResolvedValue({ source: SAMPLE_SOURCE, head_sha: "b".repeat(40) });
  show("/safety-files/bp-at-home/sources/new");
  await fillIn();

  await userEvent.click(screen.getByRole("button", { name: "Upload" }));

  await waitFor(() => expect(upload).toHaveBeenCalledOnce());
  const form = upload.mock.calls[0]?.[1];
  expect(form?.get("expected_head")).toBe(SAMPLE_HEAD);
  expect(form?.get("no_patient_data")).toBe("true");
  expect(form?.get("file")).toBe(WORD);
  // Straight on to reading its hazard table, which saves nothing until the
  // CSO confirms which column is which
  expect(
    await screen.findByText("Reading the hazard table", { selector: "h1" }),
  ).toBeInTheDocument();
  // Saying, directly below the reading's title, that the document is stored.
  const uploaded = (await screen.findByText("Document uploaded")).closest<HTMLElement>(
    '[role="status"]',
  );
  if (!uploaded) throw new Error("The uploaded message is not a status message");
  expect(uploaded).toHaveTextContent(`${SAMPLE_SOURCE.id} is stored in the safety file.`);
  expectDirectlyBelowTitle(uploaded);
});

it("says a refused file directly below the title, and keeps the entries", async () => {
  vi.spyOn(api, "get").mockResolvedValue(LIST);
  vi.spyOn(api, "upload").mockRejectedValue(
    new ApiError(
      400,
      "This is an old Word document (.doc), even if its name ends in .docx. Nothing was written.",
      {
        file: [
          "This is an old Word document (.doc), even if its name ends in .docx. Nothing was written.",
        ],
        refused_because: ["legacy-format"],
      },
    ),
  );
  show("/safety-files/bp-at-home/sources/new");
  await fillIn();

  await userEvent.click(screen.getByRole("button", { name: "Upload" }));

  const status = await screen.findByText("Document not uploaded");
  expectDirectlyBelowTitle(status);
  expect(screen.getByLabelText(/Document title/)).toHaveValue("ExampleRecord safety case");
});

it("says directly below the title how many fields need attention, on every press of Upload", async () => {
  vi.spyOn(api, "get").mockResolvedValue(LIST);
  const upload = vi.spyOn(api, "upload");
  show("/safety-files/bp-at-home/sources/new");
  const button = await screen.findByRole("button", { name: "Upload" });
  await userEvent.type(screen.getByLabelText(/Document title/), "ExampleRecord safety case");

  await userEvent.click(button);

  const problems = (
    await screen.findByText("Please check the highlighted fields")
  ).closest<HTMLElement>('[role="alert"]');
  if (!problems) throw new Error("The count is not an alert");
  // The supplier, the document and the confirmation.
  expect(problems).toHaveTextContent("3 fields need attention.");
  expect(problems).toHaveFocus();
  expectDirectlyBelowTitle(problems);

  // A second press, with the message still showing, moves focus back to it.
  button.focus();
  await userEvent.click(button);
  await waitFor(() =>
    expect(
      screen.getByText("Please check the highlighted fields").closest('[role="alert"]'),
    ).toHaveFocus(),
  );
  expect(upload).not.toHaveBeenCalled();
});

it("offers to keep a second copy when another states the same version", async () => {
  vi.spyOn(api, "get").mockResolvedValueOnce(LIST).mockResolvedValue(DETAIL);
  const upload = vi
    .spyOn(api, "upload")
    .mockRejectedValueOnce(
      new ApiError(409, "SRC-001 already states this supplier reference and version.", {
        confirm_clash: ["SRC-001 already states this supplier reference and version."],
        existing: ["SRC-001"],
      }),
    )
    .mockResolvedValue({ source: { ...SAMPLE_SOURCE, id: "SRC-003" }, head_sha: SAMPLE_HEAD });
  show("/safety-files/bp-at-home/sources/new");
  await fillIn();

  await userEvent.click(screen.getByRole("button", { name: "Upload" }));
  await userEvent.click(await screen.findByLabelText("Keep it beside SRC-001"));
  await userEvent.click(screen.getByRole("button", { name: "Upload" }));

  await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
  expect(upload.mock.calls[1]?.[1].get("confirm_clash")).toBe("true");
});

it("tells someone who may only read the file that they cannot upload", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ ...LIST, can_edit: false, can_upload: false });
  show("/safety-files/bp-at-home/sources/new");

  expect(await screen.findByText("Read-only safety file")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
});

it("lists the document's readings, and opens one", async () => {
  const { id, extractor, column_map, counts } = SAMPLE_EXTRACTION;
  const summary: ExtractionSummary = { id, extractor, column_map, counts };
  vi.spyOn(api, "get").mockResolvedValue({ ...DETAIL, extractions: [summary] });
  show("/safety-files/bp-at-home/sources/SRC-001");

  const readings = await screen.findByRole("table", { name: "Extractions of this document" });
  const row = within(readings).getByRole("row", { name: /EXT-001/ });
  // The numbering is spelled out once, above the readings.
  expect(screen.getByText(/Each extraction is numbered EXT-001 onwards\./)).toBeInTheDocument();
  expect(row).toHaveTextContent("Turva's Word table reader, version 1");
  expect(row).toHaveTextContent(/3\s*2\s*1/);

  await userEvent.click(within(row).getByText("EXT-001"));
  expect(await screen.findByText("Opened page")).toBeInTheDocument();
});

it("never asks for the supplier's whole document, which only the reading pages show", async () => {
  const { id, extractor, column_map, counts } = SAMPLE_EXTRACTION;
  const summary: ExtractionSummary = { id, extractor, column_map, counts };
  const get = vi.spyOn(api, "get").mockResolvedValue({ ...DETAIL, extractions: [summary] });
  show("/safety-files/bp-at-home/sources/SRC-001");

  expect(
    await screen.findByRole("table", { name: "Extractions of this document" }),
  ).toBeVisible();
  expect(get.mock.calls.filter(([path]) => path.includes("/document/"))).toEqual([]);
  expect(screen.queryByRole("region", { name: "Supplier's documentation" })).toBeNull();
});

it("offers the team a first reading as a card, not an empty table", async () => {
  vi.spyOn(api, "get").mockResolvedValue(DETAIL);
  show("/safety-files/bp-at-home/sources/SRC-001");

  const read = await screen.findByRole("button", { name: "Review the hazard extraction" });
  const card = read.closest<HTMLElement>(".mantine-Card-root");
  expect(card).not.toBeNull();
  expect(
    within(card as HTMLElement).getByText(/Nothing enters the hazard log/),
  ).toBeInTheDocument();
  expect(screen.queryByRole("table", { name: "Extractions of this document" })).toBeNull();

  await userEvent.click(read);
  expect(
    await screen.findByText("Reading the hazard table", { selector: "h1" }),
  ).toBeInTheDocument();
});

it("offers a further reading as a labelled button, saying when to read again", async () => {
  const { id, extractor, column_map, counts } = SAMPLE_EXTRACTION;
  vi.spyOn(api, "get").mockResolvedValue({
    ...DETAIL,
    extractions: [{ id, extractor, column_map, counts }],
    // Nothing decided yet: every item of the reading is outstanding
    review: { extraction: id, outstanding: ["C-001", "C-002", "U-001"], complete: false },
  });
  show("/safety-files/bp-at-home/sources/SRC-001");

  await screen.findByRole("table", { name: "Extractions of this document" });
  expect(screen.queryByRole("button", { name: "Review the hazard extraction" })).toBeNull();
  expect(
    screen.getByText(/Extract it again only if the column choices were wrong/),
  ).toBeInTheDocument();

  // With no decisions to lose track of, it goes straight to the reading
  await userEvent.click(screen.getByRole("button", { name: "Extract it again" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(
    await screen.findByText("Reading the hazard table", { selector: "h1" }),
  ).toBeInTheDocument();
});

it.each([
  ["part of the latest reading is decided", ["C-002"], false],
  ["the latest reading is fully decided", [], true],
])("asks before reading again when %s", async (_when, outstanding, complete) => {
  const { id, extractor, column_map, counts } = SAMPLE_EXTRACTION;
  vi.spyOn(api, "get").mockResolvedValue({
    ...DETAIL,
    extractions: [{ id, extractor, column_map, counts }],
    review: { extraction: id, outstanding, complete },
  });
  show("/safety-files/bp-at-home/sources/SRC-001");

  const again = await screen.findByRole("button", { name: "Extract it again" });
  await userEvent.click(again);

  const dialog = await screen.findByRole("dialog", {
    name: "Extract from this document again?",
  });
  expect(dialog).toHaveTextContent("Your decisions on EXT-001 stay as they are.");
  expect(dialog).toHaveTextContent(/a hazard you have already added could be added twice/);

  // Keeping the reading leaves the page as it was
  await userEvent.click(within(dialog).getByRole("button", { name: "Keep this extraction" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByText("Reading the hazard table", { selector: "h1" })).toBeNull();

  // Going ahead opens the reading page, which saves nothing until recorded
  await userEvent.click(again);
  const asked = await screen.findByRole("dialog", {
    name: "Extract from this document again?",
  });
  await userEvent.click(within(asked).getByRole("button", { name: "Extract it again" }));
  expect(
    await screen.findByText("Reading the hazard table", { selector: "h1" }),
  ).toBeInTheDocument();
});

it("asks before reading again when an earlier reading may hold decisions", async () => {
  // Found in review: the page knows only how the latest reading's review
  // stands, so with an earlier reading there may be hazards already added
  // from it. It asks rather than assume there are none.
  const { id, extractor, column_map, counts } = SAMPLE_EXTRACTION;
  vi.spyOn(api, "get").mockResolvedValue({
    ...DETAIL,
    extractions: [
      { id, extractor, column_map, counts },
      { id: "EXT-002", extractor, column_map, counts },
    ],
    review: {
      extraction: "EXT-002",
      outstanding: ["C-001", "C-002", "U-001"],
      complete: false,
    },
  });
  show("/safety-files/bp-at-home/sources/SRC-001");

  await userEvent.click(await screen.findByRole("button", { name: "Extract it again" }));

  const dialog = await screen.findByRole("dialog", {
    name: "Extract from this document again?",
  });
  expect(dialog).toHaveTextContent(
    "Your decisions on its earlier extractions stay as they are.",
  );
});

it.each([
  ["someone who may only read the file", { ...DETAIL, can_edit: false }],
  ["a withdrawn document", { ...DETAIL, source: WITHDRAWN_SOURCE }],
  [
    "a document whose original is missing",
    { ...DETAIL, source: { ...SAMPLE_SOURCE, original_available: false } },
  ],
])("offers no reading to %s", async (_who, detail) => {
  vi.spyOn(api, "get").mockResolvedValue(detail);
  show("/safety-files/bp-at-home/sources/SRC-001");

  await screen.findByText("Nothing has been extracted from this document yet.");
  expect(screen.queryByRole("button", { name: "Review the hazard extraction" })).toBeNull();
});

it.each([
  ["withdrawn", { ...DETAIL, source: WITHDRAWN_SOURCE }, "This document was withdrawn"],
  [
    "missing its original",
    { ...DETAIL, source: { ...SAMPLE_SOURCE, original_available: false } },
    "The original is not available",
  ],
])("says a document is %s directly under the title", async (_state, detail, title) => {
  vi.spyOn(api, "get").mockResolvedValue(detail);
  show("/safety-files/bp-at-home/sources/SRC-001");

  expectDirectlyBelowTitle(await screen.findByText(title));
});

it("uploads once, however quickly the form is sent twice", async () => {
  // Found in the Phase 9 review, beside the same fault on the reading page.
  vi.spyOn(api, "get").mockResolvedValueOnce(LIST).mockResolvedValue(DETAIL);
  const upload = vi
    .spyOn(api, "upload")
    .mockResolvedValue({ source: SAMPLE_SOURCE, head_sha: "b".repeat(40) });
  show("/safety-files/bp-at-home/sources/new");
  await fillIn();
  const button = screen.getByRole("button", { name: "Upload" });

  // Both presses land before the page re-renders with the form saving.
  act(() => {
    button.click();
    button.click();
  });

  await screen.findByText("Reading the hazard table", { selector: "h1" });
  expect(upload).toHaveBeenCalledOnce();
});

it("says where review of the latest reading stands", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    ...DETAIL,
    review: { extraction: "EXT-001", outstanding: ["C-002"], complete: false },
  });
  show("/safety-files/bp-at-home/sources/SRC-001");

  expect(
    await screen.findByText("Review of EXT-001: 1 of its items still to decide."),
  ).toBeInTheDocument();
});

describe("leaving the upload with unsaved work (TH-013)", () => {
  const NEW = "/safety-files/bp-at-home/sources/new";

  function fileLink(): HTMLElement {
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    return within(navigation).getByRole("link", { name: SAMPLE_FILE.name });
  }

  /** An upload that answers only when the test says. */
  function heldUpload() {
    let answer = () => {};
    const upload = vi.spyOn(api, "upload").mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ source: SAMPLE_SOURCE, head_sha: "b".repeat(40) });
        }),
    );

    return { upload, answer: () => answer() };
  }

  it("leaves at once when nothing was entered", async () => {
    vi.spyOn(api, "get").mockResolvedValue(LIST);
    const router = show(NEW);

    await screen.findByText(UPLOAD_HEADING, { selector: "h1" });
    await userEvent.click(fileLink());

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/safety-files/bp-at-home"),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks before a link leaves entered details, and Stay keeps them", async () => {
    vi.spyOn(api, "get").mockResolvedValue(LIST);
    show(NEW);
    await screen.findByText(UPLOAD_HEADING, { selector: "h1" });
    const title = screen.getByLabelText(/Document title/);

    await userEvent.type(title, "ExampleRecord safety case");
    await userEvent.click(fileLink());
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Leave this page?" })).getByRole(
        "button",
        { name: "Stay" },
      ),
    );

    expect(title).toHaveValue("ExampleRecord safety case");
  });

  it("asks before the back button leaves a chosen file", async () => {
    vi.spyOn(api, "get").mockResolvedValue(LIST);
    const router = show(NEW, "/safety-files/bp-at-home/sources");

    await fillIn();
    await act(() => router.navigate(-1));

    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(NEW);
  });

  it("asks before Cancel throws entered details away", async () => {
    vi.spyOn(api, "get").mockResolvedValue(LIST);
    const router = show(NEW);

    await fillIn();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Discard your changes?" })).getByRole(
        "button",
        { name: "Discard changes" },
      ),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/safety-files/bp-at-home/sources"),
    );
    expect(screen.queryByRole("dialog", { name: "Leave this page?" })).toBeNull();
  });

  it("asks the browser to warn on a reload once something is entered", async () => {
    vi.spyOn(api, "get").mockResolvedValue(LIST);
    show(NEW);
    await screen.findByText(UPLOAD_HEADING, { selector: "h1" });
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });

      window.dispatchEvent(event);

      return event.defaultPrevented;
    };

    expect(unload()).toBe(false);
    await userEvent.type(screen.getByLabelText(/Document title/), "x");
    expect(unload()).toBe(true);
  });

  it("says an upload is still being sent when a link is followed during it", async () => {
    vi.spyOn(api, "get").mockResolvedValue(LIST);
    heldUpload();
    show(NEW);

    await fillIn();
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    await userEvent.click(fileLink());

    expect(await screen.findByText(SAVE_IN_PROGRESS_MESSAGE)).toBeInTheDocument();
  });

  it("stays after an upload that answers once more was changed, keeping the newer details", async () => {
    vi.spyOn(api, "get").mockResolvedValue(LIST);
    const held = heldUpload();
    const router = show(NEW);

    await fillIn();
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    await waitFor(() => expect(held.upload).toHaveBeenCalledOnce());
    const version = screen.getByLabelText(/^Version/);
    await userEvent.type(version, "3.2");
    await act(async () => held.answer());

    const message = await screen.findByText(NEWER_EDITS_NOT_SAVED);

    expectDirectlyBelowTitle(
      message.closest<HTMLElement>("[data-testid=form-status]") ?? message,
    );
    expect(router.state.location.pathname).toBe(NEW);
    expect(version).toHaveValue("3.2");
    expect(screen.getByRole("link", { name: /Open the uploaded document/ })).toHaveAttribute(
      "href",
      `/safety-files/bp-at-home/sources/${SAMPLE_SOURCE.id}`,
    );
    // Never uploaded twice from the same draft.
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(held.upload).toHaveBeenCalledOnce();
  });
});

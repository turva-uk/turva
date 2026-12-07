import { MantineProvider } from "@mantine/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { ExtractionSummary, SupplierSourceDetail, SupplierSourceList } from "../api/types";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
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

const WORD = new File(["PK"], "EXR CSCR v3.1 FINAL.docx", {
  type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
});

function show(path: string) {
  render(
    <MantineProvider>
      <MemoryRouter initialEntries={[path]}>
        <NavSublinkProvider>
          <SideNav onSignOut={() => undefined} />
          <Routes>
            <Route
              path="/safety-files/:slug/sources/new"
              element={<SupplierSourceUploadPage />}
            />
            <Route
              path="/safety-files/:slug/sources/:sourceId"
              element={<SupplierSourcePage />}
            />
            <Route path="/safety-files/:slug/sources" element={<SupplierSourcesPage />} />
            <Route
              path="/safety-files/:slug/sources/:sourceId/read"
              element={<h1>Reading the hazard table</h1>}
            />
            <Route path="/safety-files/:slug" element={<h1>The safety file</h1>} />
            <Route path="*" element={<p>Opened {"page"}</p>} />
          </Routes>
        </NavSublinkProvider>
      </MemoryRouter>
    </MantineProvider>,
  );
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

  expect(
    await screen.findByText("Upload a supplier document", { selector: "h1" }),
  ).toBeInTheDocument();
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

  expect(await screen.findByText("No file team yet")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Upload" })).toBeNull();
});

it("cancels back to the safety file while it has no documents", async () => {
  vi.spyOn(api, "get").mockResolvedValue({ ...LIST, sources: [] });
  show("/safety-files/bp-at-home/sources/new");
  await screen.findByText("Upload a supplier document", { selector: "h1" });

  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(await screen.findByText("The safety file", { selector: "h1" })).toBeInTheDocument();
});

it("cancels back to the list once the file has documents", async () => {
  vi.spyOn(api, "get").mockResolvedValue(LIST);
  show("/safety-files/bp-at-home/sources/new");
  await screen.findByText("Upload a supplier document", { selector: "h1" });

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
      "Turva could not find this supplier's original whole in the original store.",
    ),
  );
  show("/safety-files/bp-at-home/sources/SRC-001");

  await userEvent.click(await screen.findByRole("button", { name: "Download the original" }));

  const status = await screen.findByText("Could not download the original");
  expectDirectlyBelowTitle(status);
});

async function fillIn() {
  await screen.findByText("Upload a supplier document", { selector: "h1" });
  await userEvent.type(screen.getByLabelText(/Document title/), "ExampleRecord safety case");
  await userEvent.type(
    screen.getByRole("textbox", { name: /^Supplier$/ }),
    "Example Supplier Ltd",
  );
  await userEvent.type(screen.getByLabelText(/Why it is in this file/), "For the release.");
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
});

it("says a refused file directly below the title, and keeps the entries", async () => {
  vi.spyOn(api, "get").mockResolvedValue(LIST);
  vi.spyOn(api, "upload").mockRejectedValue(
    new ApiError(400, "The document is in the old Word format (.doc). Nothing was written.", {
      file: ["The document is in the old Word format (.doc). Nothing was written."],
      refused_because: ["legacy-format"],
    }),
  );
  show("/safety-files/bp-at-home/sources/new");
  await fillIn();

  await userEvent.click(screen.getByRole("button", { name: "Upload" }));

  const status = await screen.findByText("Document not uploaded");
  expectDirectlyBelowTitle(status);
  expect(screen.getByLabelText(/Document title/)).toHaveValue("ExampleRecord safety case");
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

  const readings = await screen.findByRole("table", { name: "Readings of this document" });
  const row = within(readings).getByRole("row", { name: /EXT-001/ });
  expect(row).toHaveTextContent("Turva's Word table reader, version 1");
  expect(row).toHaveTextContent(/3\s*2\s*1/);

  await userEvent.click(within(row).getByText("EXT-001"));
  expect(await screen.findByText("Opened page")).toBeInTheDocument();
});

it("offers the team a first reading as a card, not an empty table", async () => {
  vi.spyOn(api, "get").mockResolvedValue(DETAIL);
  show("/safety-files/bp-at-home/sources/SRC-001");

  const read = await screen.findByRole("button", { name: "Read the hazard table" });
  const card = read.closest<HTMLElement>(".mantine-Card-root");
  expect(card).not.toBeNull();
  expect(
    within(card as HTMLElement).getByText(/Nothing enters the hazard log/),
  ).toBeInTheDocument();
  expect(screen.queryByRole("table", { name: "Readings of this document" })).toBeNull();

  await userEvent.click(read);
  expect(
    await screen.findByText("Reading the hazard table", { selector: "h1" }),
  ).toBeInTheDocument();
});

it("offers a further reading from the readings table's bar", async () => {
  const { id, extractor, column_map, counts } = SAMPLE_EXTRACTION;
  vi.spyOn(api, "get").mockResolvedValue({
    ...DETAIL,
    extractions: [{ id, extractor, column_map, counts }],
  });
  show("/safety-files/bp-at-home/sources/SRC-001");

  const readings = await screen.findByRole("table", { name: "Readings of this document" });
  const read = screen.getByRole("button", { name: "Read the hazard table" });
  expect(read.closest(".mantine-Card-root")).toBeNull();
  expect(readings).toBeInTheDocument();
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

  await screen.findByText("Turva has not read this document yet.");
  expect(screen.queryByRole("button", { name: "Read the hazard table" })).toBeNull();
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

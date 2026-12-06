import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { SupplierSourceDetail, SupplierSourceList } from "../api/types";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import {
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
  head_sha: SAMPLE_HEAD,
};

// The upload page's title leads with the safety file's name.
const UPLOAD_HEADING = "BP@Home remote blood pressure monitoring: Upload a supplier document";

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
            <Route path="/safety-files/:slug" element={<h1>The safety file</h1>} />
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

  expect(await screen.findByText("No file team yet")).toBeInTheDocument();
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
      "Turva could not find this supplier's original whole in the original store.",
    ),
  );
  show("/safety-files/bp-at-home/sources/SRC-001");

  await userEvent.click(await screen.findByRole("button", { name: "Download the original" }));

  const status = await screen.findByText("Could not download the original");
  expectDirectlyBelowTitle(status);
});

async function fillIn() {
  await screen.findByText(UPLOAD_HEADING, { selector: "h1" });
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

it("uploads with the version the list opened, then opens the new document", async () => {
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
  expect(await screen.findByText(/Not verified by Turva/)).toBeInTheDocument();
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

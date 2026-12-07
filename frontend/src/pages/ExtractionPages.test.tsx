import { MantineProvider } from "@mantine/core";
import { cssVariablesResolver, theme } from "../theme";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { ExtractionDetail, ExtractionWrite, SupplierSourceDetail } from "../api/types";
import type { RiskScore } from "../lib/safety";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import {
  SAMPLE_EXTRACTION,
  SAMPLE_FILE,
  SAMPLE_HEAD,
  SAMPLE_SOURCE,
  SAMPLE_SOURCE_HISTORY,
  SCANNED_EXTRACTION,
  WITHDRAWN_SOURCE,
  samplePreview,
} from "../test/safetyFile";
import { ExtractionItemPage, ExtractionPage, ExtractionReadPage } from "./ExtractionPages";

afterEach(() => vi.restoreAllMocks());

const OPENED = "b".repeat(40);

const SOURCE: SupplierSourceDetail = {
  safety_file: SAMPLE_FILE,
  can_edit: true,
  source: SAMPLE_SOURCE,
  history: SAMPLE_SOURCE_HISTORY,
  extractions: [],
  head_sha: SAMPLE_HEAD,
};

const PREVIEW: ExtractionWrite = { extraction: SAMPLE_EXTRACTION, head_sha: OPENED };

const DETAIL: ExtractionDetail = {
  safety_file: SAMPLE_FILE,
  can_edit: false,
  source: SAMPLE_SOURCE,
  extraction: SAMPLE_EXTRACTION,
  head_sha: SAMPLE_HEAD,
};

const RUN = "/safety-files/bp-at-home/sources/SRC-001/extractions/EXT-001";

function show(path: string) {
  render(
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
      <MemoryRouter initialEntries={[path]}>
        <NavSublinkProvider>
          <SideNav onSignOut={() => undefined} />
          <Routes>
            <Route
              path="/safety-files/:slug/sources/:sourceId/read"
              element={<ExtractionReadPage />}
            />
            <Route
              path="/safety-files/:slug/sources/:sourceId/extractions/:extractionId/:itemId"
              element={<ExtractionItemPage />}
            />
            <Route
              path="/safety-files/:slug/sources/:sourceId/extractions/:extractionId"
              element={<ExtractionPage />}
            />
            <Route path="*" element={<p>Opened elsewhere</p>} />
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

const DOCUMENT_TRAIL = [
  ["Safety files", "/safety-files"],
  [SAMPLE_FILE.name, "/safety-files/bp-at-home"],
  ["Supplier documents", "/safety-files/bp-at-home/sources"],
  ["SRC-001", "/safety-files/bp-at-home/sources/SRC-001"],
];

/* Reading the hazard table */

/** The page's failure message holding `text`: an item's own alerts are not it. */
function failureAround(text: HTMLElement): HTMLElement {
  const alert = text.closest<HTMLElement>('[role="alert"]');
  if (!alert) throw new Error("The message is not in an alert.");
  return alert;
}

/**
 * Answers GET requests: the level of a pair of scores, a recorded reading
 * with `DETAIL`, or `body` for anything else.
 */
function answerGets(body: unknown) {
  return vi.spyOn(api, "get").mockImplementation((path: string) => {
    if (/\/extractions\/EXT-[0-9]{3}\/$/.test(path)) return Promise.resolve(DETAIL);
    const scores = /severity=(\d)&likelihood=(\d)/.exec(path);
    if (!scores) return Promise.resolve(body);
    return samplePreview(Number(scores[1]) as RiskScore, Number(scores[2]) as RiskScore);
  });
}

function reading(preview = vi.fn().mockResolvedValue(PREVIEW)) {
  answerGets(SOURCE);
  const post = vi.spyOn(api, "post").mockImplementation((path: string, body?: unknown) => {
    if (path.endsWith("/extractions/preview/")) return preview(path, body) as Promise<unknown>;
    return Promise.resolve({
      extraction: { ...SAMPLE_EXTRACTION, id: "EXT-004" },
      head_sha: "c",
    });
  });
  show("/safety-files/bp-at-home/sources/SRC-001/read");
  return { post, preview };
}

it("reads the document with Turva's guess, under the document in the side bar", async () => {
  const { preview } = reading();

  expect(
    await screen.findByRole("heading", { name: "Review the hazard extraction" }),
  ).toBeVisible();
  expect(screen.getByRole("heading", { name: /^C-001:/ })).toBeVisible();
  expect(screen.getByRole("heading", { name: /^U-001: could not be read/ })).toBeVisible();
  // The page's guidance is one note, not a paragraph above it as well
  expect(screen.getByTestId("guidance-note")).toHaveTextContent(
    "Nothing goes into the hazard log until you decide on each hazard.",
  );
  expect(screen.getAllByText(/Nothing goes into the hazard log until you decide/)).toHaveLength(
    1,
  );
  expect(preview).toHaveBeenCalledExactlyOnceWith(
    "/safety-files/bp-at-home/sources/SRC-001/extractions/preview/",
    {},
  );
  expect(trail()).toEqual(DOCUMENT_TRAIL);
});

it("reads again with the CSO's map, and records that map at the version first read", async () => {
  const corrected = {
    ...SAMPLE_EXTRACTION,
    column_map: { ...SAMPLE_EXTRACTION.column_map, cause: null },
  };
  const preview = vi
    .fn()
    .mockResolvedValueOnce(PREVIEW)
    .mockResolvedValueOnce({ extraction: corrected, head_sha: "d".repeat(40) });
  const { post } = reading(preview);

  await userEvent.click(await screen.findByRole("combobox", { name: "Cause" }));
  await userEvent.click(await screen.findByRole("option", { name: "None" }));
  await waitFor(() => expect(preview).toHaveBeenCalledTimes(2));
  expect(preview).toHaveBeenLastCalledWith(expect.any(String), {
    column_map: corrected.column_map,
  });

  const get = vi.mocked(api.get);
  await userEvent.click(screen.getByRole("button", { name: "Save this extraction" }));

  expect(post).toHaveBeenLastCalledWith(
    "/safety-files/bp-at-home/sources/SRC-001/extractions/",
    { expected_head: OPENED, column_map: corrected.column_map },
  );
  // On to the reading just recorded.
  await waitFor(() =>
    expect(get).toHaveBeenCalledWith(
      "/safety-files/bp-at-home/sources/SRC-001/extractions/EXT-004/",
      expect.any(AbortSignal),
    ),
  );
});

it("keeps the map it read with when reading again is refused", async () => {
  const preview = vi
    .fn()
    .mockResolvedValueOnce(PREVIEW)
    .mockRejectedValueOnce(new ApiError(400, "Turva could not read the table again", {}));
  reading(preview);

  // A column another field uses is no longer offered, so the refusal here is the server's own
  await userEvent.click(await screen.findByRole("combobox", { name: "Cause" }));
  await userEvent.click(await screen.findByRole("option", { name: "None" }));

  const message = await screen.findByText(
    /could not read the table again\. The columns are as they were\./,
  );
  expectDirectlyBelowTitle(failureAround(message));
  expect(screen.getByRole("combobox", { name: "Cause" })).toHaveValue("Cause");
});

it("says so, below the title, when the file moved on before recording", async () => {
  const { post } = reading();
  post.mockImplementation((path: string) =>
    path.endsWith("/extractions/preview/")
      ? Promise.resolve(PREVIEW)
      : Promise.reject(new ApiError(409, "Stale", {})),
  );

  await userEvent.click(await screen.findByRole("button", { name: "Save this extraction" }));

  const message = await screen.findByText(/so it was not saved/);
  expectDirectlyBelowTitle(failureAround(message));
  expect(screen.queryByText("Opened elsewhere")).toBeNull();
});

it("never asks to read the original for someone outside the team", async () => {
  answerGets({ ...SOURCE, can_edit: false });
  const post = vi.spyOn(api, "post");
  show("/safety-files/bp-at-home/sources/SRC-001/read");

  expect(await screen.findByText("Read-only safety file")).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});

it("reports a missing original rather than an empty reading", async () => {
  answerGets(SOURCE);
  vi.spyOn(api, "post").mockRejectedValue(
    new ApiError(503, "Ask an administrator to restore it.", {}),
  );
  show("/safety-files/bp-at-home/sources/SRC-001/read");

  expect(await screen.findByText("Ask an administrator to restore it.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Save this extraction" })).toBeNull();
});

describe("found in the Phase 9 review", () => {
  it("refuses to read a withdrawn document before reading it at all", async () => {
    answerGets({ ...SOURCE, source: WITHDRAWN_SOURCE });
    const post = vi.spyOn(api, "post");
    show("/safety-files/bp-at-home/sources/SRC-001/read");

    expect(await screen.findByText(/SRC-002 is withdrawn/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save this extraction" })).toBeNull();
  });

  it('saves once, however quickly "Save this extraction" is pressed twice', async () => {
    const { post } = reading();
    const button = await screen.findByRole("button", { name: "Save this extraction" });

    // Both presses land before the page re-renders with the button disabled.
    act(() => {
      button.click();
      button.click();
    });

    await waitFor(() =>
      expect(
        post.mock.calls.filter(([path]) => path.endsWith("/SRC-001/extractions/")),
      ).toHaveLength(1),
    );
  });
});

/* Supplier extractions */

it("says to select the one item left", async () => {
  const oneLeft: ExtractionDetail = {
    ...DETAIL,
    review: { ...SAMPLE_REVIEW, outstanding: ["C-002"] },
  };
  vi.spyOn(api, "get").mockImplementation((path: string) =>
    Promise.resolve(
      path.includes("/document/?") ? { document: SAMPLE_SUPPLIER_DOCUMENT } : oneLeft,
    ),
  );
  show(RUN);

  expect(
    await screen.findByText(/Select it below to decide how the hazard is imported\.$/),
  ).toBeInTheDocument();
});

it("lists every row of a reading, the one Turva could not read included", async () => {
  answerGets(DETAIL);
  show(RUN);

  const table = await screen.findByRole("table", {
    name: "Rows extracted from the supplier's hazard table",
  });
  expect(
    within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.textContent),
  ).toEqual([
    "C-001Table 1, row 1dGC-49 The API returns an incorrect centileRead",
    "C-002Table 1, row 2Note Rows below are still being triaged.Read",
    "U-001Table 1, row 3dGC-51 | Chart axis mislabelled for preterm infantsCould not be read: Merged cells",
  ]);
  expect(screen.getByText(/3 rows: 2 read, 1 could not be read\./)).toBeInTheDocument();
  await waitFor(() => expect(trail()).toEqual([...DOCUMENT_TRAIL, ["EXT-001", RUN]]));
});

it("lets the hazard name and progress columns share the spare width", async () => {
  answerGets(DETAIL);
  show(RUN);

  const table = await screen.findByRole("table", {
    name: "Rows extracted from the supplier's hazard table",
  });
  const width = (name: string) => within(table).getByRole("columnheader", { name }).style.width;

  expect(width("Item")).toBe("6rem");
  expect(width("Where")).toBe("11rem");
  expect(width("Supplier's hazard")).toBe("");
  expect(width("Progress")).toBe("");
});

it("opens a row beside its source", async () => {
  answerGets(DETAIL);
  show(RUN);

  await userEvent.click(await screen.findByText("U-001"));
  expect(await screen.findByText("Turva could not read this")).toBeInTheDocument();
});

it("says a scanned document's hazards need checking by hand", async () => {
  // A scan has no scores, so no level is asked for.
  vi.spyOn(api, "get").mockResolvedValue({ ...DETAIL, extraction: SCANNED_EXTRACTION });
  show(RUN);

  expect(
    await screen.findByText(/could not read a hazard table in this document/),
  ).toBeInTheDocument();
  expect(screen.getByText("The whole document")).toBeInTheDocument();
});

it("says a missing reading does not exist, without a request for a malformed one", async () => {
  const get = vi.spyOn(api, "get");
  show("/safety-files/bp-at-home/sources/SRC-001/extractions/EXT-1");

  expect(await screen.findByText(/does not exist/)).toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();
});

/* One row beside its source */

it("shows one row beside the supplier's cells, with the level of the supplier's scores", async () => {
  answerGets(DETAIL);
  show(`${RUN}/C-001`);

  expect(
    await screen.findByRole("heading", {
      level: 1,
      name: "C-001: dGC-49 The API returns an incorrect centile",
    }),
  ).toBeVisible();
  expect(screen.getByText("SRC-001, extraction EXT-001: Table 1, row 1")).toBeInTheDocument();
  expect(
    await within(screen.getByTestId("supplier-level-C-001")).findByText("2"),
  ).toBeInTheDocument();
  expect(trail()).toEqual([...DOCUMENT_TRAIL, ["C-001", `${RUN}/C-001`]]);
});

it("says an item not in the reading does not exist", async () => {
  answerGets(DETAIL);
  show(`${RUN}/C-099`);

  expect(await screen.findByText(/does not exist/)).toBeInTheDocument();
});

import { MantineProvider } from "@mantine/core";
import { cssVariablesResolver, theme } from "../theme";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { ExtractionDetail, ExtractionWrite, SupplierSourceDetail } from "../api/types";
import type { RiskScore } from "../lib/safety";
import { SessionProvider } from "../auth/SessionProvider";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import {
  MITIGATED_HAZARD,
  NO_DECISIONS,
  SAMPLE_HAZARD_OPTIONS,
  SAMPLE_EXTRACTION,
  SAMPLE_FILE,
  SAMPLE_EXCLUSION,
  SAMPLE_HEAD,
  SAMPLE_REVIEW,
  SAMPLE_SOURCE,
  SAMPLE_SOURCE_HISTORY,
  SCANNED_EXTRACTION,
  WITHDRAWN_SOURCE,
  samplePreview,
} from "../test/safetyFile";
import {
  ExtractionItemPage,
  ExtractionPage,
  ExtractionPromotePage,
  ExtractionReadPage,
} from "./ExtractionPages";

afterEach(() => vi.restoreAllMocks());

const OPENED = "b".repeat(40);

const SOURCE: SupplierSourceDetail = {
  safety_file: SAMPLE_FILE,
  can_edit: true,
  source: SAMPLE_SOURCE,
  history: SAMPLE_SOURCE_HISTORY,
  extractions: [],
  review: { extraction: null, outstanding: [], complete: false },
  head_sha: SAMPLE_HEAD,
};

const PREVIEW: ExtractionWrite = { extraction: SAMPLE_EXTRACTION, head_sha: OPENED };

const DETAIL: ExtractionDetail = {
  safety_file: SAMPLE_FILE,
  can_edit: false,
  source: SAMPLE_SOURCE,
  extraction: SAMPLE_EXTRACTION,
  decisions: NO_DECISIONS,
  review: SAMPLE_REVIEW,
  head_sha: SAMPLE_HEAD,
};

const RUN = "/safety-files/bp-at-home/sources/SRC-001/extractions/EXT-001";

function show(path: string) {
  render(
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <NavSublinkProvider>
            <SideNav onSignOut={() => undefined} />
            <Routes>
              <Route
                path="/safety-files/:slug/sources/:sourceId/read"
                element={<ExtractionReadPage />}
              />
              <Route
                path="/safety-files/:slug/sources/:sourceId/extractions/:extractionId/:itemId/add"
                element={<ExtractionPromotePage />}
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
        </SessionProvider>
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

  expect(await screen.findByRole("heading", { name: "Read the hazard table" })).toBeVisible();
  expect(screen.getByRole("heading", { name: /^C-001:/ })).toBeVisible();
  expect(screen.getByRole("heading", { name: /^U-001: could not be read/ })).toBeVisible();
  // The page's guidance is one note, not a paragraph above it as well
  expect(screen.getByTestId("guidance-note")).toHaveTextContent(
    "Nothing goes into the hazard log until you decide each row.",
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
  await userEvent.click(screen.getByRole("button", { name: "Record this reading" }));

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

  await userEvent.click(await screen.findByRole("button", { name: "Record this reading" }));

  const message = await screen.findByText(/the reading was not recorded/);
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
  expect(screen.queryByRole("button", { name: "Record this reading" })).toBeNull();
});

describe("found in the Phase 9 review", () => {
  it("refuses to read a withdrawn document before reading it at all", async () => {
    answerGets({ ...SOURCE, source: WITHDRAWN_SOURCE });
    const post = vi.spyOn(api, "post");
    show("/safety-files/bp-at-home/sources/SRC-001/read");

    expect(await screen.findByText(/SRC-002 is withdrawn/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Record this reading" })).toBeNull();
  });

  it('records once, however quickly "Record this reading" is pressed twice', async () => {
    const { post } = reading();
    const button = await screen.findByRole("button", { name: "Record this reading" });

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

/* What Turva found */

it("lists every row of a reading, the one Turva could not read included", async () => {
  answerGets(DETAIL);
  show(RUN);

  const table = await screen.findByRole("table", {
    name: "Rows read from the supplier's hazard table",
  });
  expect(
    within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.textContent),
  ).toEqual([
    "C-001Table 1, row 1dGC-49 The API returns an incorrect centileReadNot yet decided",
    "C-002Table 1, row 2Note Rows below are still being triaged.ReadNot yet decided",
    "U-001Table 1, row 3dGC-51 | Chart axis mislabelled for preterm infantsCould not be read: Merged cellsNot yet decided",
  ]);
  expect(screen.getByText("3 items are still to decide.")).toBeInTheDocument();
  expect(screen.getByText(/3 rows: 2 read, 1 could not be read\./)).toBeInTheDocument();
  await waitFor(() => expect(trail()).toEqual(DOCUMENT_TRAIL));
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
  expect(get.mock.calls.filter(([path]) => path.includes("/extractions/"))).toEqual([]);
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
  expect(screen.getByText("SRC-001, reading EXT-001: Table 1, row 1")).toBeInTheDocument();
  expect(await screen.findByRole("img", { name: /^Risk level 2,/ })).toBeInTheDocument();
  expect(trail()).toEqual(DOCUMENT_TRAIL);
});

it("says an item not in the reading does not exist", async () => {
  answerGets(DETAIL);
  show(`${RUN}/C-099`);

  expect(await screen.findByText(/does not exist/)).toBeInTheDocument();
});

/* Deciding */

const TEAM_DETAIL: ExtractionDetail = { ...DETAIL, can_edit: true };

const SIGNED_IN = {
  authenticated: true,
  user: { id: 1, email: "anita@riverbank.example.nhs.uk", email_verified: true },
};

const FILE = {
  safety_file: SAMPLE_FILE,
  can_edit: true,
  repository_missing: false,
  hazards: [MITIGATED_HAZARD],
  head_sha: SAMPLE_HEAD,
};

/** Answers the reading, the file's hazard log, the hazard options and any level asked for. */
function answerTheTeam(detail: ExtractionDetail = TEAM_DETAIL) {
  return vi.spyOn(api, "get").mockImplementation((path: string) => {
    if (path === "/auth/session/") return Promise.resolve(SIGNED_IN);
    if (/\/extractions\/EXT-[0-9]{3}\/$/.test(path)) return Promise.resolve(detail);
    if (path.startsWith("/hazard-options/")) return Promise.resolve(SAMPLE_HAZARD_OPTIONS);
    const scores = /severity=(\d)&likelihood=(\d)/.exec(path);
    if (scores) {
      return samplePreview(Number(scores[1]) as RiskScore, Number(scores[2]) as RiskScore);
    }
    return Promise.resolve(FILE);
  });
}

it("records a decision at the version the row opened, then shows it", async () => {
  const get = answerTheTeam();
  const post = vi.spyOn(api, "post").mockImplementation(() => {
    get.mockImplementation((path: string) =>
      Promise.resolve(
        /\/extractions\//.test(path)
          ? {
              ...TEAM_DETAIL,
              decisions: { ...NO_DECISIONS, standing: { "C-002": SAMPLE_EXCLUSION } },
              head_sha: "e".repeat(40),
            }
          : FILE,
      ),
    );
    return Promise.resolve({
      decision: SAMPLE_EXCLUSION,
      hazard: null,
      head_sha: "e".repeat(40),
    });
  });
  show(`${RUN}/C-002`);

  await userEvent.click(await screen.findByLabelText("Leave it out, with a reason"));
  await userEvent.type(
    screen.getByLabelText("Why it does not apply to this deployment"),
    "A note between rows, not a hazard.",
  );
  await userEvent.click(screen.getByRole("button", { name: "Record this decision" }));

  expect(post).toHaveBeenCalledExactlyOnceWith(
    `/safety-files/bp-at-home/sources/SRC-001/extractions/EXT-001/decisions/`,
    {
      expected_head: SAMPLE_HEAD,
      item: "C-002",
      decision: "excluded",
      reason: "A note between rows, not a hazard.",
    },
  );
  expect(
    await screen.findByText(
      "Left out of the hazard log. Why: A note between rows, not a hazard.",
    ),
  ).toBeInTheDocument();
});

it("keeps the CSO's draft, and says why below the title, when the file moved on", async () => {
  answerTheTeam();
  vi.spyOn(api, "post").mockRejectedValue(new ApiError(409, "Stale", {}));
  show(`${RUN}/C-002`);

  await userEvent.click(await screen.findByLabelText("Leave it out, with a reason"));
  const reason = screen.getByLabelText("Why it does not apply to this deployment");
  await userEvent.type(reason, "Drafted before somebody else decided.");
  await userEvent.click(screen.getByRole("button", { name: "Record this decision" }));

  const message = await screen.findByText(/your decision was not recorded/);
  expectDirectlyBelowTitle(failureAround(message));
  expect(screen.getByLabelText("Why it does not apply to this deployment")).toHaveValue(
    "Drafted before somebody else decided.",
  );
});

it("shows a reader the decision on a row, with nothing to decide", async () => {
  // A row whose scores were not read asks for no level.
  vi.spyOn(api, "get").mockResolvedValue({
    ...DETAIL,
    decisions: { ...NO_DECISIONS, standing: { "C-002": SAMPLE_EXCLUSION } },
  });
  show(`${RUN}/C-002`);

  expect(await screen.findByText(/Left out of the hazard log/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Revoke this decision" })).toBeNull();
});

it("adds a row to the hazard log in the CSO's words, with scores they chose", async () => {
  answerTheTeam();
  const post = vi.spyOn(api, "post").mockResolvedValue({
    decision: { ...SAMPLE_EXCLUSION, item: "C-001", decision: "promoted", hazard: "HAZ-002" },
    hazard: { id: "HAZ-002", title: "Wrong centile shown" },
    head_sha: "e".repeat(40),
  });
  show(`${RUN}/C-001/add`);

  expect(
    await screen.findByRole("heading", { level: 1, name: "Add it to the hazard log" }),
  ).toBeVisible();
  // The supplier's scores, 4 and 1, are never filled in.
  const scores = screen.getAllByRole("combobox", { name: /^(Severity|Likelihood) - / });
  expect(scores).toHaveLength(4);
  for (const score of scores) expect(score).toHaveValue("");
  expect(trail()).toEqual(DOCUMENT_TRAIL);

  await userEvent.type(screen.getByLabelText(/^Hazard title/), "Wrong centile shown");
  await userEvent.type(screen.getByLabelText(/^Cause/), "A fault in the calculation library.");
  await userEvent.type(
    screen.getByLabelText(/^Effect on the care pathway/),
    "Growth misjudged.",
  );
  await userEvent.type(screen.getByLabelText(/^Potential harm/), "Delayed referral.");
  const owner = screen.getByLabelText(/^Responsible email address/);
  await userEvent.clear(owner);
  await userEvent.type(owner, "anita@riverbank.example.nhs.uk");
  // Initial severity and likelihood, then residual: the CSO's own choices.
  const chosen = ["3", "2", "3", "1"];
  for (const [index, field] of scores.entries()) {
    await userEvent.click(field);
    await userEvent.click(
      await screen.findByRole("option", { name: new RegExp(`^${chosen[index] ?? ""}`) }),
    );
  }
  await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));

  await waitFor(() => expect(post).toHaveBeenCalledOnce());
  const [path, body] = post.mock.calls[0] ?? [];
  expect(path).toBe("/safety-files/bp-at-home/sources/SRC-001/extractions/EXT-001/decisions/");
  expect(body).toMatchObject({
    expected_head: SAMPLE_HEAD,
    item: "C-001",
    decision: "promoted",
    new_hazard: {
      title: "Wrong centile shown",
      initial: { severity: 3, likelihood: 2 },
      residual: { severity: 3, likelihood: 1 },
    },
  });
  expect(JSON.stringify(body)).not.toMatch(/risk_level|supplier_assessment/);
  // Typing into every field of the hazard form takes longer than the default five seconds.
}, 20_000);

it("offers no add form for a row that is already decided", async () => {
  answerTheTeam({
    ...TEAM_DETAIL,
    decisions: {
      ...NO_DECISIONS,
      standing: { "C-001": { ...SAMPLE_EXCLUSION, item: "C-001" } },
    },
  });
  show(`${RUN}/C-001/add`);

  expect(await screen.findByText(/C-001 is already decided/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
});

describe("found in the Phase 11 review", () => {
  it("says the hazard log could not be loaded, never that it is empty", async () => {
    const get = answerTheTeam();
    const answer = get.getMockImplementation();
    get.mockImplementation((path: string, signal?: AbortSignal) =>
      path === "/safety-files/bp-at-home/"
        ? Promise.reject(new ApiError(503, "Storage is unavailable.", {}))
        : (answer?.(path, signal) ?? Promise.reject(new Error("unexpected"))),
    );
    show(`${RUN}/C-002`);

    await userEvent.click(
      await screen.findByLabelText("Link it to a hazard already in the log"),
    );

    expect(await screen.findByText(/could not load the hazard log/i)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("The hazard log is empty")).toBeNull();
  });

  it("sends nothing more while the saved decision is being read back", async () => {
    const get = answerTheTeam();
    const post = vi.spyOn(api, "post").mockImplementation(() => {
      // The reading is read again after the save, and that answer has not come yet.
      get.mockImplementation((path: string) =>
        /\/extractions\//.test(path) ? new Promise(() => undefined) : Promise.resolve(FILE),
      );
      return Promise.resolve({
        decision: SAMPLE_EXCLUSION,
        hazard: null,
        head_sha: "e".repeat(40),
      });
    });
    show(`${RUN}/C-002`);

    await userEvent.click(await screen.findByLabelText("Leave it out, with a reason"));
    await userEvent.type(
      screen.getByLabelText("Why it does not apply to this deployment"),
      "A note between rows, not a hazard.",
    );
    const button = screen.getByRole("button", { name: "Record this decision" });
    await userEvent.click(button);
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    await userEvent.click(button);

    expect(post).toHaveBeenCalledOnce();
  });
});

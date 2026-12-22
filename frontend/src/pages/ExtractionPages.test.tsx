import { MantineProvider } from "@mantine/core";
import { cssVariablesResolver, theme } from "../theme";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { ExtractionDetail, ExtractionWrite, SupplierSourceDetail } from "../api/types";
import type { RiskScore } from "../lib/safety";
import { SessionProvider } from "../auth/SessionProvider";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { PageMessageProvider } from "../components/page-message";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import { NEWER_EDITS_NOT_SAVED, SAVE_IN_PROGRESS_MESSAGE } from "../components/warnings";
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
  SAMPLE_SUPPLIER_DOCUMENT,
  SAMPLE_SUPPLIER_PDF,
  PDF_EXTRACTION,
  PDF_EXTRACTION_WITHOUT_BOXES,
  PDF_SOURCE,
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

/**
 * Open `path` in a data router, as the app does: the add form's leave
 * guard blocks links only in one. `from` is a page opened before it, for
 * the back button to return to.
 */
function show(path: string, from?: string) {
  const router = createMemoryRouter(
    [
      {
        element: (
          <SessionProvider>
            <NavSublinkProvider>
              <SideNav onSignOut={() => undefined} />
              {/* MainLayout holds the page messages in the app. */}
              <PageMessageProvider>
                <Outlet />
              </PageMessageProvider>
            </NavSublinkProvider>
          </SessionProvider>
        ),
        children: [
          {
            path: "/safety-files/:slug/sources/:sourceId/read",
            element: <ExtractionReadPage />,
          },
          {
            path: "/safety-files/:slug/sources/:sourceId/extractions/:extractionId/:itemId/add",
            element: <ExtractionPromotePage />,
          },
          {
            path: "/safety-files/:slug/sources/:sourceId/extractions/:extractionId/:itemId",
            element: <ExtractionItemPage />,
          },
          {
            path: "/safety-files/:slug/sources/:sourceId/extractions/:extractionId",
            element: <ExtractionPage />,
          },
          { path: "*", element: <p>Opened elsewhere</p> },
        ],
      },
    ],
    from ? { initialEntries: [from, path], initialIndex: 1 } : { initialEntries: [path] },
  );

  render(
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} env="test">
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
    if (path.includes("/document/?"))
      return Promise.resolve({ document: SAMPLE_SUPPLIER_DOCUMENT });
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
    new ApiError(503, "Ask an administrator to inspect the file.", {}),
  );
  show("/safety-files/bp-at-home/sources/SRC-001/read");

  expect(
    await screen.findByText("Ask an administrator to inspect the file."),
  ).toBeInTheDocument();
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
    "C-001Table 1, row 1dGC-49 The API returns an incorrect centileExtracted, not yet imported",
    "C-002Table 1, row 2Note Rows below are still being triaged.Extracted, not yet imported",
    "U-001Table 1, row 3dGC-51 | Chart axis mislabelled for preterm infantsCould not be read (merged cells), not yet decided",
  ]);
  expect(
    screen.getByText(
      /3 rows: 2 extracted, 1 could not be read\. Select each one below to decide how the hazard is imported\.$/,
    ),
  ).toBeInTheDocument();
  // Which table was read, counted as Turva counts them, so it is not
  // mistaken for the supplier's own caption number.
  expect(
    screen.getByText(
      /^Extraction EXT-001\. The 1st table in the Word document was read\. 3 rows: 2 extracted/,
    ),
  ).toBeInTheDocument();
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

/** Who the file may name as responsible: the person signed in, and a colleague. */
const TEAM_PEOPLE = {
  people: [
    { name: "Anita Patel", email: "anita@riverbank.example.nhs.uk" },
    { name: "Joseph Okafor", email: "j.okafor@riverbank.example.nhs.uk" },
  ],
  head_sha: SAMPLE_HEAD,
};

/** Answers the reading, the file's hazard log, the hazard options, the team and any level asked for. */
function answerTheTeam(detail: ExtractionDetail = TEAM_DETAIL) {
  return vi.spyOn(api, "get").mockImplementation((path: string) => {
    if (path === "/auth/session/") return Promise.resolve(SIGNED_IN);
    if (path.includes("/document/?"))
      return Promise.resolve({ document: SAMPLE_SUPPLIER_DOCUMENT });
    if (path.includes("/document/pages/?")) return Promise.resolve(SAMPLE_SUPPLIER_PDF);
    if (/\/extractions\/EXT-[0-9]{3}\/$/.test(path)) return Promise.resolve(detail);
    if (path.startsWith("/hazard-options/")) return Promise.resolve(SAMPLE_HAZARD_OPTIONS);
    if (path.endsWith("/responsible-people/")) return Promise.resolve(TEAM_PEOPLE);
    const scores = /severity=(\d)&likelihood=(\d)/.exec(path);
    if (scores) {
      return samplePreview(Number(scores[1]) as RiskScore, Number(scores[2]) as RiskScore);
    }
    return Promise.resolve(FILE);
  });
}

/** The list's message about a saved decision, found from its title. */
function savedMessage(title: HTMLElement): HTMLElement {
  const message = title.closest<HTMLElement>('[role="status"]');
  if (!message) throw new Error("The title is not inside a status message");
  return message;
}

it("records a decision at the version the row opened, then says so back on the list", async () => {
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
  await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

  expect(post).toHaveBeenCalledExactlyOnceWith(
    `/safety-files/bp-at-home/sources/SRC-001/extractions/EXT-001/decisions/`,
    {
      expected_head: SAMPLE_HEAD,
      item: "C-002",
      decision: "excluded",
      reason: "A note between rows, not a hazard.",
    },
  );
  // Back on the list, which says what was saved directly below its title.
  // Wait for the title first: until the list loads, the layout shows the
  // message on its own, above the loading page.
  expect(
    await screen.findByRole("heading", { level: 1, name: "Supplier extractions" }),
  ).toBeVisible();
  const saved = savedMessage(screen.getByText("Decision saved"));
  expect(saved).toHaveTextContent("C-002 was not imported. It was left out of the hazard log.");
  expectDirectlyBelowTitle(saved);
  // A page message: closed by the person, not by leaving the page.
  await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(screen.queryByText("Decision saved")).toBeNull();
});

it("says a row linked to a hazard already in the log was imported into it", async () => {
  const linked = {
    item: "C-002",
    decision: "linked" as const,
    hazards: ["HAZ-001"],
    opened_version: "d".repeat(40),
  };
  const get = answerTheTeam();
  vi.spyOn(api, "post").mockImplementation(() => {
    get.mockImplementation((path: string) =>
      Promise.resolve(
        /\/extractions\//.test(path)
          ? {
              ...TEAM_DETAIL,
              decisions: { ...NO_DECISIONS, standing: { "C-002": linked } },
              head_sha: "e".repeat(40),
            }
          : FILE,
      ),
    );
    return Promise.resolve({ decision: linked, hazard: null, head_sha: "e".repeat(40) });
  });
  show(`${RUN}/C-002`);

  await userEvent.click(await screen.findByLabelText("Link it to hazards already in the log"));
  await userEvent.click(
    await screen.findByRole("combobox", { name: "The hazards that cover it" }),
  );
  await userEvent.click(await screen.findByRole("option", { name: /^HAZ-001/ }));
  await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

  const saved = savedMessage(await screen.findByText("Decision saved"));
  expect(saved).toHaveTextContent(
    "C-002 was imported into pre-existing HAZ-001, already in the hazard log.",
  );
  expect(saved).not.toHaveTextContent(/not imported/);
  expect(within(saved).queryByRole("link")).toBeNull();
  expect(
    await screen.findByText("Extracted and imported into pre-existing HAZ-001"),
  ).toBeInTheDocument();
});

it("stays on the row after revoking, ready to decide it again", async () => {
  const decided = {
    ...TEAM_DETAIL,
    decisions: { ...NO_DECISIONS, standing: { "C-002": SAMPLE_EXCLUSION } },
  };
  const get = answerTheTeam(decided);
  vi.spyOn(api, "post").mockImplementation(() => {
    get.mockImplementation((path: string) =>
      Promise.resolve(
        /\/extractions\//.test(path) ? { ...TEAM_DETAIL, head_sha: "e".repeat(40) } : FILE,
      ),
    );
    return Promise.resolve({
      decision: { ...SAMPLE_EXCLUSION, decision: "revoked", reason: "It is a hazard." },
      hazard: null,
      head_sha: "e".repeat(40),
    });
  });
  show(`${RUN}/C-002`);

  await userEvent.click(await screen.findByRole("button", { name: "Change this decision" }));
  await userEvent.type(
    screen.getByLabelText("Why you are changing this decision"),
    "It is a hazard.",
  );
  await userEvent.click(screen.getByRole("button", { name: "Revoke this decision" }));

  expect(await screen.findByLabelText("Leave it out, with a reason")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { level: 1, name: "Supplier extractions" })).toBeNull();
});

it("keeps the CSO's draft, and says why below the title, when the file moved on", async () => {
  answerTheTeam();
  vi.spyOn(api, "post").mockRejectedValue(new ApiError(409, "Stale", {}));
  show(`${RUN}/C-002`);

  await userEvent.click(await screen.findByLabelText("Leave it out, with a reason"));
  const reason = screen.getByLabelText("Why it does not apply to this deployment");
  await userEvent.type(reason, "Drafted before somebody else decided.");
  await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

  const message = await screen.findByText(/your decision was not saved/);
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
  expect(screen.queryByRole("button", { name: "Change this decision" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Revoke this decision" })).toBeNull();
});

it("adds a row to the hazard log drafted from the supplier's words, with scores the CSO chose", async () => {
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
  // The supplier's scores, 4 and 1, are shown read only for comparison (ADR 0010),
  // with the level the server gives them, and never filled in.
  const supplier = screen.getByRole("group", { name: "The supplier's scores, for comparison" });
  expect(within(supplier).getByTestId("supplier-score-severity")).toHaveTextContent(
    /^Severity:\s*4$/,
  );
  expect(within(supplier).getByTestId("supplier-score-likelihood")).toHaveTextContent(
    /^Likelihood:\s*1$/,
  );
  expect(
    await within(within(supplier).getByTestId("supplier-level-C-001")).findByText("2"),
  ).toBeVisible();
  const scores = screen.getAllByRole("combobox", { name: /^(Severity|Likelihood) - / });
  expect(scores).toHaveLength(4);
  for (const score of scores) expect(score).toHaveValue("");
  // The add form stops at the item it adds from.
  expect(trail()).toEqual([...DOCUMENT_TRAIL, ["C-001", `${RUN}/C-001`]]);

  // The supplier's words are filled in, for the CSO to check and correct.
  const title = screen.getByLabelText(/^Hazard title/);
  expect(title).toHaveValue("The API returns an incorrect centile");
  expect(screen.getByLabelText(/^Cause/)).toHaveValue("A fault in the calculation library.");
  await userEvent.clear(title);
  await userEvent.type(title, "Wrong centile shown");
  await userEvent.type(
    screen.getByLabelText(/^Effect on the care pathway/),
    "Growth misjudged.",
  );
  await userEvent.type(screen.getByLabelText(/^Potential harm/), "Delayed referral.");
  // The person adding it is named until they choose someone else from the team.
  const owner = screen.getByRole("combobox", { name: "Responsible person" });
  await waitFor(() =>
    expect(owner).toHaveValue("Anita Patel (anita@riverbank.example.nhs.uk)"),
  );
  await userEvent.click(owner);
  await userEvent.click(
    await screen.findByRole("option", {
      name: "Joseph Okafor (j.okafor@riverbank.example.nhs.uk)",
    }),
  );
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
      owner: "j.okafor@riverbank.example.nhs.uk",
      cause: "A fault in the calculation library.",
      effect: "Growth misjudged.",
      harm: "Delayed referral.",
      initial: { severity: 3, likelihood: 2 },
      residual: { severity: 3, likelihood: 1 },
    },
  });
  // No narrative was written, so none is sent, as text or as parts.
  expect(JSON.stringify(body)).not.toMatch(/risk_level|supplier_assessment|"body"|"narrative"/);

  // Back on the list, naming the hazard it was imported as, in plain text:
  // a link's colour cannot be read on the message's green
  const saved = savedMessage(await screen.findByText("Hazard imported"));
  expect(saved).toHaveTextContent("C-001 was imported into the hazard log as HAZ-002.");
  expect(within(saved).queryByRole("link")).toBeNull();
  // Typing into every field of the hazard form takes longer than the default five seconds.
}, 20_000);

it("adds a hazard from a row Turva could not read with nothing copied, the row shown above", async () => {
  answerTheTeam();
  show(`${RUN}/U-001/add`);

  expect(
    await screen.findByRole("heading", { level: 1, name: "Add it to the hazard log" }),
  ).toBeVisible();
  expect(
    screen.getByText(/^Nothing is copied from U-001, because Turva could not read it\./),
  ).toBeInTheDocument();
  // Nothing filled in from the row, and no supplier's scores, since Turva read none.
  expect(screen.getByLabelText(/^Hazard title/)).toHaveValue("");
  expect(screen.getByLabelText(/^Cause/)).toHaveValue("");
  expect(
    screen.queryByRole("group", { name: "The supplier's scores, for comparison" }),
  ).toBeNull();
  // The supplier's document, above the form, to read the row from.
  const shown = await frame();
  expect(
    shown.compareDocumentPosition(screen.getByLabelText(/^Hazard title/)) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it("opens the add form again for another hazard from a row already added", async () => {
  answerTheTeam({
    ...TEAM_DETAIL,
    decisions: {
      ...NO_DECISIONS,
      standing: {
        "C-001": {
          item: "C-001",
          decision: "promoted",
          hazards: ["HAZ-002"],
          opened_version: "d".repeat(40),
        },
      },
    },
  });
  show(`${RUN}/C-001/add`);

  expect(await screen.findByLabelText(/^Hazard title/)).toBeVisible();
  expect(screen.queryByText(/is already decided/)).toBeNull();
});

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
      await screen.findByLabelText("Link it to hazards already in the log"),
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
    const button = screen.getByRole("button", { name: "Save this decision" });
    await userEvent.click(button);
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    await userEvent.click(button);

    expect(post).toHaveBeenCalledOnce();
  });
});

/* The supplier's document, in place */

const DOCUMENT_REQUEST = /\/sources\/SRC-001\/document\/(pages\/)?\?version=/;

function frame() {
  return screen.findByRole("region", { name: "Supplier's documentation" });
}

function documentRequests(get: { mock: { calls: unknown[][] } }) {
  return get.mock.calls.filter(([path]) => DOCUMENT_REQUEST.test(String(path)));
}

describe("the supplier's document, shown where Turva read it", () => {
  it("shows the document below the note on the reading page, at the version first read", async () => {
    reading();

    const shown = await frame();
    expect(
      await within(shown).findByText("Digital growth charts: clinical safety case report"),
    ).toBeVisible();
    // Straight below the note, above the column map.
    const note = screen.getByTestId("guidance-note");
    expect(note.compareDocumentPosition(shown) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const columnMap = screen.getByRole("heading", { name: "Field names extraction" });
    expect(
      shown.compareDocumentPosition(columnMap) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(vi.mocked(api.get).mock.calls.map(([path]) => path)).toContain(
      `/safety-files/bp-at-home/sources/SRC-001/document/?version=${OPENED}`,
    );
    const [read] = within(shown).getAllByRole("table");
    expect(read?.parentElement?.className).toMatch(/read/);
  });

  it("shows it on Supplier extractions, below the note", async () => {
    answerTheTeam();
    show(RUN);

    const shown = await frame();
    expect(
      screen.getByTestId("guidance-note").compareDocumentPosition(shown) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("highlights the row itself on a row's page", async () => {
    answerTheTeam();
    show(`${RUN}/C-001`);

    const shown = await frame();
    await waitFor(() =>
      expect(
        within(shown)
          .getAllByRole("row")
          .filter((row) => /read/.test(row.className)),
      ).toHaveLength(1),
    );
    const marked = within(shown)
      .getAllByRole("row")
      .find((row) => /read/.test(row.className));
    expect(marked).toHaveTextContent("The API returns an incorrect centile");
  });

  it("asks nothing for someone outside the file's team", async () => {
    const get = answerGets(DETAIL);
    show(`${RUN}/C-001`);

    expect(
      await screen.findByText("SRC-001, extraction EXT-001: Table 1, row 1"),
    ).toBeInTheDocument();
    expect(documentRequests(get)).toEqual([]);
    expect(screen.queryByRole("region", { name: "Supplier's documentation" })).toBeNull();
  });

  it("shows a PDF's own pages, with the row outlined on its page", async () => {
    const get = answerTheTeam({
      ...TEAM_DETAIL,
      source: PDF_SOURCE,
      extraction: PDF_EXTRACTION,
    });
    show(`${RUN}/C-001`);

    const shown = await frame();
    const pages = await within(shown).findAllByRole("img");
    expect(pages).toHaveLength(3);
    expect(pages[1]).toHaveAttribute(
      "src",
      `/api/v1/safety-files/bp-at-home/sources/SRC-001/document/pages/2/?version=${SAMPLE_HEAD}`,
    );
    const marked = shown.querySelector("[data-opens-here]");
    expect(marked?.parentElement?.querySelector("img")).toBe(pages[1]);
    // The PDF's pages, never Turva's drawing of a Word document.
    const asked = documentRequests(get).map(([path]) => String(path));
    expect(asked).toEqual([
      `/safety-files/bp-at-home/sources/SRC-001/document/pages/?version=${SAMPLE_HEAD}`,
    ]);
  });

  it("shows an older PDF reading's pages with nothing outlined", async () => {
    answerTheTeam({
      ...TEAM_DETAIL,
      source: PDF_SOURCE,
      extraction: PDF_EXTRACTION_WITHOUT_BOXES,
    });
    show(RUN);

    const shown = await frame();
    expect(await within(shown).findAllByRole("img")).toHaveLength(3);
    expect(shown.querySelector("[data-opens-here]")).toBeNull();
  });

  it("says in place when the document could not be shown, and keeps the page", async () => {
    const get = answerTheTeam();
    const answer = get.getMockImplementation();
    get.mockImplementation((path: string, signal?: AbortSignal) =>
      DOCUMENT_REQUEST.test(path)
        ? Promise.reject(
            new ApiError(
              503,
              "Turva could not find this supplier's original whole in the safety file.",
              {},
            ),
          )
        : (answer?.(path, signal) as Promise<unknown>),
    );
    show(RUN);

    expect(
      await screen.findByText(/The supplier's document could not be shown here\./),
    ).toBeVisible();
    expect(
      screen.getByText(
        /3 rows: 2 extracted, 1 could not be read\. Select each one below to decide how the hazard is imported\.$/,
      ),
    ).toBeInTheDocument();
  });
});

describe("leaving the add form with unsaved work (TH-013)", () => {
  const ADD = `${RUN}/C-001/add`;
  const PROMOTED = {
    decision: { ...SAMPLE_EXCLUSION, item: "C-001", decision: "promoted", hazard: "HAZ-002" },
    hazard: { id: "HAZ-002", title: "Wrong centile shown" },
    head_sha: "e".repeat(40),
  };

  /** The side bar's link to the row, to leave the form by. */
  function rowLink(): HTMLElement {
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    return within(navigation).getByRole("link", { name: "C-001" });
  }

  async function opened(): Promise<HTMLElement> {
    await screen.findByRole("heading", { level: 1, name: "Add it to the hazard log" });

    return screen.getByLabelText(/^Hazard title/);
  }

  /** A save that answers only when the test says. */
  function heldPost() {
    let answer = () => {};
    const post = vi.spyOn(api, "post").mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(PROMOTED);
        }),
    );

    return { post, answer: () => answer() };
  }

  it("leaves at once when the supplier's words are unchanged", async () => {
    answerTheTeam();
    const router = show(ADD);

    await opened();
    await userEvent.click(rowLink());

    await waitFor(() => expect(router.state.location.pathname).toBe(`${RUN}/C-001`));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks before a link leaves a changed draft, and Stay keeps it", async () => {
    answerTheTeam();
    show(ADD);
    const title = await opened();

    await userEvent.type(title, " now");
    await userEvent.click(rowLink());
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Leave this page?" })).getByRole(
        "button",
        { name: "Stay" },
      ),
    );

    expect(title).toHaveValue("The API returns an incorrect centile now");
  });

  it("asks before the back button leaves a changed draft", async () => {
    answerTheTeam();
    const router = show(ADD, `${RUN}/C-001`);

    await userEvent.type(await opened(), " now");
    await act(() => router.navigate(-1));

    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeVisible();
    expect(router.state.location.pathname).toBe(ADD);
  });

  it("asks before Discard draft throws a changed draft away", async () => {
    answerTheTeam();
    const router = show(ADD);

    await userEvent.type(await opened(), " now");
    await userEvent.click(screen.getByRole("button", { name: "Discard draft" }));
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Discard your changes?" })).getByRole(
        "button",
        { name: "Discard changes" },
      ),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe(`${RUN}/C-001`));
    expect(screen.queryByRole("dialog", { name: "Leave this page?" })).toBeNull();
  });

  it("warns, with the save-in-progress words, on a link followed while it saves", async () => {
    answerTheTeam();
    heldPost();
    show(ADD);
    const title = await opened();

    await completeTheForm();
    await userEvent.type(title, " now");
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));
    await userEvent.click(rowLink());

    expect(await screen.findByText(SAVE_IN_PROGRESS_MESSAGE)).toBeVisible();
  }, 20_000);

  it("stays after a save that answers once more was typed, and keeps the newer words", async () => {
    answerTheTeam();
    const held = heldPost();
    const router = show(ADD);
    const title = await opened();

    await completeTheForm();
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));
    await waitFor(() => expect(held.post).toHaveBeenCalledOnce());
    await userEvent.type(title, " typed during the save");
    await act(async () => held.answer());

    const message = await screen.findByText(NEWER_EDITS_NOT_SAVED);

    expectDirectlyBelowTitle(
      message.closest<HTMLElement>("[data-testid=form-status]") ?? message,
    );
    expect(router.state.location.pathname).toBe(ADD);
    expect(title).toHaveValue("The API returns an incorrect centile typed during the save");
    expect(screen.getByRole("link", { name: /Open the new hazard/ })).toHaveAttribute(
      "href",
      "/safety-files/bp-at-home/hazards/HAZ-002",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));
    expect(held.post).toHaveBeenCalledOnce();
  }, 20_000);
});

/** Fill what the supplier's row leaves empty, and choose the four scores, so it saves. */
async function completeTheForm(): Promise<void> {
  await userEvent.type(
    screen.getByLabelText(/^Effect on the care pathway/),
    "Growth misjudged.",
  );
  await userEvent.type(screen.getByLabelText(/^Potential harm/), "Delayed referral.");

  const scores = screen.getAllByRole("combobox", { name: /^(Severity|Likelihood) - / });

  for (const [index, field] of scores.entries()) {
    await userEvent.click(field);
    await userEvent.click(
      await screen.findByRole("option", {
        name: new RegExp(`^${["3", "2", "3", "1"][index] ?? ""}`),
      }),
    );
  }
}

describe("pressing Save on the add form with a field empty", () => {
  it("says directly below the title how many fields need attention, and moves focus there on every press", async () => {
    answerTheTeam();
    const post = vi.spyOn(api, "post");
    show(`${RUN}/C-001/add`);

    await screen.findByRole("heading", { level: 1, name: "Add it to the hazard log" });
    await completeTheForm();
    await userEvent.clear(screen.getByLabelText(/^Hazard title/));
    const save = screen.getByRole("button", { name: "Save hazard" });

    await userEvent.click(save);

    const count = (
      await screen.findByText("Please check the highlighted fields")
    ).closest<HTMLElement>('[role="alert"]');
    if (!count) throw new Error("The count is not an alert");
    expect(count).toHaveTextContent("1 field needs attention.");
    expectDirectlyBelowTitle(count);
    await waitFor(() => expect(count).toHaveFocus());

    screen.getByLabelText(/^Hazard title/).focus();
    await userEvent.click(save);

    await waitFor(() =>
      expect(
        screen.getByText("Please check the highlighted fields").closest('[role="alert"]'),
      ).toHaveFocus(),
    );
    expect(post).not.toHaveBeenCalled();
  }, 20_000);
});

describe("leaving a row's decision with unsaved work (TH-013)", () => {
  const ROW = `${RUN}/C-002`;
  const EXCLUDED = { decision: SAMPLE_EXCLUSION, hazard: null, head_sha: "e".repeat(40) };

  /** The side bar's link to the document, to leave the row by. */
  function documentLink(): HTMLElement {
    const navigation = screen.getByRole("navigation", { name: "Main navigation" });

    return within(navigation).getByRole("link", { name: "SRC-001" });
  }

  async function leaveOut(reason: string): Promise<void> {
    await userEvent.click(await screen.findByLabelText("Leave it out, with a reason"));
    await userEvent.type(
      screen.getByLabelText("Why it does not apply to this deployment"),
      reason,
    );
  }

  it("leaves at once with no decision begun", async () => {
    answerTheTeam();
    const router = show(ROW);

    await screen.findByLabelText("Leave it out, with a reason");
    await userEvent.click(documentLink());

    await waitFor(() => expect(router.state.location.pathname).not.toBe(ROW));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks before a link leaves a decision begun, and Stay keeps it", async () => {
    answerTheTeam();
    show(ROW);

    await leaveOut("Not a hazard.");
    await userEvent.click(documentLink());
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Leave this page?" })).getByRole(
        "button",
        { name: "Stay" },
      ),
    );

    expect(screen.getByLabelText("Why it does not apply to this deployment")).toHaveValue(
      "Not a hazard.",
    );
  });

  it("asks before the back button leaves a reason to revoke", async () => {
    answerTheTeam({
      ...TEAM_DETAIL,
      decisions: { ...NO_DECISIONS, standing: { "C-002": SAMPLE_EXCLUSION } },
    });
    const router = show(ROW, RUN);

    await userEvent.click(await screen.findByRole("button", { name: "Change this decision" }));
    await userEvent.type(screen.getByLabelText("Why you are changing this decision"), "x");
    await act(() => router.navigate(-1));

    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeVisible();
    expect(router.state.location.pathname).toBe(ROW);
  });

  it("moves to the add form without asking once adding is chosen", async () => {
    answerTheTeam();
    const router = show(ROW);

    await userEvent.click(
      await screen.findByLabelText("Add it to the hazard log as a new hazard"),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`${ROW}/add`));
    expect(screen.queryByRole("dialog", { name: "Leave this page?" })).toBeNull();
  });

  it("leaves at once after revoking, with the fresh form untouched", async () => {
    const get = answerTheTeam({
      ...TEAM_DETAIL,
      decisions: { ...NO_DECISIONS, standing: { "C-002": SAMPLE_EXCLUSION } },
    });
    vi.spyOn(api, "post").mockImplementation(() => {
      get.mockImplementation((path: string) =>
        Promise.resolve(
          /\/extractions\//.test(path) ? { ...TEAM_DETAIL, head_sha: "e".repeat(40) } : FILE,
        ),
      );
      return Promise.resolve({
        decision: { ...SAMPLE_EXCLUSION, decision: "revoked", reason: "It is a hazard." },
        hazard: null,
        head_sha: "e".repeat(40),
      });
    });
    const router = show(ROW);

    await userEvent.click(await screen.findByRole("button", { name: "Change this decision" }));
    await userEvent.type(
      screen.getByLabelText("Why you are changing this decision"),
      "Hazard.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Revoke this decision" }));
    await screen.findByLabelText("Leave it out, with a reason");
    await userEvent.click(documentLink());

    await waitFor(() => expect(router.state.location.pathname).not.toBe(ROW));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says a decision is still being sent when a link is followed during it", async () => {
    answerTheTeam();
    vi.spyOn(api, "post").mockReturnValue(new Promise(() => {}));
    show(ROW);

    await leaveOut("Not a hazard.");
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));
    await userEvent.click(documentLink());

    expect(await screen.findByText(SAVE_IN_PROGRESS_MESSAGE)).toBeVisible();
  });

  it("stays after a decision that answers once more was typed, keeping the newer words", async () => {
    answerTheTeam();
    let answer = () => {};
    const post = vi.spyOn(api, "post").mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(EXCLUDED);
        }),
    );
    const router = show(ROW);

    await leaveOut("Not a hazard.");
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));
    await waitFor(() => expect(post).toHaveBeenCalledOnce());
    const reason = screen.getByLabelText("Why it does not apply to this deployment");
    await userEvent.type(reason, " Checked twice.");
    await act(async () => answer());

    const message = await screen.findByText(NEWER_EDITS_NOT_SAVED);

    expectDirectlyBelowTitle(
      message.closest<HTMLElement>("[data-testid=form-status]") ?? message,
    );
    expect(router.state.location.pathname).toBe(ROW);
    expect(reason).toHaveValue("Not a hazard. Checked twice.");
    expect(screen.getByRole("link", { name: /Open the row as it is now/ })).toHaveAttribute(
      "href",
      ROW,
    );
    // No second decision from the same draft.
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));
    expect(post).toHaveBeenCalledOnce();
  });
});

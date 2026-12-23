/**
 * The workshop page (ADR 0019): its trail in the side bar, every detail
 * recorded, writing and editing the minutes against the version read, a
 * conflict that keeps the draft, no editor for a reader, and a workshop
 * that does not exist.
 */

import { MantineProvider } from "@mantine/core";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "../api/client";
import type { WorkshopMinutes } from "../api/types";
import { SAMPLE_HTML_PART } from "../components/markdown-editor/sampleDocument";
import type { SaveEntry } from "../components/markdown-editor/blocks";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { PageMessageProvider } from "../components/page-message";
import {
  NO_MINUTES,
  SAMPLE_FILE,
  SAMPLE_HEAD,
  SAMPLE_MINUTES_READING,
  SAMPLE_WORKSHOP_MINUTES,
} from "../test/safetyFile";
import { expectDirectlyBelowTitle } from "../test/test-utils";
import { WorkshopPage } from "./WorkshopPage";

const slug = SAMPLE_FILE.slug;
const here = `/safety-files/${slug}/workshops/1`;
const SAVED_HEAD = "f".repeat(40);

afterEach(() => {
  vi.restoreAllMocks();
});

function show(path = here) {
  const router = createMemoryRouter(
    [
      {
        path: "/safety-files/:slug/workshops/:number",
        element: (
          <NavSublinkProvider>
            <SideNav onSignOut={() => undefined} />
            <PageMessageProvider>
              <WorkshopPage />
            </PageMessageProvider>
          </NavSublinkProvider>
        ),
      },
    ],
    { initialEntries: [path] },
  );

  render(
    <MantineProvider>
      <RouterProvider router={router} />
    </MantineProvider>,
  );

  return router;
}

/** Types a paragraph at the start of the open editor. */
function typeIntoEditor(words: string) {
  act(() => {
    const dom = document.querySelector(".ProseMirror");

    if (dom === null || !("editor" in dom) || !(dom.editor instanceof Editor)) {
      throw new Error("No editor on the page");
    }
    dom.editor.commands.insertContentAt(0, {
      type: "paragraph",
      content: [{ type: "text", text: words }],
    });
  });
}

describe("the workshop page", () => {
  it("shows its trail: Safety files, the file, Workshops, the workshop", async () => {
    vi.spyOn(api, "get").mockResolvedValue(SAMPLE_WORKSHOP_MINUTES);
    show();

    const nav = within(await screen.findByRole("navigation"));
    const current = await nav.findByRole("link", { name: "Go-live hazard workshop" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current).toHaveAttribute("href", here);
    expect(nav.getByRole("link", { name: "Workshops" })).toHaveAttribute(
      "href",
      `/safety-files/${slug}/workshops`,
    );
    expect(nav.getByRole("link", { name: SAMPLE_FILE.name })).toBeInTheDocument();
  });

  it("is titled by the workshop and shows every detail and its minutes", async () => {
    vi.spyOn(api, "get").mockResolvedValue(SAMPLE_WORKSHOP_MINUTES);
    show();

    expect(
      await screen.findByRole("heading", { level: 1, name: "Go-live hazard workshop" }),
    ).toBeVisible();
    expect(screen.getByText("Fictional Visitor from the supplier")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Outcome" })).toBeVisible();
  });

  it("writes minutes in the editor, saved against the version read", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "get").mockResolvedValue(NO_MINUTES);
    const put = vi.spyOn(api, "put").mockResolvedValue({
      ...SAMPLE_WORKSHOP_MINUTES,
      head_sha: SAVED_HEAD,
    } satisfies WorkshopMinutes);
    show();

    await user.click(await screen.findByRole("button", { name: "Write minutes" }));
    expect(screen.getByText("Do not enter patient data")).toBeVisible();
    typeIntoEditor("Two new hazards were raised.");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(put).toHaveBeenCalledOnce());
    const [path, body] = put.mock.calls[0] ?? [];
    expect(path).toBe(`/safety-files/${slug}/workshops/1/minutes/`);
    expect(body).toMatchObject({ expected_head: SAMPLE_HEAD });
    expect((body as { entries: SaveEntry[] }).entries).toHaveLength(1);

    expect(await screen.findByText("Minutes saved")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Outcome" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Edit minutes" })).toBeVisible();
  });

  it("edits minutes already written, keeping the parts left alone", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "get").mockResolvedValue(SAMPLE_WORKSHOP_MINUTES);
    const put = vi
      .spyOn(api, "put")
      .mockResolvedValue({ ...SAMPLE_WORKSHOP_MINUTES, head_sha: SAVED_HEAD });
    show();

    await user.click(await screen.findByRole("button", { name: "Edit minutes" }));
    const part = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(
        `[data-locked-part="${String(SAMPLE_HTML_PART)}"]`,
      );
      if (!found) throw new Error("The locked part is not drawn");
      return found;
    });
    await user.click(within(part).getByRole("button", { name: "Delete this part" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Delete this part?" })).getByRole(
        "button",
        { name: "Delete this part" },
      ),
    );
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(put).toHaveBeenCalledOnce());
    const entries = (put.mock.calls[0]?.[1] as { entries: SaveEntry[] }).entries;
    expect(entries.some((entry) => "kept" in entry)).toBe(true);
  });

  it("keeps the draft and says so directly below the title when somebody saved first", async () => {
    const user = userEvent.setup();
    vi.spyOn(api, "get").mockResolvedValue(NO_MINUTES);
    vi.spyOn(api, "put").mockRejectedValue(new ApiError(409, "Changed."));
    show();

    await user.click(await screen.findByRole("button", { name: "Write minutes" }));
    typeIntoEditor("Kept after the conflict.");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expectDirectlyBelowTitle(await screen.findByRole("alert"));
    expect(screen.getByText("Kept after the conflict.")).toBeInTheDocument();
  });

  it("offers a reader no editor", async () => {
    vi.spyOn(api, "get").mockResolvedValue({
      ...SAMPLE_WORKSHOP_MINUTES,
      can_edit: false,
      editing: null,
      reading: SAMPLE_MINUTES_READING,
    } satisfies WorkshopMinutes);
    show();

    expect(await screen.findByRole("heading", { name: "Outcome" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /minutes/ })).toBeNull();
  });

  it("offers no editor, and says why, when Turva cannot open the minutes for editing", async () => {
    const why = "Turva cannot divide this document into parts it can check.";
    vi.spyOn(api, "get").mockResolvedValue({
      ...SAMPLE_WORKSHOP_MINUTES,
      editing: { blocks: null, unavailable: why, marks: false, callouts: true },
    } satisfies WorkshopMinutes);
    show();

    expect(await screen.findByText(why)).toBeVisible();
    expect(screen.queryByRole("button", { name: /minutes/ })).toBeNull();
  });

  it("says a workshop that does not exist could not be loaded", async () => {
    vi.spyOn(api, "get").mockRejectedValue(new ApiError(404, "Not found."));
    show(`/safety-files/${slug}/workshops/9`);

    expect(await screen.findByText("Could not load that workshop")).toBeVisible();
    expect(
      screen.getByText("That workshop does not exist, or you do not have access to it."),
    ).toBeVisible();
  });

  it("asks nothing of Turva for an address that is not a workshop number", async () => {
    const get = vi.spyOn(api, "get");
    show(`/safety-files/${slug}/workshops/..`);

    expect(await screen.findByText("Could not load that workshop")).toBeVisible();
    expect(get).not.toHaveBeenCalled();
  });
});

/**
 * The safety file settings page: the NDA setting (ADR 0011), on a page of its
 * own, changed only by a CSO named on the team, at the version the page opened.
 */

import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { api, ApiError } from "../api/client";
import type { SafetyFileSettings } from "../api/types";
import NavSublinkProvider from "../components/navigation/NavSublinkProvider";
import SideNav from "../components/navigation/SideNav";
import { SAMPLE_HEAD } from "../test/safetyFile";
import { SafetyFileSettingsPage } from "./SafetyFileSettingsPage";

afterEach(() => vi.restoreAllMocks());

const NAME = "BP@Home remote blood pressure monitoring";

const SETTINGS: SafetyFileSettings = {
  file_name: NAME,
  slug: "bp-at-home",
  has_team: true,
  under_nda: false,
  can_set_nda: true,
  head_sha: SAMPLE_HEAD,
};

function show(settings: SafetyFileSettings = SETTINGS) {
  vi.spyOn(api, "get").mockResolvedValue(settings);
  render(
    // No transitions, so a confirmation is visible as soon as it opens.
    <MantineProvider env="test">
      <MemoryRouter initialEntries={["/safety-files/bp-at-home/settings"]}>
        <NavSublinkProvider>
          <SideNav onSignOut={() => undefined} />
          <Routes>
            <Route path="/safety-files/:slug/settings" element={<SafetyFileSettingsPage />} />
            <Route path="/safety-files/:slug" element={<p>The safety file</p>} />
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

it("leads its title with the file's name, and names its place in the side bar", async () => {
  show();

  expect(
    await screen.findByRole("heading", { level: 1, name: `${NAME}: Safety file settings` }),
  ).toBeVisible();
  expect(trail()).toEqual([
    ["Safety files", "/safety-files"],
    [NAME, "/safety-files/bp-at-home"],
    ["Safety file settings", "/safety-files/bp-at-home/settings"],
  ]);
});

it("marks the file as under an NDA at the version the page opened", async () => {
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValue({ under_nda: true, head_sha: "e".repeat(40) });
  show();

  await userEvent.click(await screen.findByRole("button", { name: "Mark it as under an NDA" }));
  await userEvent.click(await screen.findByRole("button", { name: "Mark it" }));

  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/safety-files/bp-at-home/confidentiality/", {
      expected_head: SAMPLE_HEAD,
      under_nda: true,
      reason: "",
    }),
  );
  expect(
    await screen.findByText(/This file is under a non-disclosure agreement/),
  ).toBeVisible();
});

it("sends a second change at the version the first one made", async () => {
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValueOnce({ under_nda: true, head_sha: "e".repeat(40) })
    .mockResolvedValueOnce({ under_nda: false, head_sha: "f".repeat(40) });
  show();

  await userEvent.click(await screen.findByRole("button", { name: "Mark it as under an NDA" }));
  await userEvent.click(await screen.findByRole("button", { name: "Mark it" }));
  await userEvent.click(await screen.findByRole("button", { name: "Take it out of the NDA" }));
  await userEvent.type(
    await screen.findByLabelText(/Why it is no longer under an NDA/),
    "The agreement has ended.",
  );
  await userEvent.click(screen.getByRole("button", { name: "Take it out" }));

  await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  expect(post).toHaveBeenLastCalledWith("/safety-files/bp-at-home/confidentiality/", {
    expected_head: "e".repeat(40),
    under_nda: false,
    reason: "The agreement has ended.",
  });
});

it("asks no reason to mark a file as under an NDA", async () => {
  show();

  await userEvent.click(await screen.findByRole("button", { name: "Mark it as under an NDA" }));

  expect(await screen.findByText(/only when a supplier's terms require it/)).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("asks why before taking a file out of the NDA, and sends nothing without a reason", async () => {
  const post = vi.spyOn(api, "post");
  show({ ...SETTINGS, under_nda: true });

  await userEvent.click(await screen.findByRole("button", { name: "Take it out of the NDA" }));
  await userEvent.click(await screen.findByRole("button", { name: "Take it out" }));

  expect(await screen.findByText("Say why this file is no longer under an NDA.")).toBeVisible();
  expect(post).not.toHaveBeenCalled();
});

it("keeps the reason when a change is refused", async () => {
  vi.spyOn(api, "post").mockRejectedValue(new ApiError(409, "Stale.", {}));
  show({ ...SETTINGS, under_nda: true });

  await userEvent.click(await screen.findByRole("button", { name: "Take it out of the NDA" }));
  const reason = await screen.findByRole("textbox", {
    name: /Why it is no longer under an NDA/,
  });
  await userEvent.type(reason, "Agreed.");
  await userEvent.click(screen.getByRole("button", { name: "Take it out" }));

  expect(await screen.findByText(/changed after you opened this page/)).toBeVisible();
  expect(reason).toHaveValue("Agreed.");
});

it("says when the file changed first, and changes nothing", async () => {
  vi.spyOn(api, "post").mockRejectedValue(new ApiError(409, "Stale.", {}));
  show();

  await userEvent.click(await screen.findByRole("button", { name: "Mark it as under an NDA" }));
  await userEvent.click(await screen.findByRole("button", { name: "Mark it" }));

  expect(await screen.findByText(/changed after you opened this page/)).toBeVisible();
  expect(
    screen.getByText("This file is not under a non-disclosure agreement (NDA)."),
  ).toBeVisible();
});

it("shows anyone else whether it is on, with nothing to press", async () => {
  show({ ...SETTINGS, under_nda: true, can_set_nda: false });

  expect(
    await screen.findByText(/This file is under a non-disclosure agreement/),
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: /NDA/ })).toBeNull();
});

it("says a file without a team has no settings yet, and points to the team page", async () => {
  show({ ...SETTINGS, has_team: false, can_set_nda: false });

  expect(await screen.findByText(/has no clinical safety team yet/)).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Confidentiality" })).toBeNull();
  expect(screen.getByRole("link", { name: "clinical safety team page" })).toHaveAttribute(
    "href",
    "/safety-files/bp-at-home/team",
  );
});

it("has no back button, since the side bar's trail leads back to the safety file", async () => {
  show();

  expect(await screen.findByRole("heading", { name: "Confidentiality" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Back to the safety file" })).toBeNull();
  expect(screen.getByRole("link", { name: NAME })).toHaveAttribute(
    "href",
    "/safety-files/bp-at-home",
  );
});

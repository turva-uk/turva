import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SafetyFile } from "../api/types";
import { SAMPLE_FILE } from "../test/safetyFile";
import { renderWithRouter } from "../test/test-utils";
import { SafetyFilesPage } from "./SafetyFilesPage";

const file = SAMPLE_FILE;

function answer(files: SafetyFile[]) {
  const fetcher = vi.fn<(url: string) => Promise<Response>>(
    async () =>
      new Response(JSON.stringify(files), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetcher);

  return fetcher;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SafetyFilesPage", () => {
  it("lists the files in a table named for a screen reader", async () => {
    const fetcher = answer([file]);
    renderWithRouter(<SafetyFilesPage />);

    await screen.findByText(file.name);
    const table = screen.getByRole("table", { name: "Safety files" });

    expect(table).toHaveTextContent(file.name);
    expect(table).toHaveTextContent(file.organisation);
    expect(fetcher.mock.calls[0]?.[0]).toMatch(/\/safety-files\/$/);
  });

  it("offers a card to create the first safety file, in place of an empty table", async () => {
    answer([]);
    renderWithRouter(<SafetyFilesPage />);

    // The table's bar, with its icon, shows while the files load, so wait
    // for the card itself.
    expect(
      await screen.findByRole("heading", { name: "You have no safety files yet" }),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Create safety file" })).toHaveTextContent(
      "Create safety file",
    );
    expect(
      screen.getByText(
        "A safety file holds the hazards, risk assessments, mitigations and safety case for one system.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("table", { name: "Safety files" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open search" })).not.toBeInTheDocument();
    // What a safety file is, not how Turva stores it.
    expect(screen.queryByText(/Git/)).not.toBeInTheDocument();
  });

  it("goes to the create form from the card", async () => {
    answer([]);
    renderWithRouter(<SafetyFilesPage />, { initialRoute: "/safety-files" });

    await screen.findByRole("heading", { name: "You have no safety files yet" });
    await userEvent.click(screen.getByRole("button", { name: "Create safety file" }));

    expect(window.location.pathname).toBe("/safety-files/new");
  });

  it("shows the table, not the card, once there is a file", async () => {
    answer([file]);
    renderWithRouter(<SafetyFilesPage />);

    await screen.findByText(file.name);

    expect(
      screen.queryByRole("heading", { name: "You have no safety files yet" }),
    ).not.toBeInTheDocument();
  });

  it("puts the create button in the table's bar, not the page heading", async () => {
    answer([file]);
    renderWithRouter(<SafetyFilesPage />);

    const create = await screen.findByRole("button", { name: "Create safety file" });
    const heading = screen.getByRole("heading", { level: 1, name: "Your safety files" });

    const bar = create.closest(".mantine-Group-root");

    expect(bar).toContainElement(screen.getByRole("button", { name: "Open search" }));
    expect(bar).not.toContainElement(heading);
  });

  it("shows the create button as a file icon with no words, and says what it does in a tooltip", async () => {
    answer([file]);
    renderWithRouter(<SafetyFilesPage />);

    const create = await screen.findByRole("button", { name: "Create safety file" });

    expect(create).toHaveTextContent("");
    expect(create.querySelector("svg.tabler-icon-file-plus")).not.toBeNull();
    expect(screen.queryByText("Create safety file")).not.toBeInTheDocument();

    await userEvent.hover(create);

    expect(await screen.findByText("Create safety file")).toBeInTheDocument();
  });

  it("keeps the create button while the files load", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    renderWithRouter(<SafetyFilesPage />);

    expect(screen.getByRole("button", { name: "Create safety file" })).toBeInTheDocument();
  });
});

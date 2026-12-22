import { defineConfig, devices } from "@playwright/test";

/**
 * Takes the screenshots the in-app guides show.
 *
 * A build step, not a test of the app: no test suite and no CI job runs
 * it. Run it with `just guide-screenshots`, which starts a throwaway stack
 * for it and points `E2E_BASE_URL` at that stack's frontend. The images
 * are committed under `public/guides/`, with their highlights in
 * `src/guides/highlights.json`.
 */
export default defineConfig({
  testDir: "./e2e/guides",
  // One at a time, in order, as the user stories are taken.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env["CI"],
  retries: 0,
  // A guide walks a whole task, page after page.
  timeout: 120_000,
  reporter: "list",
  use: {
    baseURL: process.env["E2E_BASE_URL"] ?? "http://127.0.0.1:5173",
    trace: "retain-on-failure",
    actionTimeout: 15_000,
  },
  projects: [
    {
      name: "guides",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        // Double density, as the user stories are, so the pictures stay
        // sharp on a high-resolution screen.
        deviceScaleFactor: 2,
        colorScheme: "light",
      },
    },
  ],
});

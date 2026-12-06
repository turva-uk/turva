import { defineConfig, devices } from "@playwright/test";

/**
 * Takes the screenshots the Storybook user stories show.
 *
 * A build step, not a test of the app: no test suite and no CI job runs
 * it. Run it with `just user-story-screenshots`, which starts a throwaway
 * stack for it and points `E2E_BASE_URL` at that stack's frontend. The
 * images are committed under `public/user-stories/`, because Storybook
 * builds in CI with no app running to photograph.
 */
export default defineConfig({
  testDir: "./e2e/user-stories",
  // One at a time, in order: a story writes what it shows, and a later
  // story may build on an earlier one.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env["CI"],
  retries: 0,
  // A story walks a whole journey, page after page.
  timeout: 120_000,
  reporter: "list",
  use: {
    baseURL: process.env["E2E_BASE_URL"] ?? "http://127.0.0.1:5173",
    trace: "retain-on-failure",
    // A step that cannot find its field fails in seconds, not at the
    // story's two-minute limit.
    actionTimeout: 15_000,
  },
  projects: [
    {
      name: "user-stories",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        // Double density, sharp enough to show clients on a high-resolution
        // screen. The pre-commit hook allows these pictures more than the
        // 500 KB it allows any other new file.
        deviceScaleFactor: 2,
        colorScheme: "light",
      },
    },
  ],
});

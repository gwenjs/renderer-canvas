import path from "node:path";
import { defineConfig } from "@playwright/test";

const root = path.resolve(import.meta.dirname, "../..");

export default defineConfig({
  testDir: ".",
  outputDir: path.join(root, "test-results"),
  testMatch: "**/*.pw.ts",
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4190", browserName: "chromium", trace: "retain-on-failure" },
  webServer: {
    command: "node scripts/e2e-game.mjs app-empty 4190",
    cwd: root,
    url: "http://127.0.0.1:4190/",
    timeout: 120_000,
    reuseExistingServer: false,
  },
});

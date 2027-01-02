/** The same as the suite, for WebKit, with the games started once by `run.mjs`. */
import path from "node:path";
import { defineConfig } from "@playwright/test";
import e2e from "../tests/e2e/playwright.config.js";

export default defineConfig({
  ...e2e,
  testDir: path.resolve(import.meta.dirname, "../tests/e2e"),
  webServer: [],
});

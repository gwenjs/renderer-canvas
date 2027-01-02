/** The configuration of the bench, with one file and one game. */
import { defineConfig } from "@playwright/test";
import bench from "../tests/bench/playwright.config.js";

export default defineConfig({
  ...bench,
  testDir: "..",
  testMatch: ["study/cost.pw.ts", "tests/bench/backdrop.pw.ts"],
  webServer: [bench.webServer ?? []]
    .flat()
    .filter(({ command }) => command?.includes("app-backdrop")),
});

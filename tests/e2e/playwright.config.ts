import path from "node:path";
import { defineConfig } from "@playwright/test";

const root = path.resolve(import.meta.dirname, "../..");
/** What each browser does its own way: an SVG, a pattern that is enlarged, and the sides of a tile. */
const ELSEWHERE = [
  "**/svg-size.pw.ts",
  "**/svg-repeat.pw.ts",
  "**/svg-stretch.pw.ts",
  "**/repeat.pw.ts",
  "**/backdrop*.pw.ts",
];

export default defineConfig({
  testDir: ".",
  outputDir: path.join(root, "test-results"),
  testMatch: "**/*.pw.ts",
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4190", browserName: "chromium", trace: "retain-on-failure" },
  projects: [
    { name: "chromium" },
    { name: "firefox", testMatch: ELSEWHERE, use: { browserName: "firefox" } },
    {
      name: "webkit",
      testMatch: [...ELSEWHERE, "**/lost.pw.ts", "**/own-browser.pw.ts"],
      use: { browserName: "webkit" },
    },
  ],
  // The empty game on the base URL, the board of looks, the texts, a game in an element of its page,
  // a game on a development server, the maps of tiles, then one with physics.
  webServer: [
    { fixture: "app-empty", port: 4190 },
    { fixture: "app-board", port: 4191 },
    { fixture: "app-hud", port: 4195 },
    { fixture: "app-embedded", port: 4196 },
    { fixture: "app-linked", port: "4194 dev" },
    { fixture: "app-backdrop", port: 4198 },
    { fixture: "app-level", port: 4199 },
  ].map(({ fixture, port }) => ({
    command: `node scripts/e2e-game.mjs ${fixture} ${port}`,
    cwd: root,
    // Not `url`: any program that answers there during the build would count as the game.
    wait: { stdout: /The game is ready/ },
    timeout: 120_000,
    // A game is a copy in a temporary folder: let it take the folder away.
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  })),
});

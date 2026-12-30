import path from "node:path";
import { defineConfig } from "@playwright/test";
import e2e from "../e2e/playwright.config.js";

/**
 * `pnpm test:family`: one game drawn by this package, then by `@gwenjs/renderer-html`. That one is
 * not on npm for this framework: the CI builds it from its repository and adds it before this suite.
 */
export default defineConfig({
  ...e2e,
  testDir: ".",
  webServer: [
    { VISUAL: "@gwenjs/renderer-canvas", port: 4192 },
    { VISUAL: "@gwenjs/renderer-html", port: 4193 },
  ].map(({ VISUAL, port }) => ({
    command: `node scripts/e2e-game.mjs app-family ${port}`,
    cwd: path.resolve(import.meta.dirname, "../.."),
    env: { VISUAL },
    url: `http://127.0.0.1:${port}/`,
    timeout: 120_000,
    // As in the other suite: the game takes its folder away.
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    reuseExistingServer: false,
  })),
});

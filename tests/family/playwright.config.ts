import path from "node:path";
import { defineConfig } from "@playwright/test";
import e2e from "../e2e/playwright.config.js";

/**
 * `pnpm test:family`: a game with `@gwenjs/renderer-html` on this renderer. That one is not on npm for this
 * framework: the CI builds it from its repository and adds it before this suite.
 */
export default defineConfig({
  ...e2e,
  testDir: ".",
  webServer: {
    command: "node scripts/e2e-game.mjs app-body 4199",
    cwd: path.resolve(import.meta.dirname, "../.."),
    wait: { stdout: /The game is ready/ },
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  },
});

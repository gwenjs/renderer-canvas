import path from "node:path";
import { defineConfig } from "@playwright/test";
import e2e from "../e2e/playwright.config.js";

/**
 * `pnpm bench`: what a frame costs, in work, in time and in memory. A limit compares two values of one run. It
 * needs `@gwenjs/renderer-html`. That one is not on npm for this framework: the CI builds it from its
 * repository and adds it before this suite. The browser draws with the processor, as on the CI. `BENCH_CHANNEL=chromium pnpm bench` takes the whole Chromium, which draws with the graphics card.
 */
export default defineConfig({
  ...e2e,
  testDir: ".",
  timeout: 300_000,
  use: {
    ...e2e.use,
    // It takes pictures of the page while the clock runs.
    trace: "off",
    channel: process.env.BENCH_CHANNEL,
    // The browser makes the next frame as soon as it can, not at the pace of the screen.
    launchOptions: { args: ["--disable-gpu-vsync", "--disable-frame-rate-limit"] },
  },
  webServer: [
    { VISUAL: "@gwenjs/renderer-canvas", port: 4192 },
    { VISUAL: "@gwenjs/renderer-html", port: 4193 },
  ].map(({ VISUAL, port }) => ({
    command: `node scripts/e2e-game.mjs app-crowd ${port}`,
    cwd: path.resolve(import.meta.dirname, "../.."),
    env: { VISUAL },
    url: `http://127.0.0.1:${port}/`,
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    reuseExistingServer: false,
  })),
});

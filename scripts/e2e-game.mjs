#!/usr/bin/env node
/**
 * Serve one fixture game with the real gwen() plugin: its production build, or with `dev` the
 * development server of Vite.
 *
 *   node scripts/e2e-game.mjs <fixture> <port> [dev]
 *
 * The Playwright config starts it as a web server. Run `pnpm build` first: the game installs the
 * built package. It is copied out of this repository: a file of this folder that imports
 * `@gwenjs/renderer-canvas/visual` gets the one of the folder, not the one that is installed.
 */
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gwen } from "@gwenjs/vite";
import { build, createServer, preview } from "vite";

const root = resolve(import.meta.dirname, "..");
const [fixture, port, dev] = process.argv.slice(2);
const app = realpathSync(mkdtempSync(join(tmpdir(), "renderer-canvas-e2e-")));
// Also after a build that fails, and after a signal while it runs.
process.on("exit", () => rmSync(app, { recursive: true, force: true }));
process.on("SIGTERM", () => process.exit(0));
process.on("SIGINT", () => process.exit(0));
const installed = join(app, "node_modules/@gwenjs");
cpSync(join(root, "fixtures", fixture), app, { recursive: true });
mkdirSync(installed, { recursive: true });
for (const name of readdirSync(join(root, "node_modules/@gwenjs"))) {
  symlinkSync(realpathSync(join(root, "node_modules/@gwenjs", name)), join(installed, name), "dir");
}
for (const file of ["package.json", "dist"]) {
  cpSync(join(root, file), join(installed, "renderer-canvas", file), { recursive: true });
}

const base = { root: app, configFile: false, plugins: gwen({ root: app }) };
const listen = { host: "127.0.0.1", port: Number(port), strictPort: true };
let server;
if (dev === "dev") {
  server = await createServer({ ...base, server: { ...listen, fs: { allow: [app, root] } } });
  await server.listen();
} else {
  await build({ ...base, logLevel: "warn", mode: "production" });
  server = await preview({ root: app, configFile: false, preview: listen });
}
server.printUrls();
// The Playwright config waits for this line.
console.log("The game is ready");

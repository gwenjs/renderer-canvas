import { defineConfig } from "@gwenjs/app";
import rendererCanvas from "@gwenjs/renderer-canvas/module";
import rendererHtml from "@gwenjs/renderer-html/module";

/**
 * One crowd, built once for each renderer: `VISUAL` is the name of the package that draws it. The other
 * one is not installed: its plugin changes the time of a frame, even when it draws nothing.
 */
const html = process.env.VISUAL === "@gwenjs/renderer-html";

export default defineConfig({
  mainScene: "crowd",
  modules: [html ? rendererHtml() : rendererCanvas()],
});

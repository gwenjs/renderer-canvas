import { defineConfig } from "@gwenjs/app";
import rendererCanvas from "@gwenjs/renderer-canvas/module";
import rendererHtml from "@gwenjs/renderer-html/module";

/** One game, built once for each renderer: `VISUAL` is the name of the package that draws it. */
const { VISUAL = "" } = process.env;

export default defineConfig({
  mainScene: "gallery",
  modules: [rendererCanvas(), rendererHtml()],
  contracts: { visual: VISUAL, hud: VISUAL },
});

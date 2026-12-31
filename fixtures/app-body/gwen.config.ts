import { defineConfig } from "@gwenjs/app";
import rendererCanvas from "@gwenjs/renderer-canvas/module";
import rendererHtml from "@gwenjs/renderer-html/module";

export default defineConfig({
  mainScene: "pair",
  modules: [rendererCanvas(), rendererHtml()],
  contracts: { visual: "@gwenjs/renderer-canvas" },
});

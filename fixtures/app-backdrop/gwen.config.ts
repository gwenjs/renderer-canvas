import { join } from "node:path";
import { defineConfig } from "@gwenjs/app";
import rendererCanvas from "@gwenjs/renderer-canvas/module";

export default defineConfig({
  mainScene: "world",
  modules: [rendererCanvas()],
  // The package does not give this file to the games yet.
  vite: {
    resolve: {
      alias: {
        "#backdrop": join(
          import.meta.dirname,
          "node_modules/@gwenjs/renderer-canvas/dist/backdrop.js",
        ),
      },
    },
  },
});

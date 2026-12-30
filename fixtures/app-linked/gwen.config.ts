import { defineConfig } from "@gwenjs/app";
import rendererCanvas from "@gwenjs/renderer-canvas/module";

export default defineConfig({ mainScene: "linked", modules: [rendererCanvas()] });

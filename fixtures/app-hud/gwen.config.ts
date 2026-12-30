import { defineConfig } from "@gwenjs/app";
import rendererCanvas from "@gwenjs/renderer-canvas/module";

// Over 100, the usual place of the texts: they are still in front of the pictures.
export default defineConfig({ mainScene: "level", modules: [rendererCanvas({ order: 150 })] });

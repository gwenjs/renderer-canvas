import { defineConfig } from "@gwenjs/app";
import physics2d from "@gwenjs/physics2d/module";
import rendererCanvas from "@gwenjs/renderer-canvas/module";

export default defineConfig({ mainScene: "level", modules: [rendererCanvas(), physics2d()] });

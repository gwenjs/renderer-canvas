import { defineConfig } from "@gwenjs/app";
import renderer from "@gwenjs/renderer-canvas/module";

export default defineConfig({ modules: [renderer()], mainScene: "main" });

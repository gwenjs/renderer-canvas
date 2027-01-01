import { defineGwenModule } from "@gwenjs/kit/module";
import { validateOptions } from "./options.js";
import type { CanvasRendererOptions } from "./types.js";

export type { CanvasRendererOptions } from "./types.js";

/** The build side of the package: `modules: [rendererCanvas()]` in `gwen.config.ts`. */
export default defineGwenModule<CanvasRendererOptions>({
  meta: { name: "@gwenjs/renderer-canvas", configKey: "rendererCanvas" },
  implements: {
    backdrop: "@gwenjs/renderer-canvas/backdrop",
    hud: "@gwenjs/renderer-canvas/hud",
    visual: "@gwenjs/renderer-canvas/visual",
  },
  validate: validateOptions,
  setup(options, kit) {
    kit.addPlugin({
      src: "@gwenjs/renderer-canvas",
      export: "CanvasRendererPlugin",
      name: "@gwenjs/renderer-canvas",
      provides: ["renderer:canvas"],
      options,
    });
  },
});

import { definePlugin } from "@gwenjs/kit/plugin";
import type { LayerHost } from "@gwenjs/schema";
import { validateOptions } from "./options.js";
import { createCanvasService } from "./service.js";
import type { CanvasRendererOptions } from "./types.js";

const DEFAULTS: Required<CanvasRendererOptions> = { order: 0 };

/** Draws the game on one canvas, in 2D. The module of the package installs it. */
export const CanvasRendererPlugin = definePlugin(
  { provides: ["renderer:canvas"], options: { defaults: DEFAULTS, validate: validateOptions } },
  ({ order }) => {
    let host: LayerHost | undefined;
    return {
      name: "@gwenjs/renderer-canvas",
      requires: { services: ["layerManager", "screenService", "transform:2d", "viewportManager"] },
      setup(engine) {
        const service = createCanvasService(order, engine);
        engine.provide("renderer:canvas", service);
        host = engine.inject("layerManager");
        host.register(service);
      },
      teardown() {
        host?.unregister("renderer:canvas");
        host = undefined;
      },
    };
  },
);

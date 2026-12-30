import type { SurfaceRendererService } from "@gwenjs/schema";

/** Options of the module and of the plugin. */
export interface CanvasRendererOptions {
  /** Its place among the layers of the page: a whole number, 0 by default. Higher is in front. */
  readonly order?: number;
}

/** The service `renderer:canvas`: one canvas, drawn in 2D. */
export interface CanvasRendererService extends SurfaceRendererService {}

declare module "@gwenjs/schema" {
  interface GwenProvides {
    "renderer:canvas": CanvasRendererService;
  }
}

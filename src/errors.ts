import { GwenError } from "@gwenjs/schema";

/** Error codes of the package. */
export const RendererCanvasErrorCodes = {
  CONTEXT_UNAVAILABLE: "RENDERER_CANVAS:CONTEXT_UNAVAILABLE",
  NOT_MOUNTED: "RENDERER_CANVAS:NOT_MOUNTED",
  TWO_COPIES: "RENDERER_CANVAS:TWO_COPIES",
} as const;

export type RendererCanvasErrorCode =
  (typeof RendererCanvasErrorCodes)[keyof typeof RendererCanvasErrorCodes];

const HINTS: Record<RendererCanvasErrorCode, string> = {
  "RENDERER_CANVAS:CONTEXT_UNAVAILABLE":
    "Run in a browser that draws in 2D on a canvas, and close the pages that hold many canvases.",
  "RENDERER_CANVAS:NOT_MOUNTED":
    "Read it while the engine runs with the plugin. If it does, the mount failed: see engine.errors.",
  "RENDERER_CANVAS:TWO_COPIES":
    "Keep one copy: `npm ls @gwenjs/renderer-canvas` (or `pnpm why`, `yarn why`) shows who asks for it.",
};

/** Error of `@gwenjs/renderer-canvas`. Its `code` starts with `RENDERER_CANVAS:`. */
export class GwenRendererCanvasError extends GwenError {
  static readonly docsBase = "https://gwenjs.github.io/renderer-canvas";

  constructor(code: RendererCanvasErrorCode, what: string, composable: string) {
    super(code, what, { composable, hint: __GWEN_DEV__ ? HINTS[code] : undefined });
    this.name = "GwenRendererCanvasError";
  }
}

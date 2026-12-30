import type { GwenConfigIssue } from "@gwenjs/schema";
import type { CanvasRendererOptions } from "./types.js";

/** The wrong options, for the build of the game and for `engine.use()`. */
export function validateOptions({
  order = 0,
}: Readonly<CanvasRendererOptions>): readonly GwenConfigIssue[] {
  // It is a `z-index` of 32 bits, and the texts are one above. The browser ignores 0.5.
  if ((order | 0) === order && order < 2 ** 31 - 1) return [];
  return [
    {
      path: "order",
      expected: "a whole number from -2147483648 to 2147483646",
      received: String(order),
      owner: "@gwenjs/renderer-canvas",
    },
  ];
}

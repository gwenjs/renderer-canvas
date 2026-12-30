import type { GwenConfigIssue } from "@gwenjs/schema";
import type { CanvasRendererOptions } from "./types.js";

/** The wrong options, for the build of the game and for `engine.use()`. */
export function validateOptions({
  order = 0,
}: Readonly<CanvasRendererOptions>): readonly GwenConfigIssue[] {
  // It is a `z-index`: the browser ignores 0.5, and changes a number over 32 bits.
  if ((order | 0) === order) return [];
  return [
    {
      path: "order",
      expected: "a whole number from -2147483648 to 2147483647",
      received: String(order),
      owner: "@gwenjs/renderer-canvas",
    },
  ];
}

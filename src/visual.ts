/**
 * The boxes that a game asks for, drawn on the canvas. The rules are those of `#gwen/visual`.
 *
 * @module
 */
import type { VisualEntry } from "@gwenjs/schema";

export type { BoxLook, HexColor, VisualHandle, VisualStyle } from "@gwenjs/schema";

/** Draws nothing yet. */
export const useBox: VisualEntry["useBox"] = () => ({ set() {} });

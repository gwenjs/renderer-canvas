/**
 * The maps of tiles of a game, drawn on the canvas. The rules are those of `#gwen/backdrop`.
 *
 * @module
 */
import type { BackdropEntry } from "@gwenjs/schema";

export type { BackdropStyle, TileGrid, TilesHandle, TilesLook } from "@gwenjs/schema";

/** Draws a map of tiles. Call it in the factory of a scene, a system or an actor. */
export const useTiles: BackdropEntry["useTiles"] = () => ({ set() {} });

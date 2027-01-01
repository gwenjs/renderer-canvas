/**
 * The maps of tiles of a game, on its canvas. The rules are those of `#gwen/backdrop`.
 *
 * @module
 */
import { onCleanup, useEngine } from "#gwen/core";
import { useService } from "#gwen/system";
import {
  getPictureName,
  getTileGridFault,
  useOwnerVisibility,
  type Backdrop,
  type BackdropGrid,
} from "@gwenjs/renderer-core";
import type { BackdropEntry, TilesLook } from "@gwenjs/schema";
import { createBackdrops, type Backdrops, type Layer } from "./backdrops.js";
import { GwenRendererCanvasError, RendererCanvasErrorCodes, twoCopies } from "./errors.js";
import { looksOf } from "./looks.js";
import { askPicture, report } from "./pictures.js";
import type {} from "./types.js";

export type { BackdropHandle, BackdropStyle, SceneryLook } from "@gwenjs/schema";
export type { TileGrid, TilesHandle, TilesLook } from "@gwenjs/schema";

/** The style of a game, that shares nothing with its object. */
const copyOf = ({ at, parallax, ...style }: Backdrop["style"]): Backdrop["style"] => ({
  ...style,
  ...(at && { at: [at[0], at[1]] }),
  ...(parallax && { parallax: [parallax[0], parallax[1]] }),
});

/** Draws one backdrop of the owner whose factory runs. */
function useBackdrop(
  name: string,
  { image, front = false, pixelated = false, ...look }: Omit<TilesLook, "grid">,
  cellsOf: (backdrops: Backdrops, source: HTMLImageElement) => BackdropGrid,
): { set(change: Backdrop["style"]): void } {
  const engine = useEngine(name);
  const looks = looksOf(useService("renderer:canvas"));
  if (looks === undefined) throw twoCopies(name);
  const backdrops = (looks.backdrops ??= createBackdrops(engine));
  let live = true;
  let told: string | undefined;
  const layer: Layer = {
    front,
    rank: looks.nextRank(),
    smooth: !pixelated,
    style: copyOf(look),
    present: false,
    cells: undefined,
    fail(cause) {
      layer.cells?.free();
      layer.cells = undefined;
      // A game that calls `set` in each frame gets no flood.
      if (told === String(cause)) return;
      told = String(cause);
      const code = RendererCanvasErrorCodes.LOOK_NOT_DRAWN;
      const message = `The browser refuses to draw "${getPictureName(image)}".`;
      const error = new GwenRendererCanvasError(code, message, name, cause);
      // Later: a handler can end the owner, and take it out of the list being drawn.
      queueMicrotask(() => report(engine, code, message, error));
    },
    end() {
      if (!live) return;
      live = false;
      layer.cells?.free();
      backdrops.drop(layer);
    },
  };
  const start = (): void => {
    if (!live || !picture.source) return;
    try {
      layer.cells ??= cellsOf(backdrops, picture.source);
    } catch (error) {
      layer.fail(error);
    }
  };
  // First: with no owner, it is this call that throws, with the name of the function.
  useOwnerVisibility(name, (shown) => void (layer.present = shown));
  // Before `onCleanup`: a factory that fails below takes this one off the list, and no other.
  backdrops.add(layer);
  onCleanup(layer.end);
  const picture = askPicture(engine, image, () => live, start);
  start();
  backdrops.sort(layer);
  return {
    set(change) {
      layer.style = copyOf({ ...layer.style, ...change });
      backdrops.sort(layer);
      start();
    },
  };
}

/** Draws a map of tiles. Call it in the factory of a scene, a system or an actor. */
export const useTiles: BackdropEntry["useTiles"] = ({ grid: given, ...look }) => {
  const grid = { ...given, tiles: Array.from(given.tiles) };
  const wrong = getTileGridFault(grid);
  if (wrong) throw wrong;
  const engine = useEngine("useTiles");
  let checked = false;
  return useBackdrop("useTiles", look, (backdrops, source) => {
    const picture = { ref: look.image, width: source.naturalWidth, height: source.naturalHeight };
    const fault = checked ? undefined : getTileGridFault(grid, picture);
    checked = true;
    if (fault) report(engine, fault.code, fault.message, fault);
    return backdrops.chunksOf(grid, source, picture);
  });
};

/** Draws a picture of the scenery. Call it in the factory of a scene, a system or an actor. */
export const useScenery: BackdropEntry["useScenery"] = ({ repeat, ...look }) =>
  useBackdrop("useScenery", look, (backdrops, source) => backdrops.copiesOf(source, repeat));

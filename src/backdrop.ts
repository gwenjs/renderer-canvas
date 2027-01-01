/**
 * The maps of tiles of a game, on its canvas. The rules are those of `#gwen/backdrop`.
 *
 * @module
 */
import { onCleanup, useEngine, type GwenEngine } from "#gwen/core";
import { useService } from "#gwen/system";
import {
  getPictureName,
  getTileGridFault,
  readCameraPose,
  useOwnerVisibility,
} from "@gwenjs/renderer-core";
import type { BackdropEntry, RenderView, TilesLook } from "@gwenjs/schema";
import {
  createBackdropPainter,
  type Backdrop,
  type BackdropPainter,
  type BackdropGrid,
} from "./backdrop-painter.js";
import { GwenRendererCanvasError, RendererCanvasErrorCodes, twoCopies } from "./errors.js";
import { looksOf } from "./looks.js";
import { askPicture, report } from "./pictures.js";
import type {} from "./types.js";

export type { BackdropHandle, BackdropStyle, SceneryLook } from "@gwenjs/schema";
export type { TileGrid, TilesHandle, TilesLook } from "@gwenjs/schema";

type Writable<T> = { -readonly [K in keyof T]: T[K] };
/** A backdrop of the game. */
type Layer = Writable<Backdrop> & { readonly front: boolean; end(): void };

/** The backdrops of one renderer. */
export interface Backdrops extends Pick<BackdropPainter, "beginPicture" | "chunksOf" | "copiesOf"> {
  add(layer: Layer): void;
  drop(layer: Layer): void;
  /** Its order changed. */
  sort(layer: Layer): void;
  /** Draws one side in a rectangle of the canvas. `from`: a camera, or the density without one. */
  draw(
    context: CanvasRenderingContext2D,
    rect: RenderView["pixelRect"],
    from: RenderView | number,
    front: boolean,
  ): void;
  /** The renderer ends. */
  end(): void;
}

function createBackdrops(engine: GwenEngine): Backdrops {
  const cameras = engine.inject("cameraManager");
  const screen = engine.inject("screenService");
  const painter = createBackdropPainter();
  /** From back to front. */
  const [behind, before]: [Layer[], Layer[]] = [[], []];
  const sideOf = ({ front }: { readonly front: boolean }) => (front ? before : behind);
  const view = { x: 0, y: 0, zoom: 1, density: 1, width: 0, height: 0, angle: 0 };
  return {
    ...painter,
    add: (layer) => void sideOf(layer).push(layer),
    drop: (layer) => void sideOf(layer).splice(sideOf(layer).indexOf(layer), 1),
    sort: (layer) => painter.sort(sideOf(layer)),
    draw(context, { x, y, width, height }, from, front) {
      const side = sideOf({ front });
      if (side.length === 0) return;
      view.x = view.y = view.angle = 0;
      view.zoom = 1;
      view.width = width;
      view.height = height;
      if (typeof from === "number") {
        view.density = from;
      } else {
        view.density = screen.getOrCreateInfo(from.viewportId).dpr;
        const camera = cameras.get(from.viewportId);
        if (camera) [view.x, view.y, , , , view.angle, view.zoom] = readCameraPose(engine, camera);
      }
      context.setTransform(1, 0, 0, 1, x, y);
      painter.draw(context, view, side);
    },
    end() {
      [...behind, ...before].forEach((layer) => layer.end());
      painter.end();
    },
  };
}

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
  onCleanup(layer.end);
  const picture = askPicture(engine, image, () => live, start);
  start();
  backdrops.add(layer);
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

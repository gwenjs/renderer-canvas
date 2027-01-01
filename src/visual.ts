/**
 * The looks that a game asks for, drawn on the canvas. The rules are those of `#gwen/visual`.
 *
 * @module
 */
import { useEntityId } from "#gwen/actor";
import { onCleanup, useEngine, type GwenEngine } from "#gwen/core";
import { useService } from "#gwen/system";
import {
  checkHexColor,
  getPictureName,
  pictureOf,
  RendererErrorCodes,
  useOwnerVisibility,
  type Picture,
} from "@gwenjs/renderer-core";
import type { BoxLook, HexColor, ImageLook, VisualEntry, VisualStyle } from "@gwenjs/schema";
import { copiesOf, smoothsPatterns, type Copies } from "./copies.js";
import type { Cut, Cuts } from "./cuts.js";
import { GwenRendererCanvasError, RendererCanvasErrorCodes, twoCopies } from "./errors.js";
import { looksOf } from "./looks.js";
import type { Drawing, Looks } from "./looks.js";
import type {} from "./types.js";
import { createStretch, createTiles, fits, isVector, keepsRatio, tryRatio } from "./vectors.js";
import type { Stretch, Tiles } from "./vectors.js";

export type { AssetRef, ImageLook } from "@gwenjs/schema";
export type { BoxLook, HexColor, VisualHandle, VisualStyle } from "@gwenjs/schema";

/** A `BoxLook` whose colour was checked at the call. */
type Box = Omit<BoxLook, "color"> & { readonly color: HexColor };
/** An `ImageLook` whose tint was checked at the call. */
type Image = Omit<ImageLook, "tint"> & { readonly tint?: HexColor | undefined };

/** What draws one kind of look. */
interface Kind<L extends VisualStyle> {
  /** Refuses a wrong look, and gives one that shares nothing with the object of the game. */
  copy(look: L): L;
  /** Makes ready what `paint` draws. `false`: there is nothing to draw. `again` runs it once more. */
  prepare?(now: L, engine: GwenEngine, looks: Looks, again: () => void): boolean;
  /** The file of the look, for the message of a refusal. */
  file?(now: L): ImageLook["image"];
  free?(): void;
  paint(context: CanvasRenderingContext2D, now: L): void;
}

function report(engine: GwenEngine, code: string, message: string, error: unknown): void {
  engine.errors.emit({ level: "error", code, message, source: "@gwenjs/renderer-canvas", error });
}

/** Draw one look at the actor of the factory. Returns what changes it. */
function useLook<L extends VisualStyle>(
  name: string,
  look: L,
  { copy, prepare, paint, file, free }: Kind<L>,
): (change: Partial<L>) => void {
  const entity = useEntityId(name);
  const engine = useEngine(name);
  const looks = looksOf(useService("renderer:canvas"));
  if (looks === undefined) throw twoCopies(name);
  let now = copy(look);
  let ended = false;
  /** The refusals that were told: a game that goes back and forth between pictures gets no flood. */
  let told: Set<string> | undefined;
  /** Its owner is on the screen. */
  let present = false;
  const drawing: Drawing = {
    entity,
    ref: looks.poses.track(entity),
    rank: looks.nextRank(),
    order: 0,
    shown: false,
    opacity: 1,
    paint: (context) => paint(context, now),
    fail(cause) {
      drawing.shown = false;
      const image = file?.(now);
      // The whole url: two files can have the same short name.
      const refusal = `${image?.url} ${cause}`;
      told ??= new Set();
      if (told.has(refusal)) return;
      told.add(refusal);
      const code = RendererCanvasErrorCodes.LOOK_NOT_DRAWN;
      const what = image ? `"${getPictureName(image)}"` : "a look";
      const message = `The browser refuses to draw ${what}.`;
      const error = new GwenRendererCanvasError(code, message, name, cause);
      // Later: a handler can end this actor, and take its look out of the list being drawn.
      queueMicrotask(() => report(engine, code, message, error));
    },
    end() {
      if (ended) return;
      ended = true;
      free?.();
      looks.drop(drawing);
      looks.poses.release(drawing.ref);
    },
  };
  const write = (): void => {
    if (ended) return;
    const { visible = true, order = 0, opacity = 1 } = now;
    let ready = false;
    try {
      ready = prepare?.(now, engine, looks, write) ?? true;
    } catch (error) {
      drawing.fail(error);
    }
    drawing.shown = ready && visible && present;
    // The canvas ignores NaN, and what is not from 0 to 1: it would keep the one of the look before.
    drawing.opacity = Number.isNaN(opacity) ? 1 : Math.min(1, Math.max(0, opacity));
    if (order === drawing.order) return;
    drawing.order = order;
    looks.sort();
  };
  looks.add(drawing);
  onCleanup(drawing.end);
  useOwnerVisibility(name, (shown) => {
    present = shown;
    write();
  });
  return (change) => {
    now = copy({ ...now, ...change });
    write();
  };
}

function copyOfBox({ anchor: [x, y] = [0.5, 0.5], ...look }: Box): Box {
  checkHexColor(look.color);
  return { ...look, anchor: [x, y] };
}

function paintBox(context: CanvasRenderingContext2D, { w, h, color, round, anchor }: Box): void {
  const left = -(anchor?.[0] ?? 0.5) * w;
  const top = -(anchor?.[1] ?? 0.5) * h;
  context.fillStyle = color;
  if (round !== true) {
    context.fillRect(left, top, w, h);
    return;
  }
  context.beginPath();
  context.ellipse(left + w / 2, top + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, 2 * Math.PI);
  context.fill();
}

/** Draws a box of one colour at the pose of the actor. Call it in the factory of the actor. */
export const useBox: VisualEntry["useBox"] = (look) => ({
  set: useLook<Box>("useBox", look, { copy: copyOfBox, paint: paintBox }),
});

function copyOfImage({ anchor: [x, y] = [0.5, 0.5], frame, repeat, ...look }: Image): Image {
  if (look.tint !== undefined) checkHexColor(look.tint);
  return {
    ...look,
    anchor: [x, y],
    ...(frame && { frame: [frame[0], frame[1], frame[2], frame[3]] }),
    ...(repeat && { repeat: [repeat[0], repeat[1]] }),
  };
}

/** The size in world units: a side that the game never gave comes from the part, or from one copy. */
function sizeOf({ w, h, repeat }: Image, fw: number, fh: number): readonly [w: number, h: number] {
  if (repeat !== undefined) return [w ?? repeat[0], h ?? repeat[1]];
  return [w ?? (h === undefined ? fw : (h * fw) / fh), h ?? (w === undefined ? fh : (w * fh) / fw)];
}

/** The pictures whose failure was told: one report for each request, whatever the number of looks. */
const told = /* @__PURE__ */ new WeakSet<Picture>();

/** Draws a picture, or a part of it, at the pose of the actor. Call it in the factory of the actor. */
export const useImage: VisualEntry["useImage"] = (look) => {
  // Fixed for the life of the look.
  const smooth = look.pixelated !== true;
  let url: string | undefined;
  let picture: Picture | undefined;
  let live = true;
  let cut: Cut | undefined;
  // What `paint` draws. It allocates nothing, but the tiles at its first call after a change.
  let from: CanvasImageSource | undefined;
  let tiles: CanvasPattern | null | undefined;
  // The copies that `from` holds, in a browser that smooths a pattern, and the look they are for.
  let copies: Copies | undefined;
  let copied = "";
  // In a browser that keeps the ratio of an SVG: what fills the box with the part `stretched`.
  let cuts: Cuts | undefined;
  let stretch: Stretch | undefined;
  let stretched = "";
  // An SVG that repeats, a part of it, or one that `cut` would hold in the pixels of the file: its canvases, and the
  // part they are for.
  let vector: boolean | undefined;
  let sharp: Tiles | undefined;
  let sharpened = "";
  let [sx, sy, sw, sh] = [0, 0, 0, 0];
  let [left, top, width, height] = [0, 0, 0, 0];
  const set = useLook<Image>("useImage", look, {
    copy: copyOfImage,
    file: (now) => now.image,
    prepare(now, engine, looks, again) {
      const { image } = now;
      if (image.url !== url) {
        tryRatio(image.url);
        const asked = pictureOf(engine, image);
        [url, picture, copied, stretched, vector] = [image.url, asked, "", "", undefined];
        stretch?.free();
        sharp?.free();
        stretch = sharp = undefined;
        // `again` prepares the picture of now, which may be another one since.
        asked.ready.then(asked.source ? undefined : again, (error: unknown) => {
          if (!live || told.has(asked)) return;
          told.add(asked);
          const message = `The picture "${getPictureName(image)}" is not drawn.`;
          report(engine, RendererErrorCodes.IMAGE_LOAD_FAILED, message, error);
        });
      }
      const source = picture?.source;
      const old = cut;
      cut = undefined;
      tiles = undefined;
      try {
        if (source === undefined) return false;
        const { frame = [0, 0, source.naturalWidth, source.naturalHeight], repeat, tint } = now;
        [width, height] = sizeOf(now, frame[2], frame[3]);
        const copy = repeat ?? [width, height];
        if (!(Math.min(frame[2], frame[3], width, height, ...copy) > 0)) {
          sharp?.free();
          sharp = undefined;
          return false;
        }
        left = -(now.anchor?.[0] ?? 0.5) * width;
        top = -(now.anchor?.[1] ?? 0.5) * height;
        if (now.flipX === true) left = -left - width;
        if (now.flipY === true) top = -top - height;
        // The browser smooths a part with the pixels around it in the file, unless it is cut.
        const part = now.frame !== undefined && (smooth || repeat !== undefined);
        const held = copies;
        copies = undefined;
        if (repeat && !smooth && smoothsPatterns(source.ownerDocument)) {
          const needed = [Math.ceil(width / repeat[0]), Math.ceil(height / repeat[1])] as const;
          const same = `${frame.join()} ${tint} ${repeat.join()}`;
          const least = held && same === copied ? held : ([1, 1] as const);
          copies = copiesOf(Math.ceil(frame[2]), Math.ceil(frame[3]), needed, least);
          copied = same;
        }
        const several = copies !== undefined && Math.max(...copies) > 1;
        const inPixels = part || several || tint !== undefined;
        // Not in Safari with `repeat` and `pixelated`, whose copies are on one canvas, nor for a part above 16 MB.
        const sharpens =
          copies === undefined &&
          (inPixels ? fits(frame[2], frame[3], 1) : (repeat ?? now.frame) !== undefined) &&
          (vector ??= isVector(source));
        const same = sharpens ? `${frame.join()} ${tint}` : "";
        if (same !== sharpened) {
          sharp?.free();
          sharp = undefined;
        }
        if (sharpens) sharp ??= createTiles(looks.cuts, source, frame, tint);
        sharpened = same;
        sharp?.place(copy[0], copy[1], left, top);
        if (inPixels && !sharp) cut = looks.cuts(source, frame, tint, copies);
        from = cut?.canvas ?? source;
        // A `set` of something else keeps the canvas.
        if (inPixels || repeat || frame.join() !== stretched) {
          stretch?.free();
          stretch = undefined;
        }
        [cuts, stretched] = [looks.cuts, frame.join()];
        [sx, sy, sw, sh] = cut ? [0, 0, Math.ceil(frame[2]), Math.ceil(frame[3])] : frame;
        if (copies && repeat) [sw, sh] = [(sw * width) / repeat[0], (sh * height) / repeat[1]];
        return true;
      } finally {
        // After the new one is taken: it can be the same.
        old?.free();
      }
    },
    paint(context, now) {
      context.imageSmoothingEnabled = smooth;
      context.scale(now.flipX === true ? -1 : 1, now.flipY === true ? -1 : 1);
      if (from === undefined) return;
      const sharpest = now.repeat === undefined ? sharp?.canvasFor(context) : undefined;
      if (sharpest) {
        // Hard or not: the file itself has no pixels, and its canvas is a little larger than what the screen shows.
        context.imageSmoothingEnabled = true;
        context.drawImage(sharpest, left, top, width, height);
        return;
      }
      const source = picture?.source;
      if (keepsRatio && cuts && source && from === source && now.repeat === undefined) {
        stretch ??= createStretch(cuts, source, [sx, sy, sw, sh]);
        const canvas = stretch.canvasFor(context, width, height);
        if (canvas) {
          context.drawImage(canvas, left, top, width, height);
          return;
        }
      }
      if (now.repeat === undefined || copies !== undefined) {
        context.drawImage(from, sx, sy, sw, sh, left, top, width, height);
        return;
      }
      const drawn = sharp?.patternFor(context);
      if (drawn === undefined && tiles === undefined) {
        tiles = context.createPattern(from, "repeat");
        tiles?.setTransform({ a: now.repeat[0] / sw, d: now.repeat[1] / sh, e: left, f: top });
      }
      const fill = drawn ?? tiles;
      // Safari does this with an SVG file that has no size.
      if (!fill)
        throw new Error(
          "The browser cannot repeat it. An SVG file needs a width and a height, in pixels.",
        );
      context.fillStyle = fill;
      context.fillRect(left, top, width, height);
    },
    free() {
      live = false;
      cut?.free();
      stretch?.free();
      sharp?.free();
    },
  });
  return { set };
};

/** Loads a picture before a look draws it: it is there from its first frame. */
export const preloadImage: VisualEntry["preloadImage"] = async (image) => {
  const picture = pictureOf(useEngine("preloadImage"), image);
  tryRatio(image.url);
  return picture.ready;
};

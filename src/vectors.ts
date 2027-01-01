/**
 * An SVG file that a browser does not draw well by itself. At another ratio than its own, Firefox keeps the ratio of
 * the file inside the box, in place of filling it. In a pattern, and with a tint or a soft part, which go through a
 * canvas, each browser enlarges the pixels of the file. A canvas of the right size does all of them.
 */
import type { HexColor } from "@gwenjs/schema";
import type { Cut, Cuts, Frame } from "./cuts.js";

/** The most pixels of such a canvas: 16 MB. */
const MOST = 4_194_304;
/** With a tint, which goes through each pixel: 2 MB. Above, it takes more than 8 ms, and the game misses a frame. */
const MOST_TINTED = 524_288;
/** Its longest side: one more, and Firefox has no canvas. */
const LONGEST = 32_767;
/** Urls that name their kind, before `?` or `#`. */
const BITMAP = /^data:image\/(?!svg)|^(?!data:)[^?#]*\.(?:png|jpe?g|webp|gif|avif)(?=[?#]|$)/i;
const SVG = /^data:image\/svg\+xml|^(?!data:)[^?#]*\.svg(?=[?#]|$)/i;
/** What gwen writes in the root of a file that says no size: Firefox fills the box with it. */
const FILLS = /^data:image\/svg\+xml,(?:(?!%3E).)*preserveAspectRatio%3D%22none/i;
/** One black rectangle. */
const TRIAL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='2' height='1' viewBox='0 0 2 1'%3E%3Cpath d='M0 0h2v1H0z'/%3E%3C/svg%3E";

/** This browser keeps the ratio of an SVG. False until the trial has its answer. */
export let keepsRatio = false;
let tried = false;

/** Tries the browser, once for the page, when the game asks for a file that can be an SVG. */
export function tryRatio(url: string): void {
  if (tried || BITMAP.test(url)) return;
  tried = true;
  const file = new Image();
  file.src = TRIAL;
  const read = (): void => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const context = canvas.getContext("2d");
    context?.drawImage(file, 0, 0, 2, 1, 0, 0, 8, 8);
    // The first line: ink, or nothing above a picture that is too low for its box.
    keepsRatio = context?.getImageData(4, 0, 1, 1).data[3] === 0;
    canvas.width = 0;
  };
  // A page that refuses `data:` pictures, or to read a canvas: it draws the file itself.
  file
    .decode()
    .then(read)
    .catch(() => {});
}

/** The picture is an SVG. A `blob:` url does not say it, nor does Safari for an address with no extension. */
export function isVector({ src }: HTMLImageElement): boolean {
  if (BITMAP.test(src)) return false;
  if (SVG.test(src)) return true;
  return performance
    .getEntriesByName(src.replace(/#.*/, ""), "resource")
    .some((one) => "contentType" in one && one.contentType === "image/svg+xml");
}

/** A canvas of `w` by `h` units, `by` times as large, has at most `most` pixels. */
export const fits = (w: number, h: number, by: number, most = MOST): boolean =>
  w * h * by ** 2 <= most && Math.max(w, h) * by <= LONGEST;

/** The pixels of the screen for one unit, on each axis: the camera, the density and the actor are in it. */
function scaleOf(context: CanvasRenderingContext2D): readonly [across: number, down: number] {
  const { a, b, c, d } = context.getTransform();
  return [Math.hypot(a, b), Math.hypot(c, d)];
}

/** A part of an SVG on a canvas, as large as the screen shows it: one copy, when it repeats. */
export interface Tiles {
  /** The size of a copy, and the corner that they start from. */
  place(width: number, height: number, left: number, top: number): void;
  /** What to draw in the place of one copy. Undefined: the file itself, which is too large for a canvas. */
  canvasFor(context: CanvasRenderingContext2D): HTMLCanvasElement | undefined;
  patternFor(context: CanvasRenderingContext2D): CanvasPattern | undefined;
  free(): void;
}

interface Tile {
  readonly cut: Cut;
  pattern?: CanvasPattern | undefined;
  /** What the pattern is made from. */
  from?: HTMLCanvasElement;
}

export function createTiles(
  cuts: Cuts,
  source: HTMLImageElement,
  frame: Frame,
  tint: HexColor | undefined,
): Tiles {
  const [x, y, w, h] = frame;
  const most = tint === undefined ? MOST : MOST_TINTED;
  // One for each power of two, all kept: a zoom that goes and comes, and two viewports, make none again.
  const held = new Map<number, Tile>();
  let [width, height, left, top] = [0, 0, 0, 0];
  const whole = (by: number): boolean => Number.isInteger(w * by) && Number.isInteger(h * by);
  // Firefox mixes the two parts in a pixel that an edge goes through: there, the whole pixels inside the edges.
  const inside = (by: number): Frame => {
    const [x1, y1] = [Math.ceil(x * by) / by, Math.ceil(y * by) / by];
    const [x2, y2] = [Math.floor((x + w) * by) / by, Math.floor((y + h) * by) / by];
    return keepsRatio && x2 > x1 && y2 > y1 ? [x1, y1, x2 - x1, y2 - y1] : frame;
  };
  const tileFor = (context: CanvasRenderingContext2D): Tile | undefined => {
    const [across, down] = scaleOf(context);
    // The sum of a camera is not exact: 2.0000001 is 2.
    const wanted = Math.max((across * width) / w, (down * height) / h) * (1 - 1e-6);
    let by = 1;
    while (by < wanted && fits(w, h, by * 2, most)) by *= 2;
    // A side that is not whole would leave a line between two copies.
    while (by / 2 >= wanted && whole(by / 2)) by /= 2;
    if (!fits(w, h, by)) return undefined;
    const one = held.get(by) ?? { cut: cuts(source, inside(by), tint, undefined, by) };
    held.set(by, one);
    return one;
  };
  return {
    place(...now) {
      [width, height, left, top] = now;
      for (const one of held.values()) one.pattern = undefined;
    },
    canvasFor: (context) => tileFor(context)?.cut.canvas,
    patternFor(context) {
      const one = tileFor(context);
      const canvas = one?.cut.canvas;
      if (one && canvas && (one.pattern === undefined || one.from !== canvas)) {
        one.from = canvas;
        one.pattern = context.createPattern(canvas, "repeat") ?? undefined;
        const [a, d] = [width / canvas.width, height / canvas.height];
        one.pattern?.setTransform({ a, d, e: left, f: top });
      }
      return one?.pattern;
    },
    free() {
      for (const { cut } of held.values()) cut.free();
    },
  };
}

/** A part of a picture that takes the ratio of its box. */
export interface Stretch {
  /** What to draw in a box of `width` by `height` units. Undefined: the file itself is right. */
  canvasFor(
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
  ): HTMLCanvasElement | undefined;
  free(): void;
}

export function createStretch(cuts: Cuts, source: HTMLImageElement, frame: Frame): Stretch {
  const vector = isVector(source) && !FILLS.test(source.src);
  const [, , w, h] = frame;
  let cut: Cut | undefined;
  let times = 0;
  return {
    canvasFor(context, width, height) {
      if (!vector) return undefined;
      const scale = scaleOf(context);
      const [across, down] = [(scale[0] * width) / w, (scale[1] * height) / h];
      // Not a division: an actor can have a scale of 0.
      if (Math.abs(across - down) <= 1e-6 * down) return undefined;
      // A power of two, and never less than before: a look that grows makes few of them.
      let needed = 1;
      while (!fits(w, h, needed)) needed /= 2;
      while (needed < Math.max(across, down) && fits(w, h, needed * 2)) needed *= 2;
      if (needed > times) {
        const old = cut;
        cut = cuts(source, frame, undefined, undefined, needed);
        times = needed;
        old?.free();
      }
      return cut?.canvas;
    },
    free: () => cut?.free(),
  };
}

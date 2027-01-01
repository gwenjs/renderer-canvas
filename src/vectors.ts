/**
 * An SVG file at another ratio than its own. Firefox keeps the ratio of the file inside the box, in place of filling
 * it. A canvas fills it in every browser.
 */
import type { Cut, Cuts, Frame } from "./cuts.js";

/** The most pixels of such a canvas: 16 MB. */
const MOST = 4_194_304;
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

/** The picture is an SVG that Firefox does not stretch. A `blob:` url does not say it. */
function isVector({ src }: HTMLImageElement): boolean {
  if (BITMAP.test(src) || FILLS.test(src)) return false;
  if (SVG.test(src)) return true;
  return performance
    .getEntriesByName(src.replace(/#.*/, ""), "resource")
    .some((one) => "contentType" in one && one.contentType === "image/svg+xml");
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
  const vector = isVector(source);
  const [, , w, h] = frame;
  const fits = (by: number): boolean => w * h * by ** 2 <= MOST && Math.max(w, h) * by <= LONGEST;
  let cut: Cut | undefined;
  let times = 0;
  return {
    canvasFor(context, width, height) {
      if (!vector) return undefined;
      // The pixels of the screen for one unit of the file: the camera, the density and the actor are in it.
      const { a, b, c, d } = context.getTransform();
      const across = (Math.hypot(a, b) * width) / w;
      const down = (Math.hypot(c, d) * height) / h;
      // Not a division: an actor can have a scale of 0.
      if (Math.abs(across - down) <= 1e-6 * down) return undefined;
      // A power of two, and never less than before: a look that grows makes few of them.
      let needed = 1;
      while (!fits(needed)) needed /= 2;
      while (needed < Math.max(across, down) && fits(needed * 2)) needed *= 2;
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

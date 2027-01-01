import { createCanvasWatch, type CanvasWatch } from "@gwenjs/renderer-core";
import type { HexColor } from "@gwenjs/schema";
import type { Copies } from "./copies.js";

/**
 * A part of a picture, copied on its own canvas: with a tint, to repeat without its neighbours, several times, or
 * `times` larger.
 */
export interface Cut {
  /** Read it at each drawing: it is another one after the browser lost what its canvases held. */
  readonly canvas: HTMLCanvasElement;
  /** One look less uses it. The last one gives the memory back. */
  free(): void;
}

/** No canvas: it was lost, and nobody drew it since. */
type Shared = { canvas: HTMLCanvasElement | undefined; users: number };
export type Frame = readonly [x: number, y: number, w: number, h: number];

type CutOf = (
  source: HTMLImageElement,
  frame: Frame,
  tint: HexColor | undefined,
  copies?: Copies,
  times?: number,
) => Cut;

/** The cuts of one renderer: the looks that ask for the same one share it. */
export interface Cuts extends CutOf {
  /** The renderer ends: nothing listens to the browser any more. */
  end(): void;
}

export function createCuts(): Cuts {
  const held = new WeakMap<HTMLImageElement, Map<string, Shared>>();
  const all = new Set<Shared>();
  let watch: CanvasWatch | undefined;
  /** At once: the browser can keep a canvas that nobody holds for a long time. */
  const empty = (cut: Shared): void => {
    if (cut.canvas) cut.canvas.width = cut.canvas.height = 0;
    cut.canvas = undefined;
  };
  const lost = (): void => all.forEach(empty);
  const cutOf: CutOf = (source, frame, tint, copies = [1, 1], times = 1) => {
    const parts = held.get(source) ?? new Map<string, Shared>();
    held.set(source, parts);
    const key = `${frame.join()} ${tint} ${copies.join()} ${times}`;
    const cut = parts.get(key) ?? { canvas: undefined, users: 0 };
    cut.users += 1;
    parts.set(key, cut);
    all.add(cut);
    const canvasOf = (): HTMLCanvasElement => {
      if (cut.canvas) return cut.canvas;
      // Safari can drop what listens: a new watch asks for it again. The old one stops after, and only then: with no
      // watch at all, each frame of an animation would make a WebGL context.
      const before = watch;
      watch = createCanvasWatch(lost);
      before?.stop();
      // A new one after a loss: in Safari, a lost one that is drawn on again shows wrong colours.
      const canvas = (cut.canvas = source.ownerDocument.createElement("canvas"));
      try {
        draw(canvas, source, frame, tint, copies, times);
      } catch (cause) {
        empty(cut);
        throw cause;
      }
      return canvas;
    };
    const free = (): void => {
      cut.users -= 1;
      if (cut.users > 0) return;
      parts.delete(key);
      all.delete(cut);
      empty(cut);
    };
    try {
      canvasOf();
    } catch (cause) {
      free();
      throw cause;
    }
    return {
      get canvas() {
        return canvasOf();
      },
      free,
    };
  };
  return Object.assign(cutOf, { end: () => watch?.stop() });
}

function draw(
  canvas: HTMLCanvasElement,
  source: HTMLImageElement,
  [x, y, w, h]: Frame,
  tint: HexColor | undefined,
  [across, down]: Copies,
  times: number,
): void {
  const [width, height] = [Math.ceil(w * times), Math.ceil(h * times)];
  canvas.width = width * across;
  canvas.height = height * down;
  const context = canvas.getContext("2d");
  context?.fillRect(0, 0, 1, 1);
  // Too big, a canvas keeps nothing and says nothing. Below, do not read it back: it is slow.
  const big = Math.max(width, height) > 4096;
  if (!context || (big && context.getImageData(0, 0, 1, 1).data[3] === 0))
    throw new Error("The part is too big for a canvas of this browser.");
  context.clearRect(0, 0, 1, 1);
  context.imageSmoothingEnabled = false;
  context.drawImage(source, x, y, w, h, 0, 0, width, height);
  if (tint !== undefined) multiply(context, width, height, tint);
  // What is there is drawn beside itself, then under itself: twice as much each time.
  for (let done = width; done < canvas.width; done *= 2)
    context.drawImage(canvas, 0, 0, done, height, done, 0, done, height);
  for (let done = height; done < canvas.height; done *= 2)
    context.drawImage(canvas, 0, 0, canvas.width, done, 0, done, canvas.width, done);
}

/** Gives the tint to a part. */
function multiply(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  tint: HexColor,
): void {
  // Not the blend mode "multiply": it also puts the tint where a pixel of the file is half clear.
  const picture = context.getImageData(0, 0, width, height);
  const { data } = picture;
  const digits = tint.length === 4 ? tint.replace(/\w/g, "$&$&") : tint;
  const by = [1, 3, 5].map((at) => Number.parseInt(digits.slice(at, at + 2), 16));
  for (let at = 0; at < data.length; at += 1)
    data[at] = ((data[at] ?? 0) * (by[at % 4] ?? 255)) / 255;
  context.putImageData(picture, 0, 0);
}

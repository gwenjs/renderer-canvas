import type {
  EntityId,
  GwenEngineBase,
  RenderView,
  TransformReader2D,
  TransformRef2D,
  TransformSample2D,
} from "@gwenjs/schema";
import { createCuts, type Cuts } from "./cuts.js";

export type LookSource = Pick<GwenEngineBase, "inject">;

/** One look of an actor. */
export interface Drawing {
  readonly entity: EntityId;
  readonly ref: TransformRef2D;
  /** How many looks were made before it: for equal orders, the last one is in front. */
  readonly rank: number;
  order: number;
  shown: boolean;
  opacity: number;
  /** Draws around (0, 0), the place of the actor. */
  paint(context: CanvasRenderingContext2D): void;
  /** `paint` threw. */
  fail(error: unknown): void;
  /** Gives back what the look holds. */
  end(): void;
}

export interface Looks {
  readonly poses: TransformReader2D;
  readonly cuts: Cuts;
  nextRank(): number;
  add(drawing: Drawing): void;
  drop(drawing: Drawing): void;
  /** The order of a look changed. */
  sort(): void;
  draw(context: CanvasRenderingContext2D, views: readonly RenderView[], game: PixelSize): void;
  /** The renderer ends. An actor outside of a scene has no end of its own when the engine stops. */
  end(): void;
}

const byService = /* @__PURE__ */ new WeakMap<object, Looks>();

/** The looks that `service` draws, for the entry `./visual`. */
export function looksOf(service: object): Looks | undefined {
  return byService.get(service);
}

/** The pixel where a viewport ends: the last one of the canvas for the viewport that ends with the game. */
const endOf = (side: number, game: number, last: number): number =>
  Math.abs(side - game) < 1 ? last : Math.round(side);

/** The size that gwen gives, in pixels of the screen. The one of the canvas can differ by one: see `service.ts`. */
export type PixelSize = readonly [width: number, height: number];

/** From the world to the pixels of the canvas, as `setTransform` takes it. */
type Matrix = Readonly<Record<"a" | "b" | "c" | "d" | "e" | "f", number>>;

export function createLooks(service: object, engine: LookSource): Looks {
  const poses = engine.inject("transform:2d");
  const viewports = engine.inject("viewportManager");
  const screen = engine.inject("screenService");
  /** From back to front, once sorted. */
  const drawings: Drawing[] = [];
  const at: TransformSample2D = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
  let ranks = 0;
  let sorted = true;

  // Nothing is allocated for a look: a game draws thousands of them in a frame.
  const drawAll = (context: CanvasRenderingContext2D, { a, b, c, d, e, f }: Matrix): void => {
    for (const drawing of drawings) {
      if (!drawing.shown) continue;
      if (!poses.read(drawing.ref, at)) {
        // A pose will come: wait for it. An actor with no transform stands at (0, 0).
        if (poses.has(drawing.entity)) continue;
        at.x = at.y = at.rotation = 0;
        at.scaleX = at.scaleY = 1;
      }
      const cos = Math.cos(at.rotation);
      const sin = Math.sin(at.rotation);
      const ma = (a * cos + c * sin) * at.scaleX;
      const mb = (b * cos + d * sin) * at.scaleX;
      const mc = (c * cos - a * sin) * at.scaleY;
      const md = (d * cos - b * sin) * at.scaleY;
      const me = a * at.x + c * at.y + e;
      const mf = b * at.x + d * at.y + f;
      // The canvas ignores such a matrix: the look would take the place of the one before.
      if (!Number.isFinite(ma + mb + mc + md + me + mf)) continue;
      context.setTransform(ma, mb, mc, md, me, mf);
      context.globalAlpha = drawing.opacity;
      // One picture that the browser refuses does not stop the others, and `drawIn` ends as it must.
      try {
        drawing.paint(context);
      } catch (error) {
        drawing.fail(error);
      }
    }
  };

  /** Draw in one rectangle of the canvas, in pixels. `from`: a camera, or the density without one. */
  const drawIn = (
    context: CanvasRenderingContext2D,
    { x, y, width, height }: RenderView["pixelRect"],
    from: RenderView | number,
    game: PixelSize,
  ): void => {
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.beginPath();
    // Each side on a pixel, the same one for the viewport beside. The canvas can have one pixel more or less than the game.
    const { canvas } = context;
    const [left, top] = [Math.round(x), Math.round(y)];
    const right = endOf(x + width, game[0], canvas.width);
    context.rect(left, top, right - left, endOf(y + height, game[1], canvas.height) - top);
    context.clip();
    const [e, f] = [x + width / 2, y + height / 2];
    if (typeof from === "number") {
      drawAll(context, { a: from, b: 0, c: 0, d: from, e, f });
    } else {
      const { viewMatrix: v, projectionMatrix: p } = from;
      const across = ((p[0] ?? 0) * width) / 2;
      const down = (-(p[5] ?? 0) * height) / 2;
      const [a, b] = [across * (v[0] ?? 0), down * (v[1] ?? 0)];
      const [c, d] = [across * (v[4] ?? 0), down * (v[5] ?? 0)];
      drawAll(context, { a, b, c, d, e: across * (v[12] ?? 0) + e, f: down * (v[13] ?? 0) + f });
    }
    context.restore();
  };

  const looks: Looks = {
    poses,
    cuts: createCuts(),
    nextRank: () => ranks++,
    add(drawing) {
      drawings.push(drawing);
      sorted = false;
    },
    drop(drawing) {
      drawings.splice(drawings.indexOf(drawing), 1);
    },
    sort: () => void (sorted = false),
    end: () => [...drawings].forEach((drawing) => drawing.end()),
    draw(context, views, game) {
      if (!sorted) drawings.sort((one, other) => one.order - other.order || one.rank - other.rank);
      sorted = true;
      // In the order of the viewports: a small one over a big one is drawn after it.
      for (const { id, region } of viewports.getAll().values()) {
        let seen = false;
        for (const view of views) {
          // A perspective camera is not one for flat looks, as in `@gwenjs/renderer-html`.
          if (view.viewportId !== id || view.projectionMatrix[15] !== 1) continue;
          seen = true;
          drawIn(context, view.pixelRect, view, game);
        }
        if (seen) continue;
        const { pixels, dpr } = screen.getOrCreateInfo(id);
        const [width, height] = [pixels.width * dpr, pixels.height * dpr];
        const [x, y] = [(region.x / region.width) * width, (region.y / region.height) * height];
        if (width > 0 && height > 0) drawIn(context, { x, y, width, height }, dpr, game);
      }
    },
  };
  byService.set(service, looks);
  return looks;
}

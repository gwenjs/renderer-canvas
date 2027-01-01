import { type CanvasBox, writeViewportRect } from "@gwenjs/renderer-core";
import type {
  EntityId,
  GwenEngineBase,
  RenderView,
  TransformReader2D,
  TransformRef2D,
  TransformSample2D,
} from "@gwenjs/schema";
import type { Backdrops } from "./backdrops.js";
import type { Cuts } from "./cuts.js";

export type LookSource = Pick<GwenEngineBase, "inject" | "tryInject">;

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
  /** The canvases that the looks keep, once the game has a picture. */
  cuts?: Cuts;
  /** The backdrops, once the game has one. */
  backdrops?: Backdrops;
  nextRank(): number;
  add(drawing: Drawing): void;
  drop(drawing: Drawing): void;
  /** The order of a look changed. */
  sort(): void;
  draw(context: CanvasRenderingContext2D, views: readonly RenderView[], box: CanvasBox): void;
  /** The renderer ends. After an `unuse`, its actors live on: give back what their looks hold. */
  end(): void;
}

const byService = /* @__PURE__ */ new WeakMap<object, Looks>();

/** The looks that `service` draws, for the entry `./visual`. */
export function looksOf(service: object): Looks | undefined {
  return byService.get(service);
}

/** From the world to the pixels of the canvas, as `setTransform` takes it. */
type Matrix = Readonly<Record<"a" | "b" | "c" | "d" | "e" | "f", number>>;

export function createLooks(service: object, engine: LookSource): Looks {
  const poses = engine.inject("transform:2d");
  const viewports = engine.inject("viewportManager");
  const screen = engine.inject("screenService");
  /** From back to front, once sorted. */
  const drawings: Drawing[] = [];
  const at: TransformSample2D = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
  /** The pixels of a viewport with no camera. */
  const rect = { x: 0, y: 0, width: 0, height: 0 };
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
    box: CanvasBox,
  ): void => {
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.beginPath();
    // gwen gives whole pixels. The canvas can have a few pixels more or less than the game.
    context.rect(x, y, box.endX(x + width) - x, box.endY(y + height) - y);
    context.clip();
    looks.backdrops?.draw(context, { x, y, width, height }, from, false);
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
    looks.backdrops?.draw(context, { x, y, width, height }, from, true);
    context.restore();
  };

  const looks: Looks = {
    poses,
    nextRank: () => ranks++,
    add(drawing) {
      drawings.push(drawing);
      sorted = false;
    },
    drop(drawing) {
      drawings.splice(drawings.indexOf(drawing), 1);
    },
    sort: () => void (sorted = false),
    end() {
      [...drawings].forEach((drawing) => drawing.end());
      looks.backdrops?.end();
      looks.cuts?.end();
    },
    draw(context, views, box) {
      looks.backdrops?.beginPicture();
      if (!sorted) drawings.sort((one, other) => one.order - other.order || one.rank - other.rank);
      sorted = true;
      // In the order of the viewports: a small one over a big one is drawn after it.
      for (const { id } of viewports.getAll().values()) {
        let seen = false;
        for (const view of views) {
          // A perspective camera is not one for flat looks, as in `@gwenjs/renderer-html`.
          if (view.viewportId !== id || view.projectionMatrix[15] !== 1) continue;
          seen = true;
          drawIn(context, view.pixelRect, view, box);
        }
        if (seen) continue;
        writeViewportRect(engine, id, rect);
        if (rect.width <= 0 || rect.height <= 0) continue;
        drawIn(context, rect, screen.getOrCreateInfo(id).dpr, box);
      }
    },
  };
  byService.set(service, looks);
  return looks;
}

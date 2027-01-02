/** The backdrops of one renderer: on which side, in which order, with which camera. */
import type { GwenEngine } from "#gwen/core";
import {
  createBackdropPainter,
  readCameraPose,
  type Backdrop,
  type BackdropPainter,
} from "@gwenjs/renderer-core";
import type { RenderView } from "@gwenjs/schema";

type Writable<T> = { -readonly [K in keyof T]: T[K] };
/** A backdrop of the game. */
export type Layer = Writable<Backdrop> & { readonly front: boolean; end(): void };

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

export function createBackdrops(engine: GwenEngine): Backdrops {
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
      const times = Number(Reflect.get(globalThis, "studyTimes") ?? 1);
      for (let time = 0; time < times; time += 1) painter.draw(context, view, side);
    },
    end() {
      [...behind, ...before].forEach((layer) => layer.end());
      painter.end();
    },
  };
}

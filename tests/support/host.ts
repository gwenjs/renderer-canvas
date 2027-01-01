import { createRealEngine } from "@gwenjs/core/testing";
import type { RealEngineHandle } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";

const open: { handle: RealEngineHandle; container: HTMLElement }[] = [];

/**
 * A real engine with the real render host, in a container of 800 by 600 at density 2. `scenes`: a
 * test starts scenes in it.
 */
export async function openHost({ scenes = false } = {}) {
  const handle = await createRealEngine({
    variant: "light",
    maxEntities: 16,
    ...(scenes && { scenes: true }),
  });
  const container = document.createElement("div");
  open.push({ handle, container });
  document.body.appendChild(container);
  const errors: { readonly code: string; readonly message: string; readonly error?: unknown }[] =
    [];
  handle.engine.errors.on((event) => errors.push(event));
  await handle.engine.use(RenderHostPlugin({ container }));
  const sizeProvider = MockSizeProvider({ width: 800, height: 600, dpr: 2 });
  await handle.engine.use(ScreenPlugin({ sizeProvider }));
  const close = async (): Promise<void> => {
    open.splice(
      open.findIndex((one) => one.handle === handle),
      1,
    );
    await handle.dispose();
    container.remove();
  };
  const frame = () => handle.advance(1, 1 / 60);
  return { engine: handle.engine, container, errors, frame, close, resize: sizeProvider.emit };
}

/** Stop every engine that a test opened. Run it in `afterEach`. */
export async function closeHosts(): Promise<void> {
  for (const { handle, container } of open.splice(0)) {
    await handle.dispose();
    container.remove();
  }
}

/**
 * happy-dom has no 2D context: give its canvases one that draws nothing. The pixels are read in
 * Chromium, by `pnpm test:e2e`. `rects`: what `fillRect` was asked, by any canvas; `images`: the same
 * for `drawImage`; `clips`: the rectangle of each view. `refuse`: the browser refuses the pictures.
 */
export function giveContexts() {
  const rects: number[][] = [];
  const images: unknown[][] = [];
  const clips: number[][] = [];
  const real = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext");
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value(this: HTMLCanvasElement) {
      const nothing = (): void => {};
      return {
        canvas: this,
        clearRect: nothing,
        scale: nothing,
        save: nothing,
        restore: nothing,
        setTransform: nothing,
        beginPath: nothing,
        rect: (...rect: number[]) => void clips.push(rect),
        clip: nothing,
        fillRect: (...rect: number[]) => void rects.push(rect),
        drawImage: (...given: unknown[]) => {
          if (seen.refuse) throw new Error("the browser refuses the picture");
          images.push(given);
        },
        // Safari does this with an SVG file that has no size.
        createPattern: () => null,
        getImageData: (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
        }),
        putImageData: nothing,
      };
    },
  });
  const takeBack = (): void => {
    if (real) Object.defineProperty(HTMLCanvasElement.prototype, "getContext", real);
  };
  const seen = { rects, images, clips, refuse: false, takeBack };
  return seen;
}

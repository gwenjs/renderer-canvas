import { createRealEngine } from "@gwenjs/core/testing";
import type { RealEngineHandle } from "@gwenjs/core/testing";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";

const open: { handle: RealEngineHandle; container: HTMLElement }[] = [];

/** A real engine with the real render host, in a container of 800 by 600 at density 2. */
export async function openHost() {
  const handle = await createRealEngine({ variant: "light", maxEntities: 16 });
  const container = document.createElement("div");
  open.push({ handle, container });
  document.body.appendChild(container);
  const errors: { readonly code: string; readonly error?: unknown }[] = [];
  handle.engine.errors.on((event) => errors.push(event));
  await handle.engine.use(RenderHostPlugin({ container }));
  await handle.engine.use(
    ScreenPlugin({ sizeProvider: MockSizeProvider({ width: 800, height: 600, dpr: 2 }) }),
  );
  return { engine: handle.engine, container, errors, frame: () => handle.advance(1, 1 / 60) };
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
 * Chromium, by `pnpm test:e2e`. Returns the function that takes it back.
 */
export function giveContexts(): () => void {
  const real = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext");
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value(this: HTMLCanvasElement) {
      return { canvas: this, clearRect() {} };
    },
  });
  return () => {
    if (real) Object.defineProperty(HTMLCanvasElement.prototype, "getContext", real);
  };
}

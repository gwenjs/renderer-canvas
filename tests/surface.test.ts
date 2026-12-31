// @vitest-environment happy-dom
import { runSurfaceConformance, runSurfacePluginConformance } from "@gwenjs/renderer-core/testing";
import type { RenderView } from "@gwenjs/schema";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CanvasRendererPlugin } from "../src/plugin.js";
import { closeHosts, giveContexts, openHost } from "./support/host.js";

let takeBack = (): void => {};
let clips: number[][] = [];
beforeEach(() => {
  ({ takeBack, clips } = giveContexts());
});
afterEach(async () => {
  await closeHosts();
  takeBack();
  vi.unstubAllGlobals();
});

it("follows the contract of a surface renderer", async () => {
  const { engine } = await openHost();
  // Before the first frame: the host did not mount it yet.
  await engine.use(CanvasRendererPlugin());
  expect(() => runSurfaceConformance(engine.inject("renderer:canvas"))).not.toThrow();
});

it("on the render host: one canvas for each engine, its size, the end of an engine, a late install", async () => {
  await expect(
    runSurfacePluginConformance({
      plugin: () => CanvasRendererPlugin(),
      serviceKey: "renderer:canvas",
    }),
  ).resolves.toBeUndefined();
});

/** The pixels of each canvas. happy-dom does not know the CSS of its box: `tests/e2e/size.pw.ts` reads it. */
const sizesIn = (container: HTMLElement) =>
  [...container.querySelectorAll("canvas")].map(({ width, height }) => [width, height]);

it("unuse takes the canvas out of the page, and the plugin can come back at the same size", async () => {
  const { engine, container, frame } = await openHost();
  const sizes = () => sizesIn(container);
  const full = [1600, 1200];
  await engine.use(CanvasRendererPlugin());
  await frame();
  expect(sizes()).toEqual([full]);
  await engine.unuse("@gwenjs/renderer-canvas");
  expect(sizes()).toEqual([]);
  expect(engine.inject("layerManager").has("renderer:canvas")).toBe(false);
  await engine.use(CanvasRendererPlugin());
  expect(sizes()).toEqual([full]);
});

it("a density that changes alone changes the pixels of the canvas", async () => {
  const { engine, container, frame, resize } = await openHost();
  await engine.use(CanvasRendererPlugin());
  await frame();
  resize(800, 600, 1.5);
  await frame();
  expect(sizesIn(container)).toEqual([[1200, 900]]);
});

it("keeps the rounded size until the browser counts the pixels, then takes its count, until the plugin leaves", async () => {
  /** The observers at work. happy-dom counts no pixel: the test does it. */
  const counting = new Map<object, (width: number, height: number) => void>();
  let asked = 0;
  class Observer {
    constructor(private readonly tell: (entries: readonly object[]) => void) {}
    observe(): void {
      asked += 1;
      counting.set(this, (inlineSize, blockSize) =>
        this.tell([{ devicePixelContentBoxSize: [{ inlineSize, blockSize }] }]),
      );
    }
    unobserve(): void {
      counting.delete(this);
    }
    disconnect(): void {
      counting.delete(this);
    }
  }
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("ResizeObserverEntry", { prototype: { devicePixelContentBoxSize: [] } });
  const count = (width: number, height: number) =>
    [...counting.values()].forEach((tell) => tell(width, height));
  const { engine, container, frame, resize, close } = await openHost();
  await engine.use(CanvasRendererPlugin());
  await frame();
  resize(386, 301, 1.25);
  await frame();
  // 482.5 by 376.25.
  expect(sizesIn(container)).toEqual([[483, 376]]);
  expect(counting.size).toBe(1);
  count(482, 377);
  // The picture of this frame is drawn: the next one takes the count.
  expect(sizesIn(container)).toEqual([[483, 376]]);
  await frame();
  expect(sizesIn(container)).toEqual([[482, 377]]);
  expect(clips.at(-1)).toEqual([0, 0, 482, 377]);
  // Once for each size of the game, not for each picture.
  const before = asked;
  await frame();
  await frame();
  expect(asked).toBe(before);
  // Two cameras side by side, with the rectangles of gwen: whole pixels, of the rounded size.
  const flat = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const viewOf = (x: number, width: number): RenderView => ({
    viewportId: "main",
    eye: "none",
    viewMatrix: flat,
    projectionMatrix: flat,
    pixelRect: { x, y: 0, width, height: 376 },
  });
  engine.inject("renderer:canvas").renderViews([viewOf(0, 242), viewOf(242, 241)], 1);
  expect(clips.slice(-2)).toEqual([
    [0, 0, 242, 377],
    [242, 0, 240, 377],
  ]);
  // The page hides the canvas.
  count(0, 0);
  await frame();
  expect(sizesIn(container)).toEqual([[482, 377]]);
  // Two pixels away on a side: gwen rounds the size of the element. Three: it is not the box of this game,
  // as in a page that stretches it, or with a tool that imitates another density.
  const seen: unknown[] = [];
  for (const [width, height] of [
    [481, 374],
    [480, 376],
    [485, 378],
    [483, 379],
    [386, 301],
  ] as const) {
    count(width, height);
    await frame();
    seen.push(...sizesIn(container));
  }
  const rounded = [483, 376];
  expect(seen).toEqual([[481, 374], rounded, [485, 378], rounded, rounded]);
  // gwen gives another size before the next picture: the count was for the one before. 482.5 by 377.5.
  count(482, 376);
  resize(386, 302, 1.25);
  await frame();
  expect(sizesIn(container)).toEqual([[483, 378]]);
  // Counted, then gone before the next picture.
  count(482, 377);
  await engine.unuse("@gwenjs/renderer-canvas");
  expect(counting.size).toBe(0);
  await engine.use(CanvasRendererPlugin());
  await frame();
  expect(sizesIn(container)).toEqual([[483, 378]]);
  expect(counting.size).toBe(1);
  count(482, 377);
  await close();
  expect(counting.size).toBe(0);
});

it("order is the place of the canvas among the layers, 0 by default", async () => {
  const orderOf = async (options?: { order: number }) => {
    const { engine, container, frame } = await openHost();
    await engine.use(CanvasRendererPlugin(options));
    await frame();
    return container.querySelector("canvas")?.style.zIndex;
  };
  expect([await orderOf(), await orderOf({ order: -3 })]).toEqual(["0", "-3"]);
});

it.each([2 ** 31 - 2, -(2 ** 31)])("order %s is accepted", async (order) => {
  const { engine } = await openHost();
  await engine.use(CanvasRendererPlugin({ order }));
  expect(engine.inject("renderer:canvas").layers.world?.order).toBe(order);
});

it.each([0.5, Number.NaN, 2 ** 31 - 1, -(2 ** 31) - 1])("order %s is refused", async (order) => {
  const { engine } = await openHost();
  await expect(engine.use(CanvasRendererPlugin({ order }))).rejects.toMatchObject({
    code: "CORE:PLUGIN_OPTIONS_INVALID",
    message: expect.stringContaining("a whole number"),
  });
  expect(engine.inject("layerManager").has("renderer:canvas")).toBe(false);
});

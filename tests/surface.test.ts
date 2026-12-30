// @vitest-environment happy-dom
import { runSurfaceConformance, runSurfacePluginConformance } from "@gwenjs/renderer-core/testing";
import { afterEach, beforeEach, expect, it } from "vitest";
import { CanvasRendererPlugin } from "../src/plugin.js";
import { closeHosts, giveContexts, openHost } from "./support/host.js";

let takeBack = (): void => {};
beforeEach(() => {
  ({ takeBack } = giveContexts());
});
afterEach(async () => {
  await closeHosts();
  takeBack();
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

/** Of each canvas: its pixels, then its box in the page. */
const sizesIn = (container: HTMLElement) =>
  [...container.querySelectorAll("canvas")].map(({ width, height, style }) => [
    [width, height],
    [style.width, style.height],
  ]);

it("unuse takes the canvas out of the page, and the plugin can come back at the same size", async () => {
  const { engine, container, frame } = await openHost();
  const sizes = () => sizesIn(container);
  const full = [
    [1600, 1200],
    ["800px", "600px"],
  ];
  await engine.use(CanvasRendererPlugin());
  await frame();
  expect(sizes()).toEqual([full]);
  await engine.unuse("@gwenjs/renderer-canvas");
  expect(sizes()).toEqual([]);
  expect(engine.inject("layerManager").has("renderer:canvas")).toBe(false);
  await engine.use(CanvasRendererPlugin());
  expect(sizes()).toEqual([full]);
});

it("a density that changes alone changes the pixels of the canvas, not its box", async () => {
  const { engine, container, frame, resize } = await openHost();
  await engine.use(CanvasRendererPlugin());
  await frame();
  resize(800, 600, 1.5);
  await frame();
  expect(sizesIn(container)).toEqual([
    [
      [1200, 900],
      ["800px", "600px"],
    ],
  ]);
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

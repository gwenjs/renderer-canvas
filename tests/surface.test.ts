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

it("unuse takes the canvas out of the page, and the plugin can come back at the same size", async () => {
  const { engine, container, frame } = await openHost();
  const sizes = () =>
    [...container.querySelectorAll("canvas")].map(({ width, height }) => [width, height]);
  await engine.use(CanvasRendererPlugin());
  await frame();
  expect(sizes()).toEqual([[1600, 1200]]);
  await engine.unuse("@gwenjs/renderer-canvas");
  expect(sizes()).toEqual([]);
  expect(engine.inject("layerManager").has("renderer:canvas")).toBe(false);
  await engine.use(CanvasRendererPlugin());
  expect(sizes()).toEqual([[1600, 1200]]);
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

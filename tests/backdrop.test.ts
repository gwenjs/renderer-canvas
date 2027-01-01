// @vitest-environment happy-dom
/** Where `useTiles` can be called, when a map leaves, and what a wrong one says. `tests/e2e` reads the pixels. */
import { defineActor, defineActorPool, useActor, useActorPool } from "#gwen/actor";
import { defineScene, useScenes, useSystem } from "#gwen/scene";
import { defineSystem } from "#gwen/system";
import { startScenes } from "@gwenjs/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useTiles } from "../src/backdrop.js";
import type { TileGrid, TilesHandle, TilesLook } from "../src/backdrop.js";
import { CanvasRendererPlugin } from "../src/plugin.js";
import { useImage } from "../src/visual.js";
import { closeHosts, giveContexts, openHost } from "./support/host.js";

let context: ReturnType<typeof giveContexts>;
beforeEach(() => {
  context = giveContexts();
  // happy-dom decodes no file: this one has two tiles of 16 by 16.
  vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue();
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(32);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(16);
});
afterEach(async () => {
  await closeHosts();
  context.takeBack();
  vi.restoreAllMocks();
});

const GRID: TileGrid = { tiles: [1, 2, 0, 1], mapWidthTiles: 2, mapHeightTiles: 2 };
const MAP: TilesLook = { grid: GRID, image: { kind: "image", key: "sheet", url: "/sheet.png" } };

/** An engine with the renderer. */
async function openGame({ scenes = false, plugin = true } = {}) {
  const host = await openHost({ scenes });
  if (plugin) await host.engine.use(CanvasRendererPlugin());
  const maps: TilesHandle[] = [];
  const Map = defineActor("Map", (look: TilesLook) => {
    maps.push(useTiles(look));
  });
  await host.engine.use(Map.plugin);
  const spawn = (look: Partial<TilesLook> = {}) =>
    host.engine.run(() => useActor(Map).spawn({ ...MAP, ...look }));
  /** The chunks that the next frame draws: the tiles of a chunk are drawn with 9 numbers, and it with 5. */
  const drawn = async () => {
    await host.frame();
    context.images.length = 0;
    await host.frame();
    return context.images.filter((given) => given.length === 5).map(([chunk]) => chunk);
  };
  return { ...host, Map, maps, spawn, drawn };
}

it("with no owner, throws a context error that names useTiles", async () => {
  const { engine } = await openGame();
  expect(() => engine.run(() => useTiles(MAP))).toThrow(
    expect.objectContaining({
      code: "CORE:OUTSIDE_CLEANUP_CONTEXT",
      message: expect.stringContaining("useTiles"),
    }),
  );
});

it("with no CanvasRendererPlugin, throws CORE:PLUGIN_NOT_FOUND that names renderer:canvas", async () => {
  const { spawn } = await openGame({ plugin: false });
  expect(() => spawn()).toThrow(
    expect.objectContaining({
      code: "CORE:PLUGIN_NOT_FOUND",
      message: expect.stringContaining("renderer:canvas"),
    }),
  );
});

it("in a scene and in a system, a map leaves with its owner and is hidden while the scene sleeps", async () => {
  const game = await openGame({ scenes: true });
  const Scroll = defineSystem("Scroll", () => void useTiles(MAP));
  const Level = defineScene(
    "Level",
    () => {
      useTiles(MAP);
      useSystem(Scroll());
    },
    { keepAlive: true },
  );
  const Shop = defineScene("Shop", () => {});
  const Pause = defineScene("Pause", () => {}, { overlay: "modal" });
  const all = [Level, Shop, Pause];
  await startScenes(game.engine, (one) => all.forEach((scene) => one.register(scene)), "Level");
  await vi.waitFor(async () => expect(await game.drawn()).toHaveLength(2));
  const scenes = game.engine.run(() => useScenes());
  await scenes.push("Pause");
  expect(await game.drawn(), "under a modal scene").toHaveLength(2);
  await scenes.back();
  await scenes.push("Shop");
  expect(await game.drawn(), "asleep").toHaveLength(0);
  await scenes.back();
  expect(await game.drawn(), "awake again").toHaveLength(2);
});

it("the map of an actor is hidden while the actor waits in its pool", async () => {
  const { engine, Map, drawn } = await openGame();
  const Pool = defineActorPool(Map, { size: 1 });
  await engine.use(Pool.plugin);
  const pool = engine.run(() => useActorPool(Pool));
  const id = pool.acquire(MAP);
  await vi.waitFor(async () => expect(await drawn()).toHaveLength(1));
  pool.release(id);
  expect(await drawn()).toHaveLength(0);
});

it("two engines draw each their map, and the end of one frees its chunks alone", async () => {
  const [one, two] = [await openGame(), await openGame()];
  one.spawn();
  two.spawn();
  await vi.waitFor(async () => expect(await two.drawn()).toHaveLength(1));
  const [theirs] = await two.drawn();
  const [mine] = await one.drawn();
  if (!(mine instanceof HTMLCanvasElement && theirs instanceof HTMLCanvasElement))
    throw new Error("not a chunk");
  expect(mine).not.toBe(theirs);
  await one.close();
  expect([mine.width, theirs.width]).toEqual([0, 32]);
  expect(await two.drawn()).toEqual([theirs]);
});

it("a map whose factory fails takes no other map off the screen", async () => {
  const { spawn, drawn } = await openGame();
  spawn();
  await vi.waitFor(async () => expect(await drawn()).toHaveLength(1));
  // @ts-expect-error -- a game in JavaScript can forget the picture
  expect(() => spawn({ image: undefined })).toThrow();
  expect(await drawn()).toHaveLength(1);
});

it("after an `unuse` of the plugin, the map of an actor that lives on holds no chunk", async () => {
  const { engine, spawn, maps, drawn } = await openGame();
  spawn();
  await vi.waitFor(async () => expect(await drawn()).toHaveLength(1));
  const [chunk] = await drawn();
  await engine.unuse("@gwenjs/renderer-canvas");
  expect(chunk).toHaveProperty("width", 0);
  maps[0]?.set({ order: 1 });
  expect(await drawn()).toEqual([]);
});

it.each([
  ["tileSizePx is 0", { ...GRID, tileSizePx: 0 }],
  ["tiles.length is 4", { ...GRID, mapWidthTiles: 3 }],
  ["column 1, row 0", { ...GRID, tiles: [1, -2, 0, 1] }],
])("in development, a wrong grid throws at the call and says: %s", async (said, grid) => {
  const { spawn, drawn } = await openGame();
  const refusal = { code: "RENDERER:TILES_INVALID", message: expect.stringContaining(said) };
  expect(() => spawn({ grid })).toThrow(expect.objectContaining(refusal));
  expect(await drawn()).toEqual([]);
});

it.each([
  ["a tile above the picture", "column 0, row 1", { ...GRID, tiles: [1, 2, 9, 9] }],
  ["a part of a tile", "not a multiple", { ...GRID, tiles: [1, 1, 1, 1], tileSizePx: 10 }],
])(
  "in development, %s is told once for each map, and its good tiles are drawn",
  async (_name, said, grid) => {
    const { engine, spawn, maps, drawn, errors } = await openGame();
    engine.inject("viewportManager").set("right", { x: 0, y: 0, width: 1, height: 1 });
    spawn({ grid });
    await vi.waitFor(async () => expect(await drawn()).toHaveLength(2));
    // The browser refuses it once, and a `set` tries again.
    context.refuse = true;
    await drawn();
    context.refuse = false;
    maps[0]?.set({ order: 1 });
    expect(await drawn()).toHaveLength(2);
    const faults = () => errors.filter(({ code }) => code === "RENDERER:TILES_INVALID");
    expect(faults()).toEqual([expect.objectContaining({ message: expect.stringContaining(said) })]);
    spawn({ grid });
    await vi.waitFor(async () => expect(await drawn()).toHaveLength(4));
    expect(faults()).toHaveLength(2);
  },
);

it("a picture that cannot be loaded is told once for each request, whatever the number of maps and looks", async () => {
  vi.spyOn(HTMLImageElement.prototype, "decode").mockRejectedValue(new Error("no such file"));
  const { engine, spawn, frame, errors } = await openGame();
  const Hero = defineActor("Hero", () => void useImage({ image: MAP.image }));
  await engine.use(Hero.plugin);
  const codes = () => errors.map(({ code }) => code);
  spawn();
  spawn();
  await vi.waitFor(() => expect(codes()).toEqual(["RENDERER:IMAGE_LOAD_FAILED"]));
  spawn();
  engine.run(() => useActor(Hero).spawn());
  await vi.waitFor(() => expect(codes()).toHaveLength(2));
  for (let i = 0; i < 3; i += 1) await frame();
  expect(codes()).toHaveLength(2);
});

it("a map that the browser refuses is told once, and a `set` tries again", async () => {
  const { spawn, maps, drawn, errors } = await openGame();
  spawn();
  await vi.waitFor(async () => expect(await drawn()).toHaveLength(1));
  context.refuse = true;
  for (let i = 0; i < 3; i += 1) {
    maps[0]?.set({ opacity: 0.5 });
    expect(await drawn()).toEqual([]);
  }
  expect(errors.map(({ code }) => code)).toEqual(["RENDERER_CANVAS:LOOK_NOT_DRAWN"]);
  expect(errors[0]?.message).toContain('"/sheet.png"');
  context.refuse = false;
  maps[0]?.set({});
  expect(await drawn()).toHaveLength(1);
});

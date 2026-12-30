// @vitest-environment happy-dom
/** Where `useBox` can be called, what it refuses, and two engines. `tests/e2e` reads the pixels. */
import { defineActor, defineActorPool, useActor, useActorPool } from "#gwen/actor";
import { hotReplaceActor } from "@gwenjs/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CanvasRendererPlugin } from "../src/plugin.js";
import { useBox } from "../src/visual.js";
import type { BoxLook, HexColor } from "../src/visual.js";
import { closeHosts, giveContexts, openHost } from "./support/host.js";

let context: ReturnType<typeof giveContexts>;
beforeEach(() => {
  context = giveContexts();
});
afterEach(async () => {
  await closeHosts();
  context.takeBack();
});

const LOOK = { w: 10, h: 10, color: "#fff" } as const;
/** The type sees the `#` only: a value from a file or an editor. */
const DIGITS: HexColor = "#ff0000ff";

/** An engine with the renderer, and an actor that keeps the handle of its box. */
async function openGame(plugin = true) {
  const host = await openHost();
  if (plugin) await host.engine.use(CanvasRendererPlugin());
  const boxes: ReturnType<typeof useBox>[] = [];
  const Box = defineActor("VisualBox", (look: BoxLook) => {
    boxes.push(useBox(look));
  });
  await host.engine.use(Box.plugin);
  const spawn = (look: BoxLook) => host.engine.run(() => useActor(Box).spawn(look));
  return { ...host, boxes, spawn };
}

it("outside the factory of an actor, throws a context error that names useBox", async () => {
  const { engine } = await openGame();
  expect(() => engine.run(() => useBox(LOOK))).toThrow(
    expect.objectContaining({
      code: "CORE:OUTSIDE_ACTOR_CONTEXT",
      message: expect.stringContaining("useBox"),
    }),
  );
});

it("with no CanvasRendererPlugin, throws CORE:PLUGIN_NOT_FOUND that names renderer:canvas", async () => {
  const { spawn } = await openGame(false);
  expect(() => spawn(LOOK)).toThrow(
    expect.objectContaining({
      code: "CORE:PLUGIN_NOT_FOUND",
      message: expect.stringContaining("renderer:canvas"),
    }),
  );
});

it("a look of another copy of the package is an error that says it, not an empty picture", async () => {
  const { engine } = await openGame();
  vi.resetModules();
  const copy = await import("../src/visual.js");
  const Box = defineActor("VisualCopy", () => void copy.useBox(LOOK));
  await engine.use(Box.plugin);
  expect(() => engine.run(() => useActor(Box).spawn())).toThrow(
    expect.objectContaining({
      code: "RENDERER_CANVAS:TWO_COPIES",
      message: expect.stringContaining("two copies of @gwenjs/renderer-canvas"),
    }),
  );
});

it("a colour that is not #rgb or #rrggbb throws at the call and at set, and set changes nothing", async () => {
  const { boxes, spawn, frame } = await openGame();
  const refused = expect.objectContaining({
    code: "RENDERER:COLOR_INVALID",
    message: expect.stringContaining(DIGITS),
  });
  expect(() => spawn({ ...LOOK, color: DIGITS })).toThrow(refused);
  spawn(LOOK);
  expect(() => boxes[0]?.set({ w: 5, color: DIGITS })).toThrow(refused);
  await frame();
  expect(context.rects).toEqual([[-5, -5, 10, 10]]);
});

it("the box keeps its own anchor: a change of the array of the game does not move it", async () => {
  const { spawn, frame } = await openGame();
  const anchor: [number, number] = [0, 0];
  spawn({ ...LOOK, anchor });
  anchor[0] = 1;
  await frame();
  expect(context.rects).toEqual([[-0, -0, 10, 10]]);
});

it("set after the end of the actor draws nothing", async () => {
  const { engine, boxes, spawn, frame } = await openGame();
  const id = spawn(LOOK);
  await frame();
  expect(context.rects.splice(0)).toHaveLength(1);
  engine.destroyEntity(id);
  boxes[0]?.set({ order: 5, visible: true });
  await frame();
  expect(context.rects).toEqual([]);
});

it("the end of the actor gives back the pose that each box follows", async () => {
  const { engine, spawn } = await openGame();
  // The real reader. Nothing else tells what it still holds.
  const poses = engine.inject("transform:2d");
  const [track, release] = [vi.spyOn(poses, "track"), vi.spyOn(poses, "release")];
  const id = spawn(LOOK);
  const held = track.mock.results.map(({ value }) => value);
  expect(held).toHaveLength(1);
  engine.destroyEntity(id);
  expect(release.mock.calls.flat()).toEqual(held);
});

it("an actor made outside of a scene gives its pose back when the engine stops", async () => {
  const { engine, spawn, close } = await openGame();
  const poses = engine.inject("transform:2d");
  const [track, release] = [vi.spyOn(poses, "track"), vi.spyOn(poses, "release")];
  spawn(LOOK);
  const held = track.mock.results.map(({ value }) => value);
  expect(held).toHaveLength(1);
  await close();
  expect(release.mock.calls.flat()).toEqual(held);
});

it("a plugin that leaves gives the pose of a live actor back, once", async () => {
  const { engine, spawn } = await openGame();
  const poses = engine.inject("transform:2d");
  const [track, release] = [vi.spyOn(poses, "track"), vi.spyOn(poses, "release")];
  const id = spawn(LOOK);
  const held = track.mock.results.map(({ value }) => value);
  expect(held).toHaveLength(1);
  await engine.unuse("@gwenjs/renderer-canvas");
  expect(release.mock.calls.flat()).toEqual(held);
  engine.destroyEntity(id);
  expect(release.mock.calls.flat()).toEqual(held);
});

it("a hot reload of an actor that waits in its pool does not show it", async () => {
  const { engine, frame } = await openGame();
  const make = (w: number) =>
    defineActor("VisualPooled", () => {
      useBox({ ...LOOK, w });
    });
  const Pooled = make(10);
  const Pool = defineActorPool(Pooled, { size: 1 });
  await engine.use(Pooled.plugin);
  await engine.use(Pool.plugin);
  const pool = engine.run(() => useActorPool(Pool));
  const id = pool.acquire();
  // It goes back to its pool in the next frame.
  pool.release(id);
  await frame();
  context.rects.length = 0;
  await frame();
  expect(context.rects).toEqual([]);
  await hotReplaceActor(Pooled, make(20));
  await frame();
  expect(context.rects).toEqual([]);
  pool.acquire();
  await frame();
  expect(context.rects).toEqual([[-10, -5, 20, 10]]);
});

it("two engines: each one draws its own boxes, also after the end of the other", async () => {
  const [one, two] = [await openGame(), await openGame()];
  one.spawn(LOOK);
  two.spawn({ ...LOOK, w: 20 });
  await one.frame();
  expect(context.rects.splice(0)).toEqual([[-5, -5, 10, 10]]);
  await two.frame();
  expect(context.rects.splice(0)).toEqual([[-10, -5, 20, 10]]);
  await one.close();
  await two.frame();
  expect(context.rects).toEqual([[-10, -5, 20, 10]]);
});

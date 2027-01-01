// @vitest-environment happy-dom
/** Where `useBox` can be called, what it refuses, and two engines. `tests/e2e` reads the pixels. */
import { defineActor, defineActorPool, useActor, useActorPool } from "#gwen/actor";
import { defineScene, onEnter, useScenes } from "#gwen/scene";
import { hotReplaceActor, startScenes } from "@gwenjs/core/testing";
import { forgetPicture, getPictureName } from "@gwenjs/renderer-core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CanvasRendererPlugin } from "../src/plugin.js";
import { useBox, useImage } from "../src/visual.js";
import type { BoxLook, HexColor, ImageLook } from "../src/visual.js";
import { closeHosts, giveContexts, openHost } from "./support/host.js";

let context: ReturnType<typeof giveContexts>;
beforeEach(() => {
  context = giveContexts();
});
afterEach(async () => {
  await closeHosts();
  context.takeBack();
  vi.restoreAllMocks();
});

const LOOK = { w: 10, h: 10, color: "#fff" } as const;
/** The type sees the `#` only: a value from a file or an editor. */
const DIGITS: HexColor = "#ff0000ff";

/** An engine with the renderer, and an actor that keeps the handle of its box. */
async function openGame(plugin = true, scenes = false) {
  const host = await openHost({ scenes });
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

it("a tint that is not #rgb or #rrggbb throws at the call and at set", async () => {
  const { engine } = await openGame();
  const image = { kind: "image", key: "hero", url: "/hero.png" } as const;
  const heroes: ReturnType<typeof useImage>[] = [];
  const Hero = defineActor("VisualTint", (look: { tint?: HexColor }) => {
    heroes.push(useImage({ image, ...look }));
  });
  await engine.use(Hero.plugin);
  const spawn = (look: { tint?: HexColor }) => engine.run(() => useActor(Hero).spawn(look));
  const refused = expect.objectContaining({ code: "RENDERER:COLOR_INVALID" });
  expect(() => spawn({ tint: DIGITS })).toThrow(refused);
  spawn({});
  expect(heroes).toHaveLength(1);
  expect(() => heroes[0]?.set({ tint: DIGITS })).toThrow(refused);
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

const HERO = { kind: "image", key: "hero", url: "/hero.png" } as const;

/** A game with an actor that draws one picture. happy-dom decodes no file: this one is 20 by 10. */
async function openGallery(scenes = false) {
  vi.spyOn(HTMLImageElement.prototype, "decode").mockResolvedValue();
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(20);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(10);
  const game = await openGame(true, scenes);
  const heroes: ReturnType<typeof useImage>[] = [];
  const Hero = defineActor("VisualHero", (look: Partial<ImageLook>) => {
    heroes.push(useImage({ image: HERO, ...look }));
  });
  await game.engine.use(Hero.plugin);
  /** What `drawImage` was given in the next frame, for each picture. */
  const drawn = async () => {
    context.images.length = 0;
    await game.frame();
    return [...context.images];
  };
  /** Its picture is loaded when this resolves. */
  const show = async (look: Partial<ImageLook>) => {
    const count = (await drawn()).length;
    const id = game.engine.run(() => useActor(Hero).spawn(look));
    await vi.waitFor(async () => expect(await drawn()).toHaveLength(count + 1));
    return id;
  };
  /** The canvases that were drawn: the tinted copies. */
  const copies = async () =>
    (await drawn()).map(([from]) => {
      if (!(from instanceof HTMLCanvasElement)) throw new Error("not a copy");
      return from;
    });
  return { ...game, Hero, heroes, drawn, show, copies };
}

it("the picture keeps its own part: a change of the array of the game does not move it", async () => {
  const { heroes, drawn, show } = await openGallery();
  const frame: [number, number, number, number] = [0, 0, 5, 5];
  await show({ frame, pixelated: true });
  frame[0] = 9;
  heroes[0]?.set({ opacity: 0.5 });
  expect((await drawn())[0]?.slice(1, 5)).toEqual([0, 0, 5, 5]);
});

it("a picture that the game forgot and loads again has its own tinted copy", async () => {
  const { engine, show, copies } = await openGallery();
  await show({ tint: "#f80" });
  await show({ tint: "#f80" });
  const [first, second] = await copies();
  expect(first).toBe(second);
  forgetPicture(engine, HERO);
  await show({ tint: "#f80" });
  expect((await copies())[2]).not.toBe(first);
});

it("a handler that ends the actor of a refused picture takes no look out of the frame", async () => {
  const { engine, spawn, frame, show } = await openGallery();
  const id = await show({});
  for (const w of [2, 3, 4]) spawn({ ...LOOK, w });
  engine.errors.on(() => engine.destroyEntity(id));
  context.refuse = true;
  context.rects.length = 0;
  await frame();
  expect(context.rects.map(([, , w]) => w)).toEqual([2, 3, 4]);
  expect(engine.isAlive(id)).toBe(false);
});

it("a refused picture is tried again by a `set`, not by a modal scene that opens", async () => {
  const { engine, Hero, heroes, drawn, frame } = await openGallery(true);
  const Level = defineScene("Level", () => {
    const actors = useActor(Hero);
    onEnter(() => void actors.spawn({}));
  });
  const Pause = defineScene("Pause", () => {}, { overlay: "modal" });
  await startScenes(engine, (all) => [Level, Pause].forEach((one) => all.register(one)), "Level");
  await vi.waitFor(async () => expect(await drawn()).toHaveLength(1));
  context.refuse = true;
  await frame();
  context.refuse = false;
  await engine.run(() => useScenes()).push("Pause");
  expect(await drawn()).toEqual([]);
  heroes[0]?.set({});
  expect(await drawn()).toHaveLength(1);
});

const REFUSED = "RENDERER_CANVAS:LOOK_NOT_DRAWN";

it("a look that goes from one refused picture to another tells each file once", async () => {
  const { heroes, frame, show, errors } = await openGallery();
  await show({});
  const other = { ...HERO, url: "/other.png" };
  const good = { ...HERO, url: "/good.png" };
  for (let i = 0; i < 3; i += 1) {
    for (const image of [HERO, good, other]) {
      context.refuse = image !== good;
      heroes[0]?.set({ image });
      // The picture is loaded, then drawn or refused.
      for (let n = 0; n < 3; n += 1) await frame();
    }
  }
  expect(errors.map(({ code }) => code)).toEqual([REFUSED, REFUSED]);
  expect(errors.map(({ error }) => String(error))).toEqual([
    expect.stringContaining('"/hero.png"'),
    expect.stringContaining('"/other.png"'),
  ]);
});

it("a refused picture tells each cause once, also with a `set` in each frame", async () => {
  const { heroes, frame, show, errors } = await openGallery();
  await show({});
  context.refuse = true;
  for (let i = 0; i < 5; i += 1) {
    await frame();
    heroes[0]?.set({ opacity: i / 5 });
  }
  expect(errors.map(({ code }) => code)).toEqual([REFUSED]);
  // Another cause: the part is too big to be copied.
  for (let i = 0; i < 5; i += 1) {
    heroes[0]?.set({ frame: [0, 0, 5000, 5], tint: "#f80" });
    await frame();
  }
  expect(errors.map(({ code }) => code)).toEqual([REFUSED, REFUSED]);
});

/** A picture whose url holds its file, that ends with `last`. */
const embedded = (last: string, length = 5000) =>
  ({
    kind: "image",
    key: "data",
    url: `data:image/png;base64,${"A".repeat(length)}${last}`,
  }) as const;
const SHORT = String.raw`"data:image/png \(\d+ characters, [\da-f]{6}\)"`;

it("a picture that does not load is named short when its url holds the file, and by its url else", async () => {
  const { engine, errors } = await openGame();
  const Hero = defineActor("VisualBroken", (image: ImageLook["image"]) => {
    useImage({ image });
  });
  await engine.use(Hero.plugin);
  // happy-dom loads no file: the size of each picture is 0, and the loader refuses it.
  for (const image of [embedded("1"), embedded("2"), HERO])
    engine.run(() => useActor(Hero).spawn(image));
  await vi.waitFor(() => expect(errors).toHaveLength(3));
  const [one, two, plain] = errors.map(({ message }) => message);
  expect(one).toMatch(new RegExp(`^The picture ${SHORT} is not drawn\\.$`));
  expect(two).toMatch(new RegExp(`^The picture ${SHORT} is not drawn\\.$`));
  expect(one).not.toBe(two);
  expect(plain).toBe('The picture "/hero.png" is not drawn.');
});

it("a picture that the browser refuses is named short when its url holds the file", async () => {
  const { heroes, frame, show, errors } = await openGallery();
  await show({});
  context.refuse = true;
  for (const image of [embedded("1"), embedded("2")]) {
    heroes[0]?.set({ image });
    for (let n = 0; n < 3; n += 1) await frame();
  }
  const [one, two] = errors.map(({ message }) => message);
  expect(errors).toHaveLength(2);
  expect(one).toMatch(new RegExp(`^The browser refuses to draw ${SHORT}\\.$`));
  expect(two).toMatch(new RegExp(`^The browser refuses to draw ${SHORT}\\.$`));
  expect(one).not.toBe(two);
  expect(errors.map(({ error }) => String(error)).join()).not.toContain("AAAA");
});

it("two refused files that have the same short name are two errors", async () => {
  const seen = new Map<string, ImageLook["image"]>();
  let pair: ImageLook["image"][] = [];
  // Six digits: two of some thousands of files have the same ones.
  for (let i = 100_000; pair.length === 0 && i < 200_000; i += 1) {
    const image = embedded(`${i}`, 0);
    const same = seen.get(getPictureName(image));
    if (same) pair = [same, image];
    seen.set(getPictureName(image), image);
  }
  const { heroes, frame, show, errors } = await openGallery();
  await show({});
  context.refuse = true;
  for (const image of pair) {
    heroes[0]?.set({ image });
    for (let n = 0; n < 3; n += 1) await frame();
  }
  expect(errors).toHaveLength(2);
  expect(errors[0]?.message).toBe(errors[1]?.message);
});

it("a picture that the browser cannot repeat tells it once, with what to do", async () => {
  const { heroes, spawn, frame, show, errors } = await openGallery();
  await show({});
  spawn(LOOK);
  for (let i = 0; i < 5; i += 1) {
    heroes[0]?.set({ w: 80, repeat: [40, 20], opacity: i / 5 });
    context.rects.length = 0;
    await frame();
    expect(context.rects, "the box after it is drawn").toHaveLength(1);
  }
  expect(errors.map(({ code }) => code)).toEqual([REFUSED]);
  expect(errors[0]?.error).toMatchObject({
    cause: expect.objectContaining({
      message: expect.stringContaining("SVG file needs a width and a height, in pixels"),
    }),
  });
});

it("a change that keeps the part and the tint keeps the copy", async () => {
  const { heroes, show, copies } = await openGallery();
  await show({ tint: "#f80" });
  const [copy] = await copies();
  heroes[0]?.set({ opacity: 0.5, flipX: true });
  expect((await copies())[0]).toBe(copy);
  expect(copy?.width).toBe(20);
});

it("two engines: each one has its own tinted copy, and the end of one frees its copy alone", async () => {
  const open = async () => {
    const game = await openGallery();
    await game.show({ tint: "#f80" });
    const [copy] = await game.copies();
    if (copy === undefined) throw new Error("no tinted copy was drawn");
    return { game, copy };
  };
  const [one, two] = [await open(), await open()];
  expect(one.copy).not.toBe(two.copy);
  expect([one.copy.width, two.copy.width]).toEqual([20, 20]);
  await one.game.close();
  expect([one.copy.width, two.copy.width]).toEqual([0, 20]);
  expect(await two.game.copies()).toEqual([two.copy]);
  await two.game.close();
  expect(two.copy.width).toBe(0);
});

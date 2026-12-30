// @vitest-environment happy-dom
/** The life of the texts of `useHudText`. `tests/e2e/hud.pw.ts` reads what Chromium shows. */
import { defineActor, defineActorPool, definePrefab, useActor, useActorPool } from "#gwen/actor";
import { defineComponent, Types } from "#gwen/core";
import { defineScene, onEnter, useScenes, useSystem } from "#gwen/scene";
import { defineSystem } from "#gwen/system";
import { hotReplaceActor, startScenes } from "@gwenjs/core/testing";
import type { EntityId } from "@gwenjs/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHudText } from "../src/hud.js";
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

type Corner = Parameters<typeof useHudText>[1];
interface TextProps {
  readonly name: string;
  readonly corner: Corner;
  readonly text: string;
}

const layerOf = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-gwen-layer="renderer:canvas:gwen:hud"]');

/** The texts that show in one corner of the page, from the top down. */
function shown(container: HTMLElement, side: "left" | "right" = "left"): string[] {
  return [...container.querySelectorAll<HTMLElement>("[data-gwen-hud]")]
    .filter((el) => el.style.display !== "none" && el.parentElement?.style[side] !== "")
    .map((el) => `${el.dataset.gwenHud}=${el.textContent}`);
}

/** An engine with the renderer, and an actor outside of a scene that shows one text. */
async function openGame(options: { order?: number; plugin?: boolean } = {}) {
  const { plugin = true, ...given } = options;
  const host = await openHost();
  if (plugin) await host.engine.use(CanvasRendererPlugin(given));
  const texts: ReturnType<typeof useHudText>[] = [];
  const Text = defineActor("HudText", ({ name, corner, text }: TextProps) => {
    const hud = useHudText(name, corner);
    hud.set(text);
    texts.push(hud);
  });
  await host.engine.use(Text.plugin);
  const spawn = (name: string, corner: Corner, text: string) =>
    host.engine.run(() => useActor(Text).spawn({ name, corner, text }));
  return { ...host, texts, spawn };
}

describe("useHudText", () => {
  it("puts each text in its corner, the first made on top, and set changes one of them", async () => {
    const { container, texts, spawn, frame } = await openGame();
    spawn("score", "top-left", "0");
    spawn("score", "top-left", "3");
    spawn("time", "top-right", "99");
    await frame();
    texts[1]?.set("<b>12</b>");
    expect(shown(container)).toEqual(["score=0", "score=<b>12</b>"]);
    expect(shown(container, "right")).toEqual(["time=99"]);
  });

  it("goes away with its actor, and a set made later shows nothing", async () => {
    const { engine, container, texts, spawn, frame } = await openGame();
    const id = spawn("score", "top-left", "1");
    spawn("lives", "top-left", "3");
    await frame();
    engine.destroyEntity(id);
    texts[0]?.set("2");
    await frame();
    expect(container.querySelectorAll("[data-gwen-hud]")).toHaveLength(1);
    expect(shown(container)).toEqual(["lives=3"]);
  });

  it("a set of the same text leaves the page as it is", async () => {
    const { container, texts, spawn, frame } = await openGame();
    spawn("score", "top-left", "1");
    await frame();
    const written = container.querySelector("[data-gwen-hud]")?.firstChild;
    texts[0]?.set("1");
    expect(written?.textContent).toBe("1");
    expect(container.querySelector("[data-gwen-hud]")?.firstChild).toBe(written);
  });

  it("a game with no text has no layer for them", async () => {
    const { container, spawn, frame } = await openGame();
    await frame();
    expect(layerOf(container)).toBeNull();
    spawn("score", "top-left", "1");
    expect(shown(container)).toEqual(["score=1"]);
  });

  it.each([
    [undefined, "100"],
    [99, "100"],
    [100, "101"],
    [2 ** 31 - 2, `${2 ** 31 - 1}`],
  ])("with a canvas at order %s, the layer of the texts is at %s", async (order, place) => {
    const { container, spawn, frame } = await openGame(order === undefined ? {} : { order });
    spawn("score", "top-left", "1");
    await frame();
    expect(layerOf(container)?.style.zIndex).toBe(place);
  });

  it("the layer is over the page and takes no click, made before the first frame or after", async () => {
    for (const early of [true, false]) {
      const { container, spawn, frame } = await openGame();
      if (!early) await frame();
      spawn("score", "top-left", "1");
      await frame();
      const { position, pointerEvents } = layerOf(container)?.style ?? {};
      expect([position, pointerEvents]).toEqual(["absolute", "none"]);
    }
  });

  it("stays when a viewport goes away", async () => {
    const { engine, container, spawn, frame } = await openGame();
    spawn("score", "top-left", "1");
    engine.inject("viewportManager").remove("main");
    await frame();
    expect(shown(container)).toEqual(["score=1"]);
  });

  it("two engines have each their texts, and the end of one leaves those of the other", async () => {
    const [one, two] = [await openGame(), await openGame()];
    one.spawn("score", "top-left", "1");
    two.spawn("score", "top-left", "2");
    for (const { frame } of [one, two]) await frame();
    expect([shown(one.container), shown(two.container)]).toEqual([["score=1"], ["score=2"]]);
    await one.close();
    await two.frame();
    expect([shown(one.container), shown(two.container)]).toEqual([[], ["score=2"]]);
  });

  it("a plugin that leaves takes the texts of the live actors out of the page", async () => {
    const { engine, container, spawn, texts, frame } = await openGame();
    spawn("score", "top-left", "1");
    await frame();
    expect(shown(container)).toEqual(["score=1"]);
    await engine.unuse("@gwenjs/renderer-canvas");
    texts[0]?.set("2");
    expect(container.children).toHaveLength(0);
  });

  it("the service takes its own layer away, with no help from the host", async () => {
    const { engine, container, spawn, frame } = await openGame();
    spawn("score", "top-left", "1");
    await frame();
    expect(layerOf(container)).not.toBeNull();
    engine.inject("renderer:canvas").unmount();
    expect(layerOf(container)).toBeNull();
  });

  it("a renderer that left its host puts no new layer in the page", async () => {
    const { engine, container, spawn, frame } = await openGame();
    await frame();
    engine.inject("layerManager").unregister("renderer:canvas");
    spawn("score", "top-left", "1");
    expect(layerOf(container)).toBeNull();
  });

  it("called with no owner, throws under its own name and puts nothing in the page", async () => {
    const { engine, container, frame } = await openGame();
    await frame();
    expect(() => engine.run(() => useHudText("score", "top-left"))).toThrow(
      expect.objectContaining({
        code: "CORE:OUTSIDE_CLEANUP_CONTEXT",
        message: expect.stringContaining("useHudText"),
      }),
    );
    expect(layerOf(container)).toBeNull();
  });

  it("with no CanvasRendererPlugin, throws CORE:PLUGIN_NOT_FOUND that names renderer:canvas", async () => {
    const { spawn } = await openGame({ plugin: false });
    expect(() => spawn("score", "top-left", "1")).toThrow(
      expect.objectContaining({
        code: "CORE:PLUGIN_NOT_FOUND",
        message: expect.stringContaining("renderer:canvas"),
      }),
    );
  });

  it("a text of another copy of the package is an error that says it", async () => {
    const { engine } = await openGame();
    vi.resetModules();
    const copy = await import("../src/hud.js");
    const Text = defineActor("HudCopy", () => void copy.useHudText("score", "top-left"));
    await engine.use(Text.plugin);
    expect(() => engine.run(() => useActor(Text).spawn())).toThrow(
      expect.objectContaining({ code: "RENDERER_CANVAS:TWO_COPIES" }),
    );
  });
});

/** A level whose scene, system and pooled actor have each a text, and a scene to push above it. */
async function openLevel(above: { overlay: "modal" } | Record<never, never>) {
  const { engine, container, frame } = await openHost({ scenes: true });
  await engine.use(CanvasRendererPlugin());
  const Tag = defineComponent({ name: "HudTag", schema: { on: Types.bool } });
  const shotOf = (name: string) =>
    defineActor("HudShot", definePrefab([Tag]), () => useHudText(name, "top-left").set("1"));
  const Shot = shotOf("actor");
  const Shots = defineActorPool(Shot, { size: 1 });
  const Timer = defineSystem("HudTimer", () => useHudText("system", "top-left").set("2"));
  const held: { pool?: { acquire(): EntityId; release(id: EntityId): void }; shot?: EntityId } = {};
  const Level = defineScene(
    "Level",
    () => {
      const pool = useActorPool(Shots);
      held.pool = pool;
      useSystem(Timer());
      useHudText("scene", "top-left").set("3");
      onEnter(() => void (held.shot ??= pool.acquire()));
    },
    { keepAlive: true },
  );
  const scenes = [Level, defineScene("Above", () => {}, above), defineScene("End", () => {})];
  await startScenes(
    engine,
    (registry) => scenes.forEach((scene) => registry.register(scene)),
    "Level",
  );
  const { pool, shot } = held;
  if (pool === undefined || shot === undefined) throw new Error("Level did not run");
  const names = async () => {
    await frame();
    await frame();
    return shown(container)
      .map((text) => text.split("=")[0])
      .sort();
  };
  const reload = () => hotReplaceActor(Shot, shotOf("reloaded"));
  return { nav: engine.run(() => useScenes()), pool, shot, names, reload };
}

const ALL = ["actor", "scene", "system"];

describe("a text whose owner does not run", () => {
  it("is hidden while its scene sleeps, and shown when the scene wakes", async () => {
    const { nav, names } = await openLevel({});
    expect(await names()).toEqual(ALL);
    await nav.push("Above");
    expect(await names()).toEqual([]);
    await nav.back();
    expect(await names()).toEqual(ALL);
  });

  it("stays shown under a modal scene, but not when its actor is in the pool", async () => {
    const { nav, pool, shot, names, reload } = await openLevel({ overlay: "modal" });
    await nav.push("Above");
    expect(await names()).toEqual(ALL);
    pool.release(shot);
    expect(await names()).toEqual(["scene", "system"]);
    pool.acquire();
    expect(await names()).toEqual(ALL);
    pool.release(shot);
    expect(await names()).toEqual(["scene", "system"]);
    await reload();
    expect(await names()).toEqual(["scene", "system"]);
    await nav.back();
    expect(await names()).toEqual(["scene", "system"]);
    pool.acquire();
    expect(await names()).toEqual(["reloaded", "scene", "system"]);
  });

  it("goes away with the scene that made it", async () => {
    const { nav, names } = await openLevel({});
    expect(await names()).toEqual(ALL);
    await nav.replace("End");
    expect(await names()).toEqual([]);
  });
});

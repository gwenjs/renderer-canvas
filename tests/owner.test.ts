// @vitest-environment happy-dom
/** A text and a box whose owner the game pauses: neither shows. */
import { defineActor, defineActorPool, onReset, useActor, useActorPool } from "#gwen/actor";
import { defineScene, useSystem } from "#gwen/scene";
import { defineSystem } from "#gwen/system";
import { hotReplaceActor, startScenes } from "@gwenjs/core/testing";
import { getCurrentScope } from "@gwenjs/kit";
import { afterEach, beforeEach, expect, it } from "vitest";
import { useHudText } from "../src/hud.js";
import { CanvasRendererPlugin } from "../src/plugin.js";
import { useBox } from "../src/visual.js";
import { closeHosts, giveContexts, openHost } from "./support/host.js";

let context: ReturnType<typeof giveContexts>;
beforeEach(() => {
  context = giveContexts();
});
afterEach(async () => {
  await closeHosts();
  context.takeBack();
});

/** An engine with the renderer. `seen`: how many texts and boxes show in the next frame. */
async function openGame(scenes = false) {
  const host = await openHost({ scenes });
  await host.engine.use(CanvasRendererPlugin());
  const seen = async () => {
    await host.frame();
    context.rects.length = 0;
    await host.frame();
    const texts = [...host.container.querySelectorAll<HTMLElement>("[data-gwen-hud]")];
    return [texts.filter((el) => el.style.display !== "none").length, context.rects.length];
  };
  return { ...host, seen };
}

/** An actor with a text and a box. The game pauses it by the scope of its last factory. */
async function openActor() {
  const game = await openGame();
  const scopes: ReturnType<typeof getCurrentScope>[] = [];
  const make = () =>
    defineActor("OwnerPaused", () => {
      scopes.push(getCurrentScope());
      useHudText("score", "top-left").set("1");
      useBox({ w: 10, h: 10, color: "#fff" });
    });
  const Actor = make();
  await game.engine.use(Actor.plugin);
  game.engine.run(() => useActor(Actor).spawn());
  const scope = () => {
    const last = scopes.at(-1);
    if (!last) throw new Error("the actor has no scope");
    return last;
  };
  return { ...game, scope, reload: () => hotReplaceActor(Actor, make()) };
}

it("the text of a system is hidden while the game pauses the system", async () => {
  const { engine, seen } = await openGame(true);
  const Timer = defineSystem("OwnerTimer", () => useHudText("time", "top-left").set("1"));
  const held: { timer?: { pause(): void; resume(): void } } = {};
  const Level = defineScene("Level", () => {
    held.timer = useSystem(Timer());
  });
  await startScenes(engine, (registry) => registry.register(Level), "Level");
  expect(await seen()).toEqual([1, 0]);
  held.timer?.pause();
  expect(await seen()).toEqual([0, 0]);
  held.timer?.resume();
  expect(await seen()).toEqual([1, 0]);
});

it("the text and the box of an actor are hidden while the game pauses its scope", async () => {
  const { scope, seen } = await openActor();
  expect(await seen()).toEqual([1, 1]);
  scope().pause();
  expect(await seen()).toEqual([0, 0]);
  scope().resume();
  expect(await seen()).toEqual([1, 1]);
});

it("an actor reloaded while it is paused stays hidden, then shows when it goes on", async () => {
  const { scope, seen, reload } = await openActor();
  scope().pause();
  await reload();
  expect(await seen()).toEqual([0, 0]);
  scope().resume();
  expect(await seen()).toEqual([1, 1]);
});

it("an actor that pauses itself when its pool gives it again stays hidden", async () => {
  const { engine, seen } = await openGame();
  const Shy = defineActor("OwnerShy", () => {
    const scope = getCurrentScope();
    onReset(() => scope?.pause());
    useHudText("score", "top-left").set("1");
    useBox({ w: 10, h: 10, color: "#fff" });
  });
  const Pool = defineActorPool(Shy, { size: 1 });
  await engine.use(Shy.plugin);
  await engine.use(Pool.plugin);
  const pool = engine.run(() => useActorPool(Pool));
  const id = pool.acquire();
  expect(await seen()).toEqual([1, 1]);
  pool.release(id);
  expect(await seen()).toEqual([0, 0]);
  pool.acquire();
  expect(await seen()).toEqual([0, 0]);
});

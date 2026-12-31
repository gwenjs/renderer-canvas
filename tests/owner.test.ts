// @vitest-environment happy-dom
/** When a text and a box show: their owner is paused, waits in its pool, or wakes with its scene. */
import {
  defineActor,
  defineActorPool,
  definePrefab,
  onReset,
  useActor,
  useActorPool,
  useStates,
} from "#gwen/actor";
import { defineComponent, Types } from "#gwen/core";
import { defineScene, onEnter, useScenes, useSystem } from "#gwen/scene";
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

/** An actor with a text and a box, in a pool of one. `onReset` runs when the pool gives it again. */
async function openPool(reset: (scope: ReturnType<typeof getCurrentScope>) => void = () => {}) {
  const game = await openGame();
  let scope: ReturnType<typeof getCurrentScope> = null;
  const Shy = defineActor("OwnerShy", () => {
    scope = getCurrentScope();
    onReset(() => reset(scope));
    useHudText("score", "top-left").set("1");
    useBox({ w: 10, h: 10, color: "#fff" });
  });
  const Pool = defineActorPool(Shy, { size: 1 });
  await game.engine.use(Shy.plugin);
  await game.engine.use(Pool.plugin);
  const pool = game.engine.run(() => useActorPool(Pool));
  return { ...game, pool, resume: () => scope?.resume() };
}

it("an actor that pauses itself when its pool gives it again stays hidden", async () => {
  const { pool, seen } = await openPool((scope) => scope?.pause());
  const id = pool.acquire();
  expect(await seen()).toEqual([1, 1]);
  pool.release(id);
  expect(await seen()).toEqual([0, 0]);
  pool.acquire();
  expect(await seen()).toEqual([0, 0]);
});

it("an actor that the game resumes in its pool stays hidden until the pool gives it", async () => {
  const { pool, resume, seen } = await openPool();
  pool.release(pool.acquire());
  expect(await seen()).toEqual([0, 0]);
  resume();
  expect(await seen()).toEqual([0, 0]);
  pool.acquire();
  expect(await seen()).toEqual([1, 1]);
});

it("a text and a box that an actor makes while its kept scene wakes are shown", async () => {
  const { engine, seen } = await openGame(true);
  // An actor with no component never reads as asleep with its scene.
  const Life = defineComponent({ name: "OwnerLife", schema: { left: Types.f32 } });
  const Greeter = defineActor(
    "OwnerGreeter",
    definePrefab([{ def: Life, defaults: { left: 1 } }]),
    () => {
      const mood = useStates("idle", {
        idle: {},
        greet: {
          enter() {
            useHudText("hello", "top-left").set("1");
            useBox({ w: 10, h: 10, color: "#fff" });
          },
        },
      });
      getCurrentScope()?.onStateChange((_now, before) => {
        if (before === "asleep") mood.go("greet");
      });
    },
  );
  const Level = defineScene(
    "Level",
    () => {
      const greeters = useActor(Greeter);
      onEnter((_params, info) => {
        // It runs again at the wake.
        if (info?.fresh !== false) greeters.spawn();
      });
    },
    { keepAlive: true },
  );
  const Menu = defineScene("Menu", () => {});
  await startScenes(engine, (all) => [Level, Menu].forEach((one) => all.register(one)), "Level");
  const scenes = engine.run(() => useScenes());
  await scenes.push("Menu");
  expect(await seen()).toEqual([0, 0]);
  await scenes.back();
  expect(await seen()).toEqual([1, 1]);
});

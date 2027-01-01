import { useActor, useActorLookup, useActorPool } from "#gwen/actor";
import { useEngine } from "#gwen/core";
import { defineScene, useScenes } from "#gwen/scene";
import { onUpdate } from "#gwen/system";
import { preloadImage } from "@gwenjs/renderer-canvas/visual";
import { GwenError } from "@gwenjs/schema";
import type { EntityId } from "@gwenjs/schema";
import { Piece, PiecePool } from "../actors/piece.js";
import { lab } from "../plugins/lab.js";

/** The game: the spec asks for what is on it. It sleeps under the cave and is covered by the menu. */
export const Board = defineScene(
  "board",
  () => {
    const engine = useEngine();
    const pieces = useActor(Piece);
    const lookup = useActorLookup(Piece);
    const pool = useActorPool(PiecePool);
    const scenes = useScenes();
    const ids: EntityId[] = [];
    const idOf = (id: number): EntityId => {
      const found = ids[id];
      if (found === undefined) throw new Error(`no piece ${id}`);
      return found;
    };
    // An actor made between two frames belongs to no scene: make them in a frame of this one.
    const asked: (() => void)[] = [];
    onUpdate(() => {
      for (const make of asked.splice(0)) make();
    });
    const made = (make: () => EntityId): Promise<number> =>
      new Promise((done) => asked.push(() => done(ids.push(make()) - 1)));
    lab.add = (props) => made(() => pieces.spawn(props));
    lab.remove = (id) => pieces.despawn(idOf(id));
    // The lookup does not find a paused actor: keep what makes it go on.
    const paused = new Map<number, () => void>();
    lab.pause = (id) => {
      const piece = lookup.get(idOf(id));
      if (!piece) throw new Error(`no piece ${id} that is awake`);
      paused.set(id, piece.resume);
      piece.pause();
    };
    lab.resume = (id) => paused.get(id)?.();
    lab.change = (id, look, change) => lookup.get(idOf(id))?.looks[look]?.set(change);
    lab.changeImage = (id, image, change) => lookup.get(idOf(id))?.images[image]?.set(change);
    lab.preload = (url) =>
      engine
        .run(() => preloadImage({ kind: "image", key: url, url }))
        .then(
          () => undefined,
          (error: unknown) => (error instanceof GwenError ? error.code : String(error)),
        );
    const errors: string[] = [];
    lab.errors = () => errors;
    engine.errors.on(({ code, message }) => errors.push(`${code} ${message.split('"')[1]}`));
    const reasons: string[] = [];
    lab.reasons = () => reasons;
    engine.errors.on(({ error }) => reasons.push(String(error)));
    lab.take = (props) => made(() => pool.acquire(props));
    lab.retake = (props) => ids.push(pool.acquire(props)) - 1;
    lab.release = (id) => pool.release(idOf(id));
    lab.push = (scene) => scenes.push(scene);
    lab.back = () => scenes.back();
    lab.stop = () => engine.stop();
  },
  { keepAlive: true },
);

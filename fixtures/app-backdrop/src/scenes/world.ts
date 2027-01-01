import { useActor, useActorLookup } from "#gwen/actor";
import { useEngine } from "#gwen/core";
import { defineScene } from "#gwen/scene";
import { onUpdate } from "#gwen/system";
import type { EntityId } from "@gwenjs/schema";
import { Drawer } from "../actors/drawer.js";
import { lab, type Drawn } from "../plugins/lab.js";

/** The game: the spec asks for what is on it. */
export const World = defineScene("world", () => {
  const drawers = useActor(Drawer);
  const lookup = useActorLookup(Drawer);
  const errors: string[] = [];
  useEngine().errors.on(({ code, message }) => errors.push(`${code} ${message}`));
  lab.errors = () => errors;
  const ids: EntityId[] = [];
  const idOf = (id: number): EntityId => {
    const found = ids[id];
    if (found === undefined) throw new Error(`no actor ${id}`);
    return found;
  };
  // An actor made between two frames belongs to no scene: make them in a frame of this one.
  let asked: (() => void)[] = [];
  onUpdate(() => {
    const now = asked;
    asked = [];
    for (const run of now) run();
  });
  const step = (): Promise<void> => new Promise((done) => asked.push(done));
  lab.add = async (drawn) => {
    await step();
    given.push(drawn);
    return ids.push(drawers.spawn(drawn)) - 1;
  };
  const given: Drawn[] = [];
  lab.spoil = () => {
    for (const map of given.flatMap(({ maps = [] }) => maps)) {
      Object.assign(map.grid, { mapWidthTiles: 1, tileSizePx: 4 });
      Object.assign(map.grid.tiles, [0, 0, 0, 0, 0, 0, 0, 0]);
      Object.assign(map.at ?? [], [9, 9]);
      Object.assign(map, { at: [9, 9] });
    }
  };
  lab.set = (id, map, change) => lookup.get(idOf(id))?.handles[map]?.set(change);
  lab.remove = (id) => drawers.despawn(idOf(id));
  lab.drawn = async () => {
    for (let i = 0; i < 3; i += 1) await step();
    for (let i = 0; i < 2; i += 1) await new Promise((done) => requestAnimationFrame(done));
  };
});

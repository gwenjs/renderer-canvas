import { useTiles } from "#gwen/backdrop";
import { defineScene, onEnter, onExit } from "#gwen/scene";
import { castRay, usePhysics2D } from "@gwenjs/physics2d";
import { createTilemapChunkOrchestrator } from "@gwenjs/physics2d/helpers/orchestration";
import { buildTilemapPhysicsChunks } from "@gwenjs/physics2d/tilemap";

/** One object for the boxes and for the drawing. Wider and higher than a chunk, not symmetric, with holes. */
const level = {
  tiles: Array.from({ length: 24 * 18 }, (_, at) => ((at % 24) * 7 + Math.floor(at / 24) * 3) % 5),
  mapWidthTiles: 24,
  mapHeightTiles: 18,
  tileSizePx: 16,
};
const [x, y] = [-190, -140];

export const Level = defineScene("level", () => {
  const physics = usePhysics2D();
  const chunks = buildTilemapPhysicsChunks(level);
  const walls = createTilemapChunkOrchestrator(physics, {
    source: level,
    initial: chunks,
    origin: { x, y },
  });
  onEnter(() => {
    walls.syncVisibleChunks(chunks.chunks);
    // `pointQuery` names the entities at a point, and a wall has none. A ray that starts in a box goes nowhere.
    const isSolid = (left: number, top: number): boolean => {
      const ray = { origin: { x: left, y: top }, direction: { x: 1, y: 0 }, maxDist: 0.01 };
      const { hit, distance } = castRay(physics, ray);
      return hit && distance === 0;
    };
    Object.assign(window, { isSolid });
  });
  onExit(() => walls.dispose());
  const image = { kind: "image", key: "plain", url: "/art/plain.png" } as const;
  useTiles({ grid: level, image, at: [x, y] });
});

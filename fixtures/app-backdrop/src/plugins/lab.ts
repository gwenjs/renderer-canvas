import { definePlugin } from "@gwenjs/kit/plugin";
import type { BoxLook, SceneryLook, TilesHandle, TilesLook } from "@gwenjs/schema";

export type Camera = readonly [x: number, y: number, zoom: number, turn?: number];
type Area = readonly [x: number, y: number, width: number, height: number];

/** What an actor at (30, 20) draws. */
export interface Drawn {
  readonly maps?: readonly TilesLook[];
  readonly scenery?: readonly SceneryLook[];
  readonly box?: BoxLook;
}

/** What the Playwright spec drives. */
export interface BackdropLab {
  /** Makes one actor in the scene. The id is for `set` and `remove`. */
  add(drawn: Drawn): Promise<number>;
  set(id: number, map: number, change: Parameters<TilesHandle["set"]>[0]): void;
  remove(id: number): void;
  /** Changes the objects that the maps were made with. */
  spoil(): void;
  /** Points the camera of a viewport. */
  look(camera: Camera, viewport?: string): void;
  split(views: Readonly<Record<string, Area>>): void;
  /** Resolves when the last change is on the screen: a renderer blends the camera of two steps. */
  drawn(): Promise<void>;
  /** What came on `engine.errors`. */
  errors(): readonly string[];
}

declare global {
  interface Window {
    backdropLab?: Partial<BackdropLab>;
  }
}

export const lab: Partial<BackdropLab> = {};

export default definePlugin(() => ({
  name: "backdrop:lab",
  setup(engine) {
    lab.look = ([x, y, zoom, turn = 0], viewportId = "main") =>
      engine.inject("cameraManager").set(viewportId, {
        worldTransform: { position: { x, y, z: 0 }, rotation: { x: 0, y: 0, z: turn } },
        projection: { type: "orthographic", zoom, near: -1000, far: 1000 },
        viewportId,
        active: true,
        priority: 0,
      });
    lab.split = (views) => {
      for (const [id, [x, y, width, height]] of Object.entries(views))
        engine.inject("viewportManager").set(id, { x, y, width, height });
    };
    window.backdropLab = lab;
  },
}));

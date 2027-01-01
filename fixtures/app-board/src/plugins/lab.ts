import { definePlugin } from "@gwenjs/kit/plugin";
import type { BoxLook, ImageLook } from "@gwenjs/schema";

/** One actor of the board: its looks, in the order they are made. */
export interface PieceProps {
  readonly looks: readonly BoxLook[];
  readonly images?: readonly ImageLook[];
  /** The place of the actor. `null`: the actor has no transform. */
  readonly at: readonly [x: number, y: number] | null;
  readonly turn?: number;
  readonly scale?: readonly [x: number, y: number];
  /** It moves to the right, in units by second. */
  readonly speed?: number;
}

/** What the Playwright spec drives. */
export interface BoardLab {
  /** Makes one actor in the board. The id is for `remove` and `change`. */
  add(props: PieceProps): Promise<number>;
  remove(id: number): void;
  /** The game stops this actor, and lets it go on. */
  pause(id: number): void;
  resume(id: number): void;
  change(id: number, look: number, change: Partial<BoxLook>): void;
  changeImage(id: number, image: number, change: Partial<ImageLook>): void;
  /** Loads a picture. Resolves with the code of the failure, or with nothing. */
  preload(url: string): Promise<string | undefined>;
  /** The codes and the urls that came on `engine.errors`. */
  errors(): readonly string[];
  /** Why: the error that each of them brings, as a text. */
  reasons(): readonly string[];
  /** Takes an actor out of a pool of the board, and gives it back. */
  take(props: PieceProps): Promise<number>;
  release(id: number): void;
  /** Like `take`, at once: it works while the board is covered and has no frame. */
  retake(props: PieceProps): number;
  /** Points a camera at (x, 0). `null`: the game has no camera. */
  look(x: number | null, zoom?: number, turn?: number): void;
  /** Gives the game a perspective camera. */
  deep(): void;
  /** Splits the screen in columns of one width: `main`, then `right` and the others. */
  split(columns?: number): void;
  /** Cuts the screen in two at this part of its width, or of its height: `main`, then `right`. */
  cut(at: number, down?: boolean): void;
  /** Gives each viewport a camera at (0, 0): the pixels and the middle of a viewport with no camera. */
  film(): void;
  push(scene: "menu" | "cave"): Promise<{ readonly ok: boolean }>;
  back(): Promise<{ readonly ok: boolean }>;
  /** Where gwen put the last actor with a speed, for the last picture: between its two last steps. */
  place(): number;
  stop(): Promise<void>;
}

declare global {
  interface Window {
    boardLab?: Partial<BoardLab>;
  }
}

export const lab: Partial<BoardLab> = {};

/** Hands the lab to the spec. The game starts with no camera. */
export default definePlugin(() => ({
  name: "board:lab",
  setup(engine) {
    const cameras = engine.inject("cameraManager");
    lab.look = (x, zoom = 1, turn = 0) => {
      cameras.clearFrame();
      if (x === null) return;
      cameras.set("main", {
        worldTransform: { position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: turn } },
        projection: { type: "orthographic", zoom, near: -1000, far: 1000 },
        viewportId: "main",
        active: true,
        priority: 0,
      });
    };
    lab.deep = () =>
      cameras.set("main", {
        worldTransform: { position: { x: 0, y: 0, z: 500 }, rotation: { x: 0, y: 0, z: 0 } },
        projection: { type: "perspective", fov: 1, near: 0.1, far: 1000 },
        viewportId: "main",
        active: true,
        priority: 0,
      });
    lab.split = (columns = 2) => {
      const viewports = engine.inject("viewportManager");
      ["main", "right", "third"].slice(0, columns).forEach((id, i) => {
        viewports.set(id, { x: i / columns, y: 0, width: 1 / columns, height: 1 });
      });
    };
    lab.cut = (at, down = false) => {
      const viewports = engine.inject("viewportManager");
      const cuts = { main: [0, at], right: [at, 1 - at] } as const;
      for (const [id, [from, size]] of Object.entries(cuts)) {
        const across = { x: from, y: 0, width: size, height: 1 };
        viewports.set(id, down ? { x: 0, y: from, width: 1, height: size } : across);
      }
    };
    lab.film = () => {
      for (const id of engine.inject("viewportManager").getAll().keys()) {
        cameras.set(id, {
          worldTransform: { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } },
          projection: { type: "orthographic", zoom: 1, near: -1000, far: 1000 },
          viewportId: id,
          active: true,
          priority: 0,
        });
      }
    };
    window.boardLab = lab;
  },
}));

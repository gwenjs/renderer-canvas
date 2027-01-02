/** Drives the game of `fixtures/app-backdrop` from a Playwright spec. */
import type { Page } from "@playwright/test";
import type { TileGrid, TilesLook } from "@gwenjs/schema";
import type { BackdropLab, Drawn } from "../../fixtures/app-backdrop/src/plugins/lab.js";
import { png } from "../support/png.js";
import type { Pixel } from "../support/png.js";
import { tell, watch } from "./backdrop-state.js";

export const SIDE = 16;
/** The tiles 1 to 8 of `plain.png`, 4 on a row: each has one colour. */
export const COLOURS: readonly Pixel[] = [
  [255, 0, 0, 255],
  [0, 255, 0, 255],
  [0, 0, 255, 255],
  [255, 255, 0, 255],
  [0, 255, 255, 255],
  [255, 0, 255, 255],
  [255, 128, 0, 255],
  [128, 0, 255, 255],
];
export const numberAt = (x: number, y: number): number =>
  Math.floor(y / SIDE) * 4 + Math.floor(x / SIDE);
export const FILES: Record<string, Buffer> = {
  "plain.png": png(64, 32, (x, y) => COLOURS[numberAt(x, y)] ?? [0, 0, 0, 0]),
  // Greens of two kinds on the tiles 6, 8, 14 and 16. All the others are red: none of them is in the map.
  "green.png": png(64, 64, (x, y) =>
    [5, 7, 13, 15].includes(numberAt(x, y))
      ? [0, (x * 7 + y * 13 + ((x * y) % 5)) % 2 === 0 ? 100 : 220, 0, 255]
      : [255, 0, 0, 255],
  ),
  "glass.png": png(16, 16, () => [0, 255, 0, 128]),
  // One pixel less than two tiles on each side.
  "short.png": png(31, 31, (x, y) => COLOURS[y > 15 ? 1 : x > 15 ? 2 : 0] ?? [0, 0, 0, 0]),
  "large.png": png(64, 64, () => [0, 0, 255, 255]),
  "big.png": png(256, 256, () => [0, 0, 255, 255]),
  // Scenery: no pixel of it is clear or has red.
  "hills.png": png(300, 200, (x, y) => [0, x % 250, y, 255]),
  "dots.png": png(5, 7, (x, y) => [0, x * 50, y * 30, 255]),
  // Its left half is green, its right half is blue.
  "halves.png": png(100, 40, (x) => (x < 50 ? [0, 255, 0, 255] : [0, 0, 255, 255])),
};
export const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;

export const call = <K extends keyof BackdropLab>(
  page: Page,
  name: K,
  ...args: Parameters<BackdropLab[K]>
): Promise<Awaited<ReturnType<BackdropLab[K]>>> =>
  page.evaluate(
    async ([key, values]) => {
      const run: unknown = window.backdropLab?.[key];
      if (typeof run !== "function") throw new Error(`no ${key}`);
      return run(...values);
    },
    [name, args] as const,
  );

/** Opens the game. `held`: the pictures come when the test calls what this returns. */
export async function start(page: Page, held = false): Promise<() => void> {
  await watch(page);
  let release = (): void => {};
  const free = held ? new Promise<void>((done) => (release = done)) : undefined;
  await page.route("**/art/*", async (route) => {
    await free;
    const body = FILES[route.request().url().split("/").at(-1) ?? ""];
    await route.fulfill(body ? { contentType: "image/png", body } : { status: 404 });
  });
  await page.goto("/");
  await page.waitForFunction(() => window.backdropLab?.drawn !== undefined);
  return release;
}

/** Makes an actor, once its pictures are loaded. */
export async function add(page: Page, drawn: Drawn): Promise<number> {
  await page.evaluate(
    (urls) =>
      Promise.all(
        urls.map((url) =>
          Object.assign(new Image(), { src: url })
            .decode()
            .catch(() => {}),
        ),
      ),
    [...(drawn.maps ?? []), ...(drawn.scenery ?? [])].map(({ image }) => image.url),
  );
  return call(page, "add", drawn);
}

/** The pixels of the canvas, once the last change is drawn: one `r,g,b,a` for each point. */
export async function pixelsAt(
  page: Page,
  points: readonly (readonly [x: number, y: number])[],
): Promise<string[]> {
  await call(page, "drawn");
  return page.locator("canvas").evaluate((canvas: HTMLCanvasElement, asked) => {
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d");
    if (copy === null) throw new Error("no context");
    copy.drawImage(canvas, 0, 0);
    const { data } = copy.getImageData(0, 0, canvas.width, canvas.height);
    return asked.map(([x, y]) => {
      const at = (Math.floor(y) * canvas.width + Math.floor(x)) * 4;
      return data.slice(at, at + 4).join();
    });
  }, points);
}

/** The box of what is drawn: left, top, width, height, in pixels of the canvas. */
export async function extent(page: Page): Promise<number[]> {
  await call(page, "drawn");
  return page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const copy = new OffscreenCanvas(width, height).getContext("2d");
    if (copy === null) throw new Error("no context");
    copy.drawImage(canvas, 0, 0);
    const { data } = copy.getImageData(0, 0, width, height);
    let [left, top, right, bottom] = [width, height, 0, 0];
    for (let at = 0; at < width * height; at += 1) {
      if (data[at * 4 + 3] === 0) continue;
      const [x, y] = [at % width, Math.floor(at / width)];
      [left, top] = [Math.min(left, x), Math.min(top, y)];
      [right, bottom] = [Math.max(right, x + 1), Math.max(bottom, y + 1)];
    }
    return [left, top, right - left, bottom - top];
  });
}

/** One block of `columns` by `rows` tiles, all the same. */
export const block = (columns: number, rows: number, tile = 1, tileSizePx = SIDE): TileGrid => ({
  tiles: Array.from({ length: columns * rows }, () => tile),
  mapWidthTiles: columns,
  mapHeightTiles: rows,
  tileSizePx,
});
export const BLOCK: TilesLook = { grid: block(4, 2), image: art("plain.png"), pixelated: true };

export const GREENS: TileGrid = {
  ...block(200, 50),
  tiles: Array.from({ length: 10_000 }, (_, at) => [6, 8, 14, 16][(at * 7 + (at >> 3)) % 4] ?? 6),
};
export const ZOOMS = [0.75, 1, 1.25, 1.5, 2, 3.7];
export const FRACTIONS = [0, 0.1, 0.25, 1 / 3, 0.5];

/** At each zoom and each fraction of a place: how many pixels of the canvas are wrong. */
export async function sweep(page: Page, half: boolean, turn = 0): Promise<string[]> {
  const seen: string[] = [];
  for (const zoom of ZOOMS) {
    for (const fraction of FRACTIONS) {
      await call(page, "look", [13 + fraction, 5 + fraction, zoom, turn]);
      await call(page, "drawn");
      const [wrong, total] = await page
        .locator("canvas")
        .evaluate((canvas: HTMLCanvasElement, glass) => {
          const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d");
          if (copy === null) throw new Error("no context");
          copy.drawImage(canvas, 0, 0);
          const { data } = copy.getImageData(0, 0, canvas.width, canvas.height);
          let bad = 0;
          for (let at = 0; at < data.length; at += 4) {
            const [red = 0, , , alpha = 0] = data.subarray(at, at + 4);
            if (glass ? Math.abs(alpha - 128) > 2 : red > 0 || alpha < 255) bad += 1;
          }
          return [bad, data.length / 4] as const;
        }, half);
      if (wrong > 0 && seen.length === 0) await tell(page, true);
      if (wrong > 0) seen.push(`zoom ${zoom}, camera + ${fraction}: ${wrong} of ${total}`);
    }
  }
  return seen;
}

/** What covers the view at any place. */
export const COVERS = {
  hard: {
    maps: [{ grid: GREENS, image: art("green.png"), pixelated: true, at: [-1607.3, -388.3] }],
  },
  smooth: { maps: [{ grid: GREENS, image: art("green.png"), at: [-1607.3, -388.3] }] },
  glass: { maps: [{ grid: block(200, 50), image: art("glass.png"), at: [-1607.3, -388.3] }] },
  hills: { scenery: [{ image: art("hills.png"), repeat: "both", at: [-7.3, 11.7] }] },
  dots: {
    scenery: [{ image: art("dots.png"), repeat: "both", pixelated: true, at: [-7.3, 11.7] }],
  },
} as const satisfies Record<string, Drawn>;

/** Wider than two chunks, not symmetric, with holes. */
export const DATA: TileGrid = {
  ...block(40, 30),
  tiles: Array.from({ length: 1200 }, (_, at) => {
    const [x, y] = [at % 40, Math.floor(at / 40)];
    return (7 * x + 3 * y + x * y) % 9;
  }),
};

export interface Count {
  /** The pictures that a frame draws on the canvas of the game. */
  readonly draws: number;
  /** The chunks that exist, and their pixels. */
  readonly chunks: number;
  readonly pixels: number;
  /** All those that were made. */
  readonly made: number;
}

export async function countDraws(page: Page): Promise<Count> {
  await call(page, "drawn");
  return page.evaluate(async () => {
    window.backdropDraws = { now: 0, last: 0 };
    for (let i = 0; i < 3; i += 1) await new Promise((done) => requestAnimationFrame(done));
    // The one of one pixel is how gwen sees that the browser lost the others.
    const made = (window.backdropChunks ?? []).filter(({ height }) => height !== 1);
    const held = made.filter(({ width }) => width > 0);
    const pixels = held.reduce((sum, { width, height }) => sum + width * height, 0);
    return { draws: window.backdropDraws.last, chunks: held.length, pixels, made: made.length };
  });
}

declare global {
  interface Window {
    /** The pictures drawn on the canvas of the game since its last clear, and before it. */
    backdropDraws?: { now: number; last: number };
    /** The canvases that the page made, but the one of the game. */
    backdropChunks?: HTMLCanvasElement[];
  }
}

/** Counts from now what the page draws and the canvases it makes. Call it before `start`. */
export async function count(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const { createElement } = Document.prototype;
    const made: HTMLCanvasElement[] = [];
    window.backdropChunks = made;
    Object.assign(Document.prototype, {
      createElement(this: Document, ...given: Parameters<typeof createElement>) {
        const element = createElement.apply(this, given);
        if (element instanceof HTMLCanvasElement) made.push(element);
        return element;
      },
    });
    const proto = CanvasRenderingContext2D.prototype;
    const { clearRect, drawImage } = proto;
    proto.clearRect = function clear(...given) {
      // The canvas of the game is in the page, and a chunk is not.
      if (this.canvas.isConnected && window.backdropDraws)
        window.backdropDraws = { now: 0, last: window.backdropDraws.now };
      made.splice(0, made.length, ...made.filter((one) => !one.isConnected));
      clearRect.apply(this, given);
    };
    Object.assign(proto, {
      drawImage(this: CanvasRenderingContext2D, ...given: Parameters<typeof drawImage>) {
        if (this.canvas.isConnected && window.backdropDraws) window.backdropDraws.now += 1;
        drawImage.apply(this, given);
      },
    });
  });
}

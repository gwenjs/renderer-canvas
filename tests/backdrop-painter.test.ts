// @vitest-environment happy-dom
/** What the painter asks of a 2D context. It needs no engine and no renderer. `tests/e2e` reads the pixels. */
import type { BackdropView } from "@gwenjs/renderer-core";
import type { TileGrid } from "@gwenjs/schema";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createBackdropPainter } from "../src/backdrop-painter.js";
import type { Backdrop, BackdropPainter } from "../src/backdrop-painter.js";

/** One picture drawn on a canvas: from where, and the numbers after it. */
interface Drawn {
  readonly on: HTMLCanvasElement;
  readonly source: unknown;
  readonly at: readonly number[];
  readonly alpha: number;
  readonly smooth: boolean;
}

let drawn: Drawn[] = [];
/** The canvases that the browser refuses to draw. */
let refused: unknown;
/** A 2D context that draws nothing and says what it is asked. */
function contextOf(canvas: HTMLCanvasElement): object {
  const made = {
    canvas,
    globalAlpha: 1,
    imageSmoothingEnabled: true,
    drawImage(source: unknown, ...at: number[]) {
      if (source === refused) throw new Error("the browser refuses it");
      const { globalAlpha: alpha, imageSmoothingEnabled: smooth } = made;
      drawn.push({ on: canvas, source, at, alpha, smooth });
    },
  };
  return made;
}

const real = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "getContext");
beforeEach(() => {
  drawn = [];
  refused = undefined;
  const contexts = new WeakMap<HTMLCanvasElement, object>();
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value(this: HTMLCanvasElement) {
      const context = contexts.get(this) ?? contextOf(this);
      contexts.set(this, context);
      return context;
    },
  });
});
afterEach(() => {
  if (real) Object.defineProperty(HTMLCanvasElement.prototype, "getContext", real);
});

const VIEW: BackdropView = {
  x: 0,
  y: 0,
  zoom: 1,
  density: 1,
  width: 400,
  height: 300,
  angle: 0,
};

function open() {
  const painter = createBackdropPainter();
  const screen = document.createElement("canvas");
  const context = screen.getContext("2d");
  if (context === null) throw new Error("no context");
  /** What one picture of the game draws on the screen. */
  const paint = (view: Partial<BackdropView>, ...backdrops: Backdrop[]): Drawn[] => {
    drawn = [];
    painter.beginPicture();
    painter.draw(context, { ...VIEW, ...view }, backdrops);
    return drawn.filter(({ on }) => on === screen);
  };
  return { painter, paint };
}

/** A map of `columns` by `rows` tiles, all the same. */
const block = (columns: number, rows: number, tileSizePx = 16, tile = 1): TileGrid => ({
  tiles: Array.from({ length: columns * rows }, () => tile),
  mapWidthTiles: columns,
  mapHeightTiles: rows,
  tileSizePx,
});

/** The cells of a map whose picture has 4 tiles, 2 on a row. */
function cellsOf(painter: BackdropPainter, grid: TileGrid) {
  const side = (grid.tileSizePx ?? 16) * 2;
  const ref = { kind: "image", key: "sheet", url: "/sheet.png" } as const;
  return painter.chunksOf(grid, new Image(), { ref, width: side, height: side });
}

const backdrop = (cells: Backdrop["cells"], more: Partial<Backdrop> = {}): Backdrop => ({
  rank: 0,
  smooth: false,
  style: {},
  present: true,
  cells,
  fail: (error) => {
    throw error;
  },
  ...more,
});

it("two chunks side by side meet on the same whole pixel, at any zoom and any place", () => {
  const { painter, paint } = open();
  const map = backdrop(cellsOf(painter, block(64, 64)), { style: { at: [-307.3, -388.3] } });
  for (const zoom of [0.75, 1, 1.25, 1.5, 3.7]) {
    for (const x of [0, 0.1, 1 / 3, 0.5]) {
      const view = { zoom, x, y: x, density: 1.5, width: 2400, height: 1800 };
      const places = paint(view, map).map(({ at }) => at);
      expect(places.length).toBeGreaterThan(1);
      expect(places.flat().filter((one) => !Number.isInteger(one))).toEqual([]);
      const lefts = new Set(places.map(([left = 0]) => left));
      const tops = new Set(places.map(([, top = 0]) => top));
      const last = [Math.max(...lefts), Math.max(...tops)];
      for (const [left = 0, top = 0, width = 0, height = 0] of places) {
        if (left !== last[0]) expect(lefts).toContain(left + width);
        if (top !== last[1]) expect(tops).toContain(top + height);
      }
    }
  }
});

it("a chunk holds the tiles of the data, and a chunk with no tile has no canvas", () => {
  const { painter, paint } = open();
  // 17 columns: the last one is a chunk of its own, and it is empty.
  const tiles = [4, 0, 2, ...Array<number>(14).fill(0)];
  const map = backdrop(cellsOf(painter, { tiles, mapWidthTiles: 17, mapHeightTiles: 1 }));
  const onScreen = paint({}, map);
  expect(onScreen.map(({ at }) => at)).toEqual([[200, 150, 256, 16]]);
  const inChunk = drawn.filter(({ on }) => on === onScreen[0]?.source);
  expect(inChunk.map(({ at }) => at)).toEqual([
    [16, 16, 16, 16, 0, 0, 16, 16],
    [16, 0, 16, 16, 32, 0, 16, 16],
  ]);
});

it("only the chunks that the view touches are made, and each is made once", () => {
  const { painter, paint } = open();
  const map = backdrop(cellsOf(painter, block(200, 50)));
  expect(paint({ x: 1600, y: 400 }, map)).toHaveLength(9);
  expect(drawn).toHaveLength(9 + 9 * 256);
  expect(paint({ x: 1600, y: 400 }, map)).toHaveLength(9);
  expect(drawn).toHaveLength(9);
  expect(paint({ x: -300 }, map)).toEqual([]);
});

it("past 64 MB, the chunk seen the longest ago is given back, never one of the last picture", () => {
  const { painter, paint } = open();
  // Two maps of 12 chunks of 4 MB: the limit is for both.
  const maps = [0, 1].map(() => backdrop(cellsOf(painter, block(192, 16, 64))));
  const sources = new Map<number, unknown>();
  const see = (chunk: number): boolean => {
    const map = maps[Math.floor(chunk / 12)];
    if (map === undefined) throw new Error("no map");
    const [one] = paint({ x: (chunk % 12) * 1024 + 512, y: 512 }, map);
    const kept = sources.get(chunk) === one?.source;
    sources.set(chunk, one?.source);
    return kept;
  };
  for (let chunk = 0; chunk < 16; chunk += 1) see(chunk);
  expect(see(0)).toBe(true);
  see(16);
  // The picture after gives back the oldest one: the chunk 1.
  expect([see(0), see(2)]).toEqual([true, true]);
  expect(see(1)).toBe(false);
  const all = { x: 6144, y: 512, zoom: 0.03 };
  const before = paint(all, ...maps).map(({ source }) => source);
  expect(before).toHaveLength(24);
  expect(paint(all, ...maps).map(({ source }) => source)).toEqual(before);
});

it("large tiles make chunks of 1024 pixels at most, and never less than one tile", () => {
  const { painter, paint } = open();
  const sizeOf = (size: number) =>
    paint({ zoom: 0.01 }, backdrop(cellsOf(painter, block(4, 4, size)))).map(({ source }) =>
      source instanceof HTMLCanvasElement ? [source.width, source.height] : [],
    );
  expect(sizeOf(256)).toEqual([[1024, 1024]]);
  expect(sizeOf(400)).toEqual(Array(4).fill([800, 800]));
  expect(sizeOf(2000)).toEqual(Array(16).fill([2000, 2000]));
});

it("`free` gives the chunks of its map back, and those of another map stay", () => {
  const { painter, paint } = open();
  const [one, two] = [0, 1].map(() => backdrop(cellsOf(painter, block(4, 4))));
  if (!one || !two) throw new Error("no map");
  const chunks = paint({}, one, two).map(({ source }) => source);
  one.cells?.free();
  expect(chunks).toEqual([
    expect.objectContaining({ width: 0 }),
    expect.objectContaining({ width: 64 }),
  ]);
});

it("`sort` puts them from back to front: by order, then the first one made behind", () => {
  const { painter } = open();
  const made = ([rank, order]: readonly [number, number?]) =>
    backdrop(undefined, { rank, style: order === undefined ? {} : { order } });
  const all = ([[2], [1, 5], [0], [3, -1], [4, 0]] as const).map(made);
  painter.sort(all);
  expect(all.map(({ rank }) => rank)).toEqual([3, 0, 2, 4, 1]);
});

it("draws with the opacity and the pixels of each one, and nothing of a hidden one", () => {
  const { painter, paint } = open();
  const cells = cellsOf(painter, block(4, 4));
  const looks = paint(
    {},
    backdrop(cells, { style: { opacity: 0.5 } }),
    backdrop(cells, { smooth: true, style: { opacity: 7 } }),
    backdrop(cells, { style: { opacity: Number.NaN } }),
    backdrop(cells, { style: { opacity: -1 } }),
    backdrop(cells, { style: { visible: false } }),
    backdrop(cells, { present: false }),
    backdrop(undefined),
  );
  expect(looks.map(({ alpha, smooth }) => [alpha, smooth])).toEqual([
    [0.5, false],
    [1, true],
    [1, false],
    [0, false],
  ]);
});

it("one that the browser refuses is told to it alone, and the next ones are drawn", () => {
  const { painter, paint } = open();
  const told: unknown[] = [];
  const first = backdrop(cellsOf(painter, block(4, 4)), { fail: (error) => told.push(error) });
  const second = backdrop(cellsOf(painter, block(4, 4)));
  refused = paint({}, first)[0]?.source;
  expect(paint({}, first, second)).toHaveLength(1);
  expect(told).toEqual([new Error("the browser refuses it")]);
});

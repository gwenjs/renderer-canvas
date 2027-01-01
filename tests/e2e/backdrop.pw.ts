/** The maps of `useTiles`, in a built game: the pixels of the canvas are those of the data. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { TileGrid, TilesLook } from "@gwenjs/schema";
import type { BackdropLab, Drawn } from "../../fixtures/app-backdrop/src/plugins/lab.js";
import { png } from "../support/png.js";
import type { Pixel } from "../support/png.js";

test.use({ baseURL: "http://127.0.0.1:4198", viewport: { width: 400, height: 300 } });

const SIDE = 16;
/** The tiles 1 to 8 of `plain.png`, 4 on a row: each has one colour. */
const COLOURS: readonly Pixel[] = [
  [255, 0, 0, 255],
  [0, 255, 0, 255],
  [0, 0, 255, 255],
  [255, 255, 0, 255],
  [0, 255, 255, 255],
  [255, 0, 255, 255],
  [255, 128, 0, 255],
  [128, 0, 255, 255],
];
const numberAt = (x: number, y: number): number => Math.floor(y / SIDE) * 4 + Math.floor(x / SIDE);
const FILES: Record<string, Buffer> = {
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
};
const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;

const call = <K extends keyof BackdropLab>(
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
async function start(page: Page, held = false): Promise<() => void> {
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
async function add(page: Page, drawn: Drawn): Promise<number> {
  await page.evaluate(
    (urls) =>
      Promise.all(
        urls.map((url) =>
          Object.assign(new Image(), { src: url })
            .decode()
            .catch(() => {}),
        ),
      ),
    (drawn.maps ?? []).map(({ image }) => image.url),
  );
  return call(page, "add", drawn);
}

/** The pixels of the canvas, once the last change is drawn: one `r,g,b,a` for each point. */
async function pixelsAt(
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
async function extent(page: Page): Promise<number[]> {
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
const block = (columns: number, rows: number, tile = 1, tileSizePx = SIDE): TileGrid => ({
  tiles: Array.from({ length: columns * rows }, () => tile),
  mapWidthTiles: columns,
  mapHeightTiles: rows,
  tileSizePx,
});
const BLOCK: TilesLook = { grid: block(4, 2), image: art("plain.png"), pixelated: true };

const GREENS: TileGrid = {
  ...block(200, 50),
  tiles: Array.from({ length: 10_000 }, (_, at) => [6, 8, 14, 16][(at * 7 + (at >> 3)) % 4] ?? 6),
};
const ZOOMS = [0.75, 1, 1.25, 1.5, 2, 3.7];
const FRACTIONS = [0, 0.1, 0.25, 1 / 3, 0.5];

/** At each zoom and each fraction of a place: how many pixels of the canvas are not as `wrong` wants. */
async function sweep(page: Page, half: boolean): Promise<string[]> {
  const seen: string[] = [];
  for (const zoom of ZOOMS) {
    for (const fraction of FRACTIONS) {
      await call(page, "look", [13 + fraction, 5 + fraction, zoom]);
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
      if (wrong > 0) seen.push(`zoom ${zoom}, camera + ${fraction}: ${wrong} of ${total}`);
    }
  }
  return seen;
}

for (const density of [1, 1.5, 2]) {
  test.describe(`at density ${density}`, () => {
    test.use({ deviceScaleFactor: density });
    for (const pixelated of [true, false]) {
      test(`a map of 200 x 50 ${pixelated ? "hard" : "smooth"} tiles shows no background and no neighbour tile of the picture`, async ({
        page,
      }) => {
        await start(page);
        const look = { grid: GREENS, image: art("green.png"), pixelated };
        await add(page, { maps: [{ ...look, at: [-1607.3, -388.3] }] });
        expect(await sweep(page, false)).toEqual([]);
      });
    }

    test("half clear tiles have no darker line where two chunks meet", async ({ page }) => {
      await start(page);
      const maps = [
        { grid: block(200, 50), image: art("glass.png"), at: [-1607.3, -388.3] },
      ] as const;
      await add(page, { maps });
      expect(await sweep(page, true)).toEqual([]);
    });
  });
}

/** Wider than two chunks, not symmetric, with holes. */
const DATA: TileGrid = {
  ...block(40, 30),
  tiles: Array.from({ length: 1200 }, (_, at) => {
    const [x, y] = [at % 40, Math.floor(at / 40)];
    return (7 * x + 3 * y + x * y) % 9;
  }),
};

for (const [zoom, x, y] of [
  [0.75, 0, 0],
  [1, 16, -8],
  [1.5, -35, 27],
  [2, 101, -53],
] as const) {
  test(`at zoom ${zoom}, each tile of the map is the one of the data, and 0 is a hole`, async ({
    page,
  }) => {
    await start(page);
    await add(page, { maps: [{ ...BLOCK, grid: DATA, at: [-320, -240] }] });
    await call(page, "look", [x, y, zoom]);
    const cells = Array.from(DATA.tiles, (tile, at) => {
      const middle = [at % 40, Math.floor(at / 40)].map((one) => one * SIDE + SIDE / 2);
      const place = [
        200 + (-320 + (middle[0] ?? 0) - x) * zoom,
        150 + (-240 + (middle[1] ?? 0) - y) * zoom,
      ] as const;
      return { place, colour: (COLOURS[tile - 1] ?? [0, 0, 0, 0]).join() };
    }).filter(({ place: [left, top] }) => left > 0 && left < 400 && top > 0 && top < 300);
    expect(cells.length).toBeGreaterThan(100);
    expect(
      await pixelsAt(
        page,
        cells.map(({ place }) => place),
      ),
    ).toEqual(cells.map(({ colour }) => colour));
  });
}

interface Count {
  /** The pictures that a frame draws on the canvas of the game. */
  readonly draws: number;
  /** The chunks that exist, and their pixels. */
  readonly chunks: number;
  readonly pixels: number;
  /** All those that were made. */
  readonly made: number;
}

async function countDraws(page: Page): Promise<Count> {
  await call(page, "drawn");
  return page.evaluate(async () => {
    window.backdropDraws = { now: 0, last: 0 };
    for (let i = 0; i < 3; i += 1) await new Promise((done) => requestAnimationFrame(done));
    const made = window.backdropChunks ?? [];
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
async function count(page: Page): Promise<void> {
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

test("only the chunks that touch the view are made and drawn", async ({ page }) => {
  await count(page);
  await start(page);
  await add(page, { maps: [{ ...BLOCK, grid: block(200, 50) }] });
  // A chunk has 256 units on each side, and the view has 400 by 300.
  await call(page, "look", [1600, 400, 1]);
  expect(await countDraws(page), "in the middle").toMatchObject({ draws: 9, chunks: 9 });
  await call(page, "look", [0, 0, 1]);
  expect(await countDraws(page), "at the corner").toMatchObject({ draws: 1, chunks: 10 });
  await call(page, "look", [-300, 0, 1]);
  expect(await countDraws(page), "outside").toMatchObject({ draws: 0, chunks: 10 });
});

test("past 64 MB of chunks, those seen the longest ago are given back, never one that is seen", async ({
  page,
}) => {
  await count(page);
  await start(page);
  // 24 chunks of 1024 by 1024 pixels: 4 MB each.
  const maps = [{ grid: block(384, 16, 1, 64), image: art("large.png"), pixelated: true }];
  const id = await add(page, { maps });
  const see = async (chunk: number): Promise<Count> => {
    await call(page, "look", [chunk * 1024 + 512, 512, 1]);
    return countDraws(page);
  };
  for (let chunk = 0; chunk < 16; chunk += 1) await see(chunk);
  expect(await see(0), "the first one again").toMatchObject({ draws: 1, chunks: 16, made: 16 });
  expect(await see(16), "one more").toMatchObject({ draws: 1, chunks: 16, made: 17 });
  expect(await see(0), "the first one was kept").toMatchObject({ chunks: 16, made: 17 });
  expect(await see(1), "the second one was not").toMatchObject({ chunks: 16, made: 18 });
  expect(await pixelsAt(page, [[200, 150]])).toEqual(["0,0,255,255"]);
  await call(page, "look", [12_288, 512, 0.01]);
  const all = await countDraws(page);
  expect(all, "all of them at once").toMatchObject({ draws: 24, chunks: 24 });
  expect(await countDraws(page), "none is made again").toEqual(all);
  await call(page, "remove", id);
  expect(await countDraws(page), "after the actor").toMatchObject({ draws: 0, chunks: 0 });
});

test("large tiles make chunks of 1024 pixels at most", async ({ page }) => {
  await count(page);
  await start(page);
  await add(page, {
    maps: [{ grid: block(8, 8, 1, 256), image: art("big.png"), at: [-1024, -1024] }],
  });
  expect(await countDraws(page)).toMatchObject({
    draws: 4,
    chunks: 4,
    pixels: 4 * 1024 * 1024,
  });
});

for (const [zoom, half] of [
  [1, 50],
  [2, 100],
] as const) {
  test(`at zoom ${zoom}, a camera that moves by 100 moves a layer at 0.5 by ${half} pixels, and one at 0 by none`, async ({
    page,
  }) => {
    await start(page);
    await add(page, { maps: [{ ...BLOCK, parallax: [0.5, 0] }] });
    const other = await add(page, { maps: [{ ...BLOCK, parallax: [0, 0.5] }] });
    const [width, height] = [64 * zoom, 32 * zoom];
    await call(page, "set", other, 0, { visible: false });
    await call(page, "look", [0, 0, zoom]);
    expect(await extent(page)).toEqual([200, 150, width, height]);
    await call(page, "look", [100, 100, zoom]);
    expect(await extent(page)).toEqual([200 - half, 150, width, height]);
    await call(page, "set", other, 0, { visible: true });
    // Both: from the left of the first one to the top of the second one.
    expect(await extent(page)).toEqual([200 - half, 150 - half, width + half, height + half]);
  });
}

test("a map stands in the world, not at its actor, and with no camera (0, 0) is the middle", async ({
  page,
}) => {
  await start(page);
  await add(page, { maps: [{ ...BLOCK, at: [-10, 5] }], box: { w: 2, h: 2, color: "#ffffff" } });
  expect(await extent(page)).toEqual([190, 155, 64, 32]);
});

test("a map is behind the looks, or in front of them all, and then by order and by age", async ({
  page,
}) => {
  await start(page);
  const tile = (n: number): TilesLook => ({ ...BLOCK, grid: block(4, 4, n) });
  const middle = [[230, 170]] as const;
  const [red, green, blue] = [
    [255, 0, 0, 255].join(),
    [0, 255, 0, 255].join(),
    [0, 0, 255, 255].join(),
  ];
  const id = await add(page, {
    maps: [tile(1), tile(2)],
    box: { w: 20, h: 20, color: "#0000ff", order: -5 },
  });
  expect(await pixelsAt(page, [...middle, [210, 160]])).toEqual([blue, green]);
  await call(page, "set", id, 0, { order: 1 });
  expect(await pixelsAt(page, [...middle, [210, 160]])).toEqual([blue, red]);
  await call(page, "set", id, 1, { order: 1 });
  expect(await pixelsAt(page, [[210, 160]]), "equal orders").toEqual([green]);
  const front = await add(page, {
    maps: [
      { ...tile(1), front: true },
      { ...tile(2), front: true, order: -1 },
    ],
  });
  expect(await pixelsAt(page, middle), "in front").toEqual([red]);
  await call(page, "set", front, 0, { opacity: 0 });
  expect(await pixelsAt(page, middle)).toEqual([green]);
  await call(page, "remove", front);
  expect(await pixelsAt(page, middle), "after their actor").toEqual([blue]);
});

test("nothing is drawn before the picture is there, and the last `set` made until then wins", async ({
  page,
}) => {
  const release = await start(page, true);
  const id = await call(page, "add", { maps: [BLOCK] });
  await call(page, "set", id, 0, { at: [50, 50], opacity: 0.2 });
  await call(page, "set", id, 0, { at: [-100, -50] });
  expect(await extent(page)).toEqual([400, 300, -400, -300]);
  release();
  await expect.poll(() => extent(page)).toEqual([100, 100, 64, 32]);
  expect(await pixelsAt(page, [[110, 110]])).toEqual(["255,0,0,51"]);
});

test("the map is read at the call: what the game changes later in its objects is not seen", async ({
  page,
}) => {
  await start(page);
  await add(page, { maps: [BLOCK] });
  await call(page, "spoil");
  expect(await extent(page)).toEqual([200, 150, 64, 32]);
});

test("two viewports show the map each with its camera, and nothing out of their pixels", async ({
  page,
}) => {
  await start(page);
  await add(page, { maps: [{ ...BLOCK, grid: DATA, at: [-320, -240] }] });
  await call(page, "split", { main: [0, 0, 0.3, 1], right: [0.3, 0.5, 0.7, 0.5] });
  await call(page, "look", [8, 8, 1], "main");
  await call(page, "look", [-100, 40, 2], "right");
  const tile = (x: number, y: number): string => {
    const at = Math.floor((y + 240) / SIDE) * 40 + Math.floor((x + 320) / SIDE);
    return (COLOURS[(DATA.tiles[at] ?? 0) - 1] ?? [0, 0, 0, 0]).join();
  };
  const points: (readonly [x: number, y: number])[] = [];
  const colours: string[] = [];
  for (let x = 2; x < 400; x += 9) {
    for (let y = 2; y < 300; y += 9) {
      points.push([x, y]);
      // The middle of `main` is (60, 150). The one of `right` is (260, 225).
      if (x < 120) colours.push(tile(x + 0.5 - 60 + 8, y + 0.5 - 150 + 8));
      else if (y < 150) colours.push("0,0,0,0");
      else colours.push(tile((x + 0.5 - 260) / 2 - 100, (y + 0.5 - 225) / 2 + 40));
    }
  }
  expect(await pixelsAt(page, points)).toEqual(colours);
});

/** In production: the tiles that are drawn, one letter for each cell of 3 by 2. Under it, a good map of tiles 3. */
async function cellsOf(page: Page, look: Partial<TilesLook>): Promise<string> {
  await add(page, {
    maps: [
      { ...BLOCK, ...look, at: [0, 0] },
      { ...BLOCK, grid: block(3, 1, 3), at: [0, 32] },
    ],
  });
  const points = Array.from(
    { length: 9 },
    (_, at) => [208 + (at % 3) * 16, 158 + Math.floor(at / 3) * 16] as const,
  );
  const letters = new Map(COLOURS.map((colour, at) => [colour.join(), `${at + 1}`]));
  return (await pixelsAt(page, points)).map((one) => letters.get(one) ?? ".").join("");
}

for (const [name, look, seen] of [
  [
    "a side of the map is not a whole number",
    { grid: { tiles: [1, 2, 3, 4, 5, 6], mapWidthTiles: 2.5, mapHeightTiles: 2 } },
    "......",
  ],
  [
    "the side of a tile is 0",
    { grid: { tiles: [1, 2, 3, 4, 5, 6], mapWidthTiles: 3, mapHeightTiles: 2, tileSizePx: 0 } },
    "......",
  ],
  [
    "tiles are missing",
    { grid: { tiles: [1, 2, 3, 4], mapWidthTiles: 3, mapHeightTiles: 2 } },
    "1234..",
  ],
  [
    "tiles are too many",
    { grid: { tiles: [1, 2, 3, 4, 5, 6, 7, 8], mapWidthTiles: 3, mapHeightTiles: 2 } },
    "123456",
  ],
  [
    "a number is negative or not whole",
    { grid: { tiles: [1, -2, 1.5, 4, 5, 6], mapWidthTiles: 3, mapHeightTiles: 2 } },
    "1..456",
  ],
  [
    "a number is above the picture",
    { grid: { tiles: [1, 9, 3, 0x80000001, 5, 6], mapWidthTiles: 3, mapHeightTiles: 2 } },
    "1.3.56",
  ],
  [
    "the picture has a part of a tile",
    {
      image: art("short.png"),
      grid: { tiles: [1, 2, 1, 1, 1, 1], mapWidthTiles: 3, mapHeightTiles: 2 },
    },
    "1.1111",
  ],
] as const) {
  test(`in production, when ${name}, the good tiles are drawn with no error`, async ({ page }) => {
    await start(page);
    expect(await cellsOf(page, look)).toBe(`${seen}333`);
    expect(await call(page, "errors")).toEqual([]);
  });
}

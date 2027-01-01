/** `useImage` and `preloadImage` of `@gwenjs/renderer-canvas/visual`, read on the pixels. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { ImageLook } from "@gwenjs/schema";
import { BACK, add, call } from "./board.js";
import { png } from "../support/png.js";
import type { Pixel } from "../support/png.js";
import { colours, extent, frames, picture } from "./screen.js";

const [RED, GREEN, BLUE, WHITE] = ["#ff0000", "#00ff00", "#0000ff", "#ffffff"] as const;
const [R, G, B, W]: readonly Pixel[] = [
  [255, 0, 0, 255],
  [0, 255, 0, 255],
  [0, 0, 255, 255],
  [255, 255, 255, 255],
];
if (R === undefined || G === undefined || B === undefined || W === undefined) throw new Error();

/** 40 by 20. Red and green over white and blue, 20 by 10 each. */
const sheet = png(40, 20, (x, y) => (y < 10 ? (x < 20 ? R : G) : x < 20 ? W : B));
const FILES: Record<string, Buffer> = {
  "sheet.png": sheet,
  "slow.png": sheet,
  "grey.png": png(10, 10, (x) => [128, 128, 128, x < 5 ? 255 : 0]),
  "later.png": png(10, 10, () => B),
  "glass.png": png(10, 10, () => [255, 255, 255, 128]),
  // White, then red that nobody can see.
  "edge.png": png(2, 1, (x) => (x === 0 ? W : [255, 0, 0, 0])),
  "pair.png": png(2, 1, (x) => (x === 0 ? R : G)),
  // 64 by 64, each pixel another colour.
  "noise.png": png(64, 64, (x, y) => [(x * 97) % 256, (y * 61) % 256, (x * y * 31) % 256, 255]),
  // The sheet times #f80, for the CSS.
  "tinted.png": png(40, 20, (x, y) => [x < 20 ? 255 : 0, y < 10 === x < 20 ? 0 : 136, 0, 255]),
};

const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;
const SHEET = art("sheet.png");

/** The files that wait for `open`, and how many times each file was asked. */
let gates = new Map<string, () => void>();
let waiting = new Set<string>();
let asked = new Map<string, number>();
let problems: string[] = [];

/** `name` waits for `open(name)` before it is sent. */
const hold = async (page: Page, name: string): Promise<void> => {
  const opened = new Promise<void>((done) => gates.set(name, done));
  await page.route(`**/art/${name}`, async (route) => {
    waiting.add(name);
    await opened;
    await route.fallback();
  });
};
const open = async (page: Page, name: string): Promise<void> => {
  await expect.poll(() => waiting.has(name), `the game asks for ${name}`).toBe(true);
  const answered = page.waitForResponse(`**/art/${name}`);
  gates.get(name)?.();
  await (await answered).finished();
  await frames(page, 6);
};

test.beforeEach(async ({ page }) => {
  gates = new Map();
  waiting = new Set();
  asked = new Map();
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.route("**/art/*", async (route) => {
    const name = route.request().url().split("/").at(-1) ?? "";
    asked.set(name, (asked.get(name) ?? 0) + 1);
    const body = FILES[name];
    await (body
      ? route.fulfill({ contentType: "image/png", body })
      : route.fulfill({ status: 404 }));
  });
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const { clearRect, fillRect, drawImage } = proto;
    const { getContext } = HTMLCanvasElement.prototype;
    const canvases = new Set<HTMLCanvasElement>();
    Object.assign(HTMLCanvasElement.prototype, {
      getContext(this: HTMLCanvasElement, ...given: Parameters<typeof getContext>) {
        canvases.add(this);
        return getContext.apply(this, given);
      },
    });
    // The files that the game loaded, to break one of them later.
    const files: HTMLImageElement[] = [];
    const { decode } = HTMLImageElement.prototype;
    HTMLImageElement.prototype.decode = function keep() {
      files.push(this);
      return decode.call(this);
    };
    window.boardBreak = async (name) => {
      for (const file of files.filter(({ src }) => src.endsWith(name))) {
        const broken = new Promise((done) => file.addEventListener("error", done, { once: true }));
        file.src = "data:image/png;base64,AAAA";
        await broken;
      }
    };
    window.boardReload = (name, url) => {
      for (const file of files.filter(({ src }) => src.endsWith(name))) file.src = url;
    };
    window.boardCopies = () =>
      [...canvases]
        .filter((one) => one.style.width === "" && one.width > 0 && one.height > 1)
        .map((one) => one.width * one.height);
    const draws: number[] = [];
    window.boardDraws = draws;
    let pictures = 0;
    proto.clearRect = function clear(...given) {
      pictures += 1;
      clearRect.apply(this, given);
    };
    proto.fillRect = function fill(...given) {
      draws.push(pictures);
      fillRect.apply(this, given);
    };
    Object.assign(proto, {
      drawImage(this: CanvasRenderingContext2D, ...given: Parameters<typeof drawImage>) {
        draws.push(pictures);
        drawImage.apply(this, given);
      },
    });
  });
  await start(page);
});

/** Open the board, with the pictures that most tests draw. */
async function start(page: Page): Promise<void> {
  await page.goto("http://127.0.0.1:4191/");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
  for (const name of ["sheet.png", "grey.png", "glass.png", "edge.png", "pair.png"])
    expect(await call(page, "preload", `/art/${name}`)).toBeUndefined();
}

test.afterEach(() => expect(problems).toEqual([]));

declare global {
  interface Window {
    /** The pixels of each canvas, but the one of the renderer, that still has memory. */
    boardCopies?: () => number[];
    /** How many patterns are not collected. */
    boardPatterns?: () => number;
    /** The browser refuses to draw a loaded file from now on. */
    boardBreak?: (name: string) => Promise<void>;
    /** The browser loads another file in the place of a loaded one: it cannot repeat it yet. */
    boardReload?: (name: string, url: string) => void;
    /** The number of the frame of each draw, counted on the page. */
    boardDraws?: number[];
  }
}

const copies = (page: Page): Promise<number[]> =>
  page.evaluate(() => window.boardCopies?.() ?? [-1]);

test("a picture has the size and the colours of its file, one unit for one pixel, and y goes down", async ({
  page,
}) => {
  await add(page, { at: [100, 50], images: [{ image: SHEET }] });
  expect(await extent(page, BACK)).toEqual([80, 40, 40, 20]);
  const at = [
    [81, 41],
    [118, 41],
    [81, 58],
    [118, 58],
  ] as const;
  expect(await colours(page, at)).toEqual([RED, GREEN, WHITE, BLUE]);
});

test("a side that is not given comes from the frame, from the ratio, or from one copy", async ({
  page,
}) => {
  const size = async () => (await extent(page, BACK)).slice(2);
  const cases = [
    [{ frame: [20, 0, 20, 10] }, [20, 10]],
    [{ w: 80 }, [80, 40]],
    [{ h: 10 }, [20, 10]],
    [{ w: 60, frame: [0, 0, 20, 20] }, [60, 60]],
    [{ w: 30, h: 50 }, [30, 50]],
    [{ repeat: [16, 8] }, [16, 8]],
    [{ w: 64, repeat: [16, 8] }, [64, 8]],
    [{ h: 24, repeat: [16, 8] }, [16, 24]],
  ] as const;
  for (const [look, expected] of cases) {
    const id = await add(page, { images: [{ image: SHEET, ...look }] });
    expect(await size(), JSON.stringify(look)).toEqual(expected);
    await call(page, "remove", id);
  }
  const id = await add(page, { images: [{ image: SHEET, w: 80 }] });
  await call(page, "changeImage", id, 0, { w: 40 });
  expect(await size()).toEqual([40, 20]);
  await call(page, "changeImage", id, 0, { frame: [0, 0, 10, 20] });
  expect(await size()).toEqual([40, 80]);
  await call(page, "changeImage", id, 0, { h: 10 });
  expect(await size()).toEqual([40, 10]);
});

test("repeat starts at the top left of the box, whatever the anchor, and cuts the last copy", async ({
  page,
}) => {
  const id = await add(page, { images: [{ image: SHEET, w: 36, h: 16, repeat: [20, 10] }] });
  const inBox = (left: number, top: number) =>
    [
      [left + 2, top + 2],
      [left + 12, top + 2],
      [left + 2, top + 7],
      [left + 22, top + 2],
      [left + 34, top + 2],
      [left + 12, top + 12],
    ] as const;
  const copies = [RED, GREEN, WHITE, RED, GREEN, GREEN];
  expect(await extent(page, BACK)).toEqual([-18, -8, 36, 16]);
  expect(await colours(page, inBox(-18, -8))).toEqual(copies);
  await call(page, "changeImage", id, 0, { anchor: [0, 0] });
  expect(await colours(page, inBox(0, 0))).toEqual(copies);
  // The whole box is mirrored: the copy that is cut is on the left.
  await call(page, "changeImage", id, 0, { flipX: true });
  const mirrored = inBox(0, 0).map(([x, y]) => [35 - x, y] as const);
  expect(await colours(page, mirrored)).toEqual(copies);
  await call(page, "remove", id);
  // A box smaller than one copy shows the start of it.
  await add(page, { images: [{ image: SHEET, w: 10, h: 5, repeat: [20, 10] }] });
  const corners = [
    [-5, -2],
    [4, -2],
    [-5, 1],
    [4, 1],
  ] as const;
  expect(await colours(page, corners)).toEqual([RED, RED, RED, RED]);
});

test("repeat fills the size that was asked, even when it is no whole number of copies or pixels of the file", async ({
  page,
}) => {
  for (const [w, h, repeat] of [
    [60, 60, [128, 64]],
    [61, 37, [13, 7]],
  ] as const) {
    const id = await add(page, { images: [{ image: SHEET, w, h, repeat, anchor: [0, 0] }] });
    expect(await extent(page, BACK)).toEqual([0, 0, w, h]);
    await call(page, "remove", id);
  }
});

test("set changes the size of the copies", async ({ page }) => {
  const id = await add(page, { images: [{ image: SHEET, w: 80, repeat: [40, 20] }] });
  const at = [-30, -10, 10, 30].map((x) => [x, -5] as const);
  expect(await colours(page, at)).toEqual([RED, GREEN, RED, GREEN]);
  await call(page, "changeImage", id, 0, { repeat: [80, 20] });
  expect(await colours(page, at)).toEqual([RED, RED, GREEN, GREEN]);
});

test("a frame that repeats takes no colour from the rest of the file, on any edge", async ({
  page,
}) => {
  const part = { image: SHEET, frame: [20, 0, 20, 10] } as const;
  // On half a pixel, the centre of a pixel falls on the edge of the copies.
  await add(page, {
    at: [0.5, 0.5],
    images: [
      { image: SHEET, frame: [20, 0, 20, 10], w: 200, h: 120, repeat: [50, 30] },
      { image: SHEET, frame: [20, 0, 20, 10], w: 100, h: 60, anchor: [0.5, 2], flipX: true },
      { ...part, w: 100, h: 20, repeat: [50, 20], anchor: [0.5, 7], pixelated: true },
    ],
  });
  const points = Array.from({ length: 280 * 200 }, (_, i): [number, number] => [
    (i % 280) - 140,
    Math.floor(i / 280) - 140,
  ]);
  const seen = new Set(await colours(page, points));
  expect(seen).toContain(GREEN);
  // The edges of the box are soft: green over the page, with no red, no blue and no white.
  const [red, blue] = [1, 5].map(
    (at) => (hex: string) => Number.parseInt(hex.slice(at, at + 2), 16),
  );
  expect(
    [...seen].filter((hex) => (red?.(hex) ?? 255) > 0x20 || (blue?.(hex) ?? 255) > 0x20),
  ).toEqual([]);
});

test("a picture with a side of zero or less, of its box, its part or a copy, draws nothing", async ({
  page,
}) => {
  const looks = [
    { w: 0 },
    { w: 0, h: 40 },
    { w: 40, h: -1 },
    { w: 40, h: 40, frame: [0, 0, 0, 10] },
    { repeat: [0, 0] },
    { w: 40, h: 40, repeat: [0, 0] },
    { w: 40, h: 40, repeat: [0, 10] },
    { w: 40, h: 40, repeat: [10, -10] },
  ] as const;
  for (const look of looks) {
    const id = await add(page, { images: [{ image: SHEET, ...look }] });
    expect(await extent(page, BACK), JSON.stringify(look)).toEqual([]);
    await call(page, "remove", id);
  }
  expect(await call(page, "errors")).toEqual([]);
});

test("a flip mirrors the picture and does not move the box", async ({ page }) => {
  const id = await add(page, { images: [{ image: SHEET, anchor: [0, 0], flipX: true }] });
  const at = [
    [5, 5],
    [35, 5],
    [5, 15],
    [35, 15],
  ] as const;
  expect(await extent(page, BACK)).toEqual([0, 0, 40, 20]);
  expect(await colours(page, at)).toEqual([GREEN, RED, BLUE, WHITE]);
  await call(page, "changeImage", id, 0, { flipX: false, flipY: true });
  expect(await extent(page, BACK)).toEqual([0, 0, 40, 20]);
  expect(await colours(page, at)).toEqual([WHITE, BLUE, RED, GREEN]);
  // On half a pixel, the centres of the outer pixels are on the edges of the box.
  await call(page, "remove", id);
  await add(page, { at: [0.5, 0.5], images: [{ image: SHEET, flipX: true }] });
  const [left = 0, top = 0, width = 0, height = 0] = await extent(page, BACK);
  const corners = [
    [left, top],
    [left + width - 1, top],
    [left, top + height - 1],
    [left + width - 1, top + height - 1],
  ] as const;
  expect(await colours(page, corners)).toEqual([GREEN, RED, BLUE, WHITE]);
});

test("tint multiplies the values of the file as they are written, keeps what is clear, and goes away with undefined", async ({
  page,
}) => {
  const id = await add(page, { images: [{ image: art("grey.png"), w: 40, tint: "#f80" }] });
  const at = [
    [-15, 0],
    [15, 0],
  ] as const;
  // 128 * 136 / 255 is 68: no change to linear light, before or after.
  expect(await colours(page, at)).toEqual(["#804400", BACK]);
  await call(page, "changeImage", id, 0, { tint: undefined });
  expect(await colours(page, at)).toEqual(["#808080", BACK]);
});

test("a tint and clear pixels mix with what is behind as CSS does", async ({ page }) => {
  await add(page, { images: [{ image: SHEET, tint: "#804020" }] });
  expect(
    await colours(page, [
      [-10, -5],
      [10, -5],
      [-10, 5],
    ]),
  ).toEqual(["#800000", "#004000", "#804020"]);
  await add(page, { at: [100, 0], images: [{ image: art("glass.png") }] });
  await add(page, { at: [200, 0], images: [{ image: SHEET, opacity: 0.4 }] });
  // 255 * 128 / 255 + 32 * 127 / 255, then 255 * 0.4 + 32 * 0.6 = 121.2.
  expect(
    await colours(page, [
      [100, 0],
      [190, 5],
    ]),
  ).toEqual(["#909090", "#797979"]);
  // Between white and clear red, the filter gives white that fades: no red.
  await add(page, { at: [0, 100], images: [{ image: art("edge.png"), w: 80 }] });
  const fade = await colours(
    page,
    Array.from({ length: 80 }, (_, i) => [i - 40, 100] as const),
  );
  expect(new Set(fade).size).toBeGreaterThan(10);
  for (const colour of fade) expect(colour).toMatch(/^#(..)\1\1$/);
});

test("a file of another origin is drawn when its server allows it", async ({ page }) => {
  await page.route("http://cdn.test/sheet.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: sheet,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  const url = "http://cdn.test/sheet.png";
  expect(await call(page, "preload", url)).toBeUndefined();
  await add(page, { images: [{ image: { kind: "image", key: "cdn", url } }] });
  expect(await colours(page, [[-10, -5]])).toEqual([RED]);
});

test("pixelated keeps hard pixels, for the life of the look", async ({ page }) => {
  const image = art("pair.png");
  const at = [
    [-2, 0],
    [1, 0],
  ] as const;
  const hard = await add(page, { images: [{ image, w: 80, pixelated: true }] });
  expect(await colours(page, at)).toEqual([RED, GREEN]);
  await call(page, "changeImage", hard, 0, { pixelated: false });
  expect(await colours(page, at)).toEqual([RED, GREEN]);
  await call(page, "remove", hard);
  await add(page, { images: [{ image, w: 80 }] });
  const soft = await colours(page, at);
  expect(soft).not.toContain(RED);
  expect(soft).not.toContain(GREEN);
});

/** A picture, and the CSS of the box that shows the same one: a file is scaled by a transform. */
const SAME: readonly (readonly [
  look: Omit<ImageLook, "image"> & { readonly file?: string; readonly turn?: number },
  size: readonly [w: number, h: number],
  css: string,
  transform?: string,
])[] = [
  [{ w: 80 }, [40, 20], "background: url(/art/sheet.png) no-repeat", "scale(2)"],
  [{ w: 20 }, [40, 20], "background: url(/art/sheet.png) no-repeat", "scale(0.5)"],
  [
    { w: 80, frame: [20, 0, 20, 10] },
    [20, 10],
    "background: url(/art/sheet.png) -20px 0 no-repeat",
    "scale(4)",
  ],
  [{ file: "noise.png" }, [64, 64], "background: url(/art/noise.png) no-repeat"],
  [
    { file: "noise.png", w: 40 },
    [64, 64],
    "background: url(/art/noise.png) no-repeat",
    "scale(0.625)",
  ],
  [
    { w: 80, pixelated: true, turn: 0.4 },
    [40, 20],
    "background: url(/art/sheet.png) no-repeat; image-rendering: pixelated",
    "rotate(0.4rad) scale(2)",
  ],
  [
    { tint: "#f80", opacity: 0.5 },
    [40, 20],
    "background: url(/art/tinted.png) no-repeat; opacity: 0.5",
  ],
  [
    { w: 70, h: 50, repeat: [40, 20], flipX: true },
    [70, 50],
    "background: url(/art/sheet.png)",
    "scale(-1, 1)",
  ],
  [
    { w: 80, frame: [20, 0, 20, 10], pixelated: true },
    [20, 10],
    "background: url(/art/sheet.png) -20px 0 no-repeat; image-rendering: pixelated",
    "scale(4)",
  ],
  [{ w: 81, repeat: [27, 14] }, [120, 20], "background: url(/art/sheet.png)", "scale(0.675, 0.7)"],
];

test("a picture that is scaled, turned, clear or repeated has the pixels that the browser gives to CSS, but on the soft edges of copies", async ({
  page,
}) => {
  await call(page, "preload", "/art/noise.png");
  // The centre of some pixels of a reduced file falls between two pixels of the file: which one the browser
  // takes depends on the place. At these places, CSS and the canvas take the same one.
  const at = (i: number) => [(i % 5) * 100 - 550, Math.floor(i / 5) * 100 - 50] as const;
  for (const [i, [{ file = "sheet.png", turn = 0, ...look }]] of SAME.entries())
    await add(page, { at: at(i), turn, images: [{ image: art(file), ...look }] });
  const canvas = await picture(page);
  await page.evaluate(
    async (boxes) => {
      document.querySelector("canvas")?.remove();
      for (const [x, y, w, h, css, transform = ""] of boxes) {
        const box = document.createElement("div");
        // From the place of the actor, as in a game: another order rounds a reduced file in another way.
        box.style.cssText = `position: fixed; left: 50%; top: 50%; transform-origin: 0 0; width: ${w}px; height: ${h}px; ${css}`;
        box.style.transform = `translate(${x}px, ${y}px) ${transform} translate(${-w / 2}px, ${-h / 2}px)`;
        document.body.append(box);
      }
      const files = ["sheet", "noise", "tinted"].map((name) => {
        const file = new Image();
        file.src = `/art/${name}.png`;
        return file.decode();
      });
      await Promise.all(files);
    },
    SAME.map(([, [w, h], css, transform], i) => [...at(i), w, h, css, transform] as const),
  );
  await frames(page, 6);
  const css = await picture(page);
  const { width, height } = css;
  const cellOf = (i: number): number => {
    const [column, row] = [
      Math.floor((i % width) / 100 - width / 200 + 6),
      Math.floor(Math.floor(i / width) / 100 - height / 200 + 1),
    ];
    return column < 0 || column > 4 || row < 0 || row > 1 ? -1 : row * 5 + column;
  };
  const empty = Number.parseInt(BACK.slice(1), 16);
  const seen = new Set(css.pixels.flatMap((colour, i) => (colour === empty ? [] : [cellOf(i)])));
  expect([...seen].sort((a, b) => a - b)).toEqual(SAME.map((_, i) => i));
  /** One colour all around the pixel, in the picture of the CSS. */
  const flat = (i: number): boolean =>
    [-1, 0, 1].every((down) =>
      [-1, 0, 1].every((across) => css.pixels[i + down * width + across] === css.pixels[i]),
    );
  // Copies of 27 by 14 pixels of a file of 40 by 20: their edges are soft, each in its own way.
  const soft = SAME.length - 1;
  const wrong = canvas.pixels.flatMap((colour, i) => {
    if (colour === css.pixels[i] || (cellOf(i) === soft && !flat(i))) return [];
    return [`${JSON.stringify(SAME[cellOf(i)]?.[0])}: ${i % width},${Math.floor(i / width)}`];
  });
  expect(wrong).toEqual([]);
});

test("for equal orders the last look made is in front, a box or a picture", async ({ page }) => {
  await add(page, { looks: [{ w: 80, h: 80, color: BLUE }] });
  await add(page, { images: [{ image: SHEET, w: 60, h: 60 }] });
  await add(page, { looks: [{ w: 20, h: 20, color: "#ff0" }] });
  const at = [
    [35, -35],
    [25, -25],
    [0, 0],
  ] as const;
  expect(await colours(page, at)).toEqual([BLUE, GREEN, "#ffff00"]);
});

test("a picture that loads is not drawn, then it is there with the look of the moment, after one request for ten actors", async ({
  page,
}) => {
  await hold(page, "slow.png");
  const ids: number[] = [];
  for (let i = 0; i < 10; i += 1)
    ids.push(await add(page, { images: [{ image: art("slow.png") }] }));
  expect(await extent(page, BACK)).toEqual([]);
  for (const id of ids)
    await call(page, "changeImage", id, 0, { frame: [20, 0, 20, 20], w: 40, flipY: true });
  await open(page, "slow.png");
  expect(await extent(page, BACK)).toEqual([-20, -20, 40, 40]);
  expect(
    await colours(page, [
      [0, -15],
      [0, 15],
    ]),
  ).toEqual([BLUE, GREEN]);
  expect(asked.get("slow.png")).toBe(1);
});

test("set of a picture that is not there takes the old one away, and a load that ends too late shows nothing", async ({
  page,
}) => {
  await hold(page, "slow.png");
  await hold(page, "later.png");
  const id = await add(page, { images: [{ image: SHEET }] });
  await call(page, "changeImage", id, 0, { image: art("slow.png") });
  expect(await extent(page, BACK)).toEqual([]);
  await call(page, "changeImage", id, 0, { image: art("later.png") });
  await open(page, "slow.png");
  expect(await extent(page, BACK)).toEqual([]);
  await open(page, "later.png");
  expect(await extent(page, BACK)).toEqual([-5, -5, 10, 10]);
  expect(await colours(page, [[0, 0]])).toEqual([BLUE]);
});

test("a file that does not load draws nothing and is one error, whatever the number of actors", async ({
  page,
}) => {
  await hold(page, "none.png");
  for (let i = 0; i < 10; i += 1) await add(page, { images: [{ image: art("none.png") }] });
  // Asked by a look that has another picture since: the file is missing all the same.
  await hold(page, "gone.png");
  const other = await add(page, { images: [{ image: art("gone.png") }] });
  await call(page, "changeImage", other, 0, { image: art("none.png") });
  await open(page, "gone.png");
  expect(await call(page, "errors")).toEqual(["RENDERER:IMAGE_LOAD_FAILED /art/gone.png"]);
  await open(page, "none.png");
  const failure = "RENDERER:IMAGE_LOAD_FAILED /art/none.png";
  expect((await call(page, "errors")).slice(1)).toEqual([failure]);
  expect(await extent(page, BACK)).toEqual([]);
  // No new request for a change of the same look, as an animation makes at each frame.
  await call(page, "changeImage", other, 0, { w: 50 });
  await call(page, "changeImage", other, 0, { frame: [0, 0, 5, 5] });
  expect(asked.get("none.png")).toBe(1);
  // The next look asks for the file again.
  await add(page, { images: [{ image: art("none.png") }] });
  await expect.poll(async () => (await call(page, "errors")).slice(1)).toEqual([failure, failure]);
  expect(asked.get("none.png")).toBe(2);
  expect(await call(page, "preload", "/art/other.png")).toBe("RENDERER:IMAGE_LOAD_FAILED");
  expect(await call(page, "errors")).toHaveLength(3);
});

test("a file that does not load is no error once its actor is gone, or the engine", async ({
  page,
}) => {
  await hold(page, "none.png");
  await hold(page, "half.png");
  await hold(page, "nothing.png");
  const id = await add(page, { images: [{ image: art("none.png") }, { image: art("half.png") }] });
  await add(page, { images: [{ image: art("half.png") }] });
  await call(page, "remove", id);
  await open(page, "none.png");
  expect(await call(page, "errors")).toEqual([]);
  // One of its two actors is still there.
  await open(page, "half.png");
  expect(await call(page, "errors")).toEqual(["RENDERER:IMAGE_LOAD_FAILED /art/half.png"]);
  await add(page, { images: [{ image: art("nothing.png") }] });
  await call(page, "stop");
  await open(page, "nothing.png");
  expect(await call(page, "errors")).toHaveLength(1);
});

test("a preloaded picture is drawn in the first frame of its actor", async ({ page }) => {
  await hold(page, "slow.png");
  /** How many draw calls the first frame of an actor has: a box, and a picture that is there. */
  const first = async (name: string) => {
    await page.evaluate(() => window.boardDraws?.splice(0));
    const looks = [{ w: 80, h: 80, color: WHITE }] as const;
    const id = await add(page, { looks, images: [{ image: art(name) }] });
    const calls = await page.evaluate(
      () => window.boardDraws?.filter((frame, _, all) => frame === all[0]).length,
    );
    return { id, calls };
  };
  // The control: with no preload, the first frame has the box alone.
  const { id, calls } = await first("slow.png");
  expect(calls).toBe(1);
  await open(page, "slow.png");
  await call(page, "remove", id);
  expect(await call(page, "preload", "/art/later.png")).toBeUndefined();
  expect((await first("later.png")).calls).toBe(2);
  expect(await colours(page, [[0, 0]])).toEqual([BLUE]);
});

test("a picture is not drawn while the scene of its actor sleeps, and it comes back", async ({
  page,
}) => {
  await add(page, { images: [{ image: SHEET }] });
  await call(page, "push", "cave");
  expect(await extent(page, BACK)).toEqual([]);
  await call(page, "back");
  expect(await extent(page, BACK)).toEqual([-20, -10, 40, 20]);
});

test("a half clear pixel takes the tint, and no more of it than its share", async ({ page }) => {
  await add(page, { images: [{ image: art("glass.png"), tint: "#804020" }] });
  // 128 * 128 / 255 + 32 * 127 / 255, and the same with 64 and with 32.
  expect(await colours(page, [[0, 0]])).toEqual(["#503020"]);
});

test("one tinted copy for all the looks of one part and one tint, freed with the last of them", async ({
  page,
}) => {
  const image = { image: SHEET, frame: [20, 0, 20, 10], tint: "#f80" } as const;
  await add(page, { images: [{ image: SHEET }] });
  expect(await copies(page)).toEqual([]);
  const ids = [
    await add(page, { images: [image, image] }),
    await add(page, { images: [{ ...image, pixelated: true }] }),
  ];
  expect(await copies(page)).toEqual([200]);
  // Another part for one of the three, then its tint goes away.
  await call(page, "changeImage", ids[1] ?? -1, 0, { frame: [0, 0, 20, 20] });
  expect(await copies(page)).toEqual([200, 400]);
  await call(page, "changeImage", ids[1] ?? -1, 0, { tint: undefined });
  expect(await copies(page)).toEqual([200]);
  await call(page, "remove", ids[0] ?? -1);
  expect(await copies(page)).toEqual([]);
});

test("two tints of one part are two copies", async ({ page }) => {
  const image = { image: SHEET, frame: [0, 10, 20, 10] } as const;
  await add(page, { at: [-50, 0], images: [{ ...image, tint: "#f00" }] });
  await add(page, { at: [50, 0], images: [{ ...image, tint: "#00f" }] });
  expect(await copies(page)).toEqual([200, 200]);
  const at = [
    [-50, 0],
    [50, 0],
  ] as const;
  expect(await colours(page, at)).toEqual([RED, BLUE]);
});

test("a look that draws nothing any more holds no copy", async ({ page }) => {
  const id = await add(page, { images: [{ image: SHEET, w: 40, tint: "#f80" }] });
  expect(await copies(page)).toEqual([800]);
  await call(page, "changeImage", id, 0, { w: 0 });
  expect(await copies(page)).toEqual([]);
  await call(page, "changeImage", id, 0, { w: 40 });
  expect(await copies(page)).toEqual([800]);
  await call(page, "changeImage", id, 0, { image: art("none.png") });
  expect(await copies(page)).toEqual([]);
});

test("a picture that repeats, then draws nothing, holds no pattern", async ({ page }) => {
  await page.evaluate(() => {
    const patterns: WeakRef<CanvasPattern>[] = [];
    const { createPattern } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.createPattern = function make(...given) {
      const made = createPattern.apply(this, given);
      if (made !== null) patterns.push(new WeakRef(made));
      return made;
    };
    window.boardPatterns = () => patterns.filter((one) => one.deref() !== undefined).length;
  });
  const browser = await page.context().newCDPSession(page);
  /** How many patterns something still holds. */
  const held = async () => {
    await browser.send("HeapProfiler.collectGarbage");
    return page.evaluate(() => window.boardPatterns?.());
  };
  const id = await add(page, { images: [{ image: SHEET, w: 80, repeat: [40, 20] }] });
  expect(await held()).toBe(1);
  await call(page, "changeImage", id, 0, { w: 0 });
  expect(await held()).toBe(0);
});

test("a clear part with a tint draws nothing", async ({ page }) => {
  const image = { image: art("grey.png"), w: 50, h: 50, tint: "#f80", pixelated: true } as const;
  await add(page, { images: [{ ...image, frame: [5, 0, 5, 10] }] });
  expect(await copies(page)).toEqual([50]);
  expect(await extent(page, BACK)).toEqual([]);
});

test("a part of half a pixel is drawn, in a colour of the file", async ({ page }) => {
  const image = { image: SHEET, w: 20, h: 20, tint: "#fff", pixelated: true } as const;
  await add(page, { images: [{ ...image, frame: [0, 0, 0.5, 10] }] });
  // Half on the red, half on the green.
  await add(page, { at: [50, 0], images: [{ ...image, frame: [19.5, 0, 1, 10] }] });
  const [thin, both] = await colours(page, [
    [0, 0],
    [50, 0],
  ]);
  expect(thin).toBe(RED);
  expect([RED, GREEN]).toContain(both);
});

test("a part that is too big for a canvas is one error, and the others are drawn", async ({
  page,
}) => {
  const frame = [0, 0, 40_000, 40_000] as const;
  await add(page, { at: [-100, 0], images: [{ image: SHEET, frame }] });
  await add(page, { at: [100, 0], images: [{ image: SHEET, frame, tint: "#f80" }] });
  await add(page, { looks: [{ w: 20, h: 20, color: GREEN }] });
  expect(await colours(page, [[0, 0]])).toEqual([GREEN]);
  const refused = "RENDERER_CANVAS:LOOK_NOT_DRAWN /art/sheet.png";
  expect(await call(page, "errors")).toEqual([refused, refused]);
  expect(await copies(page)).toEqual([]);
});

test("the copies leave with the engine, and a load that ends after its actor makes none", async ({
  page,
}) => {
  await hold(page, "slow.png");
  const late = await add(page, { images: [{ image: art("slow.png"), tint: "#f00" }] });
  await call(page, "remove", late);
  await open(page, "slow.png");
  expect(await copies(page)).toEqual([]);
  await add(page, { images: [{ image: SHEET, tint: "#f80" }] });
  await add(page, { images: [{ image: SHEET, frame: [0, 0, 20, 10], w: 90, repeat: [40, 20] }] });
  // The whole file repeats with no copy.
  await add(page, { images: [{ image: SHEET, w: 90, repeat: [40, 20] }] });
  expect(await copies(page)).toEqual([800, 200]);
  await call(page, "stop");
  expect(await copies(page)).toEqual([]);
});

test("a picture that the browser cannot repeat is one error, and it is drawn when it can", async ({
  page,
}) => {
  await hold(page, "slow.png");
  const id = await add(page, { images: [{ image: SHEET, w: 40, h: 20 }] });
  // In one task: the file still has its size, and no pixel.
  await page.evaluate((to) => {
    window.boardReload?.("sheet.png", "/art/slow.png");
    window.boardLab?.changeImage?.(to, 0, { w: 80, h: 40, repeat: [40, 20] });
  }, id);
  await frames(page, 6);
  expect(await extent(page, BACK)).toEqual([]);
  expect(await call(page, "errors")).toEqual(["RENDERER_CANVAS:LOOK_NOT_DRAWN /art/sheet.png"]);
  await open(page, "slow.png");
  await call(page, "changeImage", id, 0, { repeat: [40, 20] });
  expect(await extent(page, BACK)).toEqual([-40, -20, 80, 40]);
  expect(await call(page, "errors")).toHaveLength(1);
});

test("a picture that the browser refuses to draw is one error, and the others and the next frames are right", async ({
  page,
}) => {
  await call(page, "split");
  // In each viewport: a box, the picture over it, then a box beside.
  await add(page, { looks: [{ w: 80, h: 80, color: BLUE }] });
  const whole = { image: SHEET, frame: [0, 0, 40, 20], pixelated: true } as const;
  const id = await add(page, { images: [whole] });
  await add(page, { at: [100, 0], looks: [{ w: 20, h: 20, color: GREEN }] });
  const at = [
    [-330, -5],
    [-220, 0],
    [310, -5],
    [420, 0],
  ] as const;
  expect(await colours(page, at)).toEqual([RED, GREEN, RED, GREEN]);
  await page.evaluate(() => window.boardBreak?.("sheet.png"));
  await frames(page, 6);
  expect(await colours(page, at)).toEqual([BLUE, GREEN, BLUE, GREEN]);
  const refused = ["RENDERER_CANVAS:LOOK_NOT_DRAWN /art/sheet.png"];
  expect(await call(page, "errors")).toEqual(refused);
  // It is not tried in each frame: two boxes in each of the two viewports, and no more.
  await page.evaluate(() => window.boardDraws?.splice(0));
  await frames(page, 6);
  const draws = await page.evaluate(() => window.boardDraws ?? []);
  expect(draws.length).toBeGreaterThan(0);
  expect(draws.length).toBe(new Set(draws).size * 4);
  // A tint copies the file at once: the game does not get the error of the browser.
  await call(page, "changeImage", id, 0, { tint: "#f80" });
  await add(page, { images: [{ image: SHEET, frame: [0, 0, 20, 20], tint: "#f80" }] });
  expect(await call(page, "errors")).toEqual([...refused, ...refused]);
  expect(await copies(page)).toEqual([]);
  await call(page, "changeImage", id, 0, {
    image: art("pair.png"),
    frame: [0, 0, 2, 1],
    w: 40,
    h: 40,
    tint: undefined,
  });
  expect(await colours(page, at)).toEqual([RED, GREEN, RED, GREEN]);
});

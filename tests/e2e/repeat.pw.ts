/**
 * A hard picture that repeats, drawn by `useImage` in a built game: each pixel of the screen is one pixel of the
 * file. Safari smooths a pattern that it enlarges, whatever `imageSmoothingEnabled` says (renderer-canvas#35).
 */
import { expect, test } from "../support/browsers.js";
import type { Browser, Page } from "@playwright/test";
import type { ImageLook } from "@gwenjs/schema";
import { BACK, add, call } from "./board.js";
import { png } from "../support/png.js";
import type { Pixel } from "../support/png.js";
import { extent, picture } from "./screen.js";

/** 8 by 8, each pixel far from the colour of the next ones, and from the one of the board. */
const SIDE = 8;
const at = (x: number, y: number, alpha = 255): Pixel => [
  x * 36,
  y * 36,
  (x + y) % 2 === 0 ? 255 : 90,
  alpha,
];
const FILES: Record<string, Buffer> = {
  "hard.png": png(SIDE, SIDE, (x, y) => at(x, y)),
  "glass.png": png(SIDE, SIDE, (x, y) => at(x, y, 128)),
  "other.png": png(SIDE, SIDE, (x, y) => at(y, x)),
};
const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;
/** Under the look: a pixel of the canvas with nothing on it has no colour. */
const GROUND = { w: 1000, h: 600, color: BACK } as const;
const HARD = { image: art("hard.png"), pixelated: true } as const;

declare global {
  interface Window {
    /** The canvases that the page made, but the one of the game. */
    repeatCanvases?: HTMLCanvasElement[];
    /** The pixels of the canvas for one unit of the game, when it last drew the ground. */
    repeatScale?: number;
  }
}

let problems: string[] = [];

async function start(page: Page): Promise<void> {
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.route("**/art/*", (route) => {
    const body = FILES[route.request().url().split("/").at(-1) ?? ""];
    return body
      ? route.fulfill({ contentType: "image/png", body })
      : route.fulfill({ status: 404 });
  });
  await page.addInitScript(() => {
    const made: HTMLCanvasElement[] = [];
    window.repeatCanvases = made;
    const { fillRect } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillRect = function fill(...given) {
      if (given[2] === 1000) window.repeatScale = this.getTransform().a;
      fillRect.apply(this, given);
    };
    const { createElement } = Document.prototype;
    Object.assign(Document.prototype, {
      createElement(this: Document, ...given: Parameters<typeof createElement>) {
        const element = createElement.apply(this, given);
        if (element instanceof HTMLCanvasElement) made.push(element);
        return element;
      },
    });
  });
  await page.goto("http://127.0.0.1:4191/");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
  for (const name of Object.keys(FILES))
    expect(await call(page, "preload", `/art/${name}`)).toBeUndefined();
  // The canvas of the game is in the page by now.
  await page.evaluate(() => window.repeatCanvases?.splice(0));
}

/** How many canvases were made, and the size of each one that still has memory. */
const canvases = (page: Page): Promise<{ made: number; held: string[] }> =>
  page.evaluate(() => {
    // The one of 1 pixel listens to the browser, and keeps nothing.
    const made = (window.repeatCanvases ?? []).filter(
      ({ width, height }) => width !== 1 || height !== 1,
    );
    const held = made.filter(({ width }) => width > 0);
    return { made: made.length, held: held.map(({ width, height }) => `${width}x${height}`) };
  });

/** This browser smooths an enlarged pattern. Read on the browser, not on its name: it may be repaired one day. */
const smooths = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const [file, screen] = [new OffscreenCanvas(2, 1), new OffscreenCanvas(16, 1)];
    const [ink, context] = [file.getContext("2d"), screen.getContext("2d")];
    ink?.fillRect(0, 0, 1, 1);
    const pattern = context?.createPattern(file, "repeat");
    if (!context || !pattern) throw new Error("no pattern");
    pattern.setTransform({ a: 8, d: 8 });
    context.imageSmoothingEnabled = false;
    context.fillStyle = pattern;
    context.fillRect(0, 0, 16, 1);
    const { data } = context.getImageData(0, 0, 16, 1);
    return data.some((value, i) => i % 4 === 3 && value !== 0 && value !== 255);
  });

/**
 * The canvas of the game, as a file, once its camera is there: gwen moves it between two steps of the game, which is
 * several frames on a fast screen.
 */
const shot = async (page: Page, scale: number): Promise<Buffer> => {
  await page.waitForFunction(
    (wanted) => Math.abs((window.repeatScale ?? 0) - wanted) < 1e-6,
    scale,
  );
  const url = await page.evaluate(() => document.querySelector("canvas")?.toDataURL() ?? "");
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
};

/** How many pixels of the canvas, in the box of `look`, are not the one of the file. */
async function wrong(page: Page, look: ImageLook, zoom: number, density: number): Promise<string> {
  const { w = 0, h = 0, frame = [0, 0, SIDE, SIDE], repeat = [1, 1], tint, flipX } = look;
  const unit = density * zoom;
  const { width, height, pixels } = await picture(page, shot(page, unit));
  const multiply = tint === undefined ? [255, 255, 255] : [255, 136, 0];
  const alpha = look.image.key === "glass.png" ? 128 : 255;
  /** The value of one channel on the screen: the one of the file, its tint, then what is behind. */
  const shown = (x: number, y: number): number[] =>
    at(x, y)
      .slice(0, 3)
      .map(
        (value, i) => ((value * (multiply[i] ?? 0)) / 255) * (alpha / 255) + 32 * (1 - alpha / 255),
      );
  const same = (pixel: number, wanted: number[]): boolean =>
    [pixel >> 16, (pixel >> 8) & 255, pixel & 255].every(
      (value, i) => Math.abs(value - (wanted[i] ?? 0)) <= 3,
    );
  const file = Array.from({ length: SIDE * SIDE }, (_, i) => shown(i % SIDE, Math.floor(i / SIDE)));
  let [read, bad] = [0, 0];
  pixels.forEach((pixel, i) => {
    let across = ((i % width) + 0.5 - width / 2) / unit + w / 2;
    const down = (Math.floor(i / width) + 0.5 - height / 2) / unit + h / 2;
    // The sides of the box can cover a part of a pixel.
    const side = 1 / unit;
    if (across < side || down < side || across > w - side || down > h - side) return;
    if (flipX === true) across = w - across;
    read += 1;
    const [u, v] = [
      ((across / repeat[0]) * frame[2]) % frame[2],
      ((down / repeat[1]) * frame[3]) % frame[3],
    ];
    // On the limit of two pixels of the file, or in a part that starts inside one: one of them, and no mix.
    const sharp = [u, v].every((one) => Math.abs(one - Math.round(one)) > 0.03);
    const right =
      sharp && Number.isInteger(frame[0])
        ? same(pixel, shown(frame[0] + Math.floor(u), frame[1] + Math.floor(v)))
        : file.some((one) => same(pixel, one));
    if (!right) bad += 1;
  });
  return read > 400 ? `${bad} wrong` : `${read} pixels read`;
}

const CASES: Record<string, ImageLook> = {
  "the file": { ...HARD, w: 64, h: 64, repeat: [32, 32] },
  "the last copy, cut inside a pixel of the file": { ...HARD, w: 61, h: 45, repeat: [32, 32] },
  "copies of another shape": { ...HARD, w: 90.5, h: 50, repeat: [37, 21] },
  "a part": { ...HARD, frame: [2, 3, 4, 4], w: 50, h: 50, repeat: [16, 16] },
  "a part that starts inside a pixel": {
    ...HARD,
    frame: [1.5, 2.5, 4, 4],
    w: 50,
    h: 50,
    repeat: [16, 16],
  },
  "a tint": { ...HARD, tint: "#f80", w: 64, h: 64, repeat: [32, 32] },
  "a flip": { ...HARD, flipX: true, w: 61, h: 45, repeat: [32, 32] },
  "a half clear file": { ...HARD, image: art("glass.png"), w: 64, h: 64, repeat: [32, 32] },
};

async function withDensity(
  browser: Browser,
  density: number,
  run: (page: Page) => Promise<void>,
): Promise<void> {
  const page = await browser.newPage({ deviceScaleFactor: density });
  try {
    await run(page);
  } finally {
    await page.close();
  }
}

test.afterEach(() => expect(problems).toEqual([]));

// One test for each zoom: the browsers that draw slowly stay far from the limit of a test.
for (const density of [1, 2]) {
  for (const zoom of [1, 1.37, 2]) {
    test(`a hard picture that repeats has the pixels of its file, and no mix, at density ${density} and zoom ${zoom}`, async ({
      browser,
    }) => {
      await withDensity(browser, density, async (page) => {
        await start(page);
        await call(page, "look", 0, zoom);
        const [found, wanted]: [Record<string, string>, Record<string, string>] = [{}, {}];
        for (const [name, look] of Object.entries(CASES)) {
          const id = await add(page, { looks: [GROUND], images: [look] });
          wanted[name] = "0 wrong";
          found[name] = await wrong(page, look, zoom, density);
          await call(page, "remove", id);
        }
        expect(found).toEqual(wanted);
      });
    });
  }
}

test("a ground that grows for 60 frames makes a few canvases, and is right at the end", async ({
  page,
}) => {
  await start(page);
  const look = { ...HARD, w: 32, h: 32, repeat: [32, 32] } as const;
  const id = await add(page, { looks: [GROUND], images: [look] });
  for (let step = 1; step <= 60; step += 1)
    await page.evaluate(([to, w]) => window.boardLab?.changeImage?.(to, 0, { w }), [
      id,
      32 + step * 10,
    ] as const);
  await call(page, "look", 0);
  expect(await wrong(page, { ...look, w: 632 }, 1, 1)).toBe("0 wrong");
  const { made, held } = await canvases(page);
  // The try of the browser, then 1, 2, 4, 8, 16 and 32 copies.
  expect(made).toBeLessThanOrEqual(7);
  expect(held).toEqual((await smooths(page)) ? ["256x8"] : []);
  // It goes back and forth over the same widths: nothing is made again.
  for (const w of [32, 632, 32, 632]) await call(page, "changeImage", id, 0, { w });
  expect((await canvases(page)).made).toBe(made);
});

test("the looks with one part and one tint share the canvas, and the last of them frees it", async ({
  page,
}) => {
  await start(page);
  const flaw = await smooths(page);
  const held = async () => (await canvases(page)).held;
  const look = { ...HARD, w: 64, h: 64, repeat: [32, 32] } as const;
  const [one, two] = [await add(page, { images: [look] }), await add(page, { images: [look] })];
  expect(await held()).toEqual(flaw ? ["16x16"] : []);
  // Another part, another tint, another file: the old canvas stays for the look that did not change.
  await call(page, "changeImage", one, 0, { frame: [0, 0, 4, 4] });
  expect(await held()).toEqual(flaw ? ["16x16", "8x8"] : ["4x4"]);
  await call(page, "changeImage", one, 0, { frame: [0, 0, 8, 8], tint: "#f80" });
  expect(await held()).toEqual(flaw ? ["16x16", "16x16"] : ["8x8"]);
  await call(page, "changeImage", one, 0, { tint: undefined, image: art("other.png") });
  expect(await held()).toEqual(flaw ? ["16x16", "16x16"] : ["8x8"]);
  await call(page, "remove", two);
  expect(await held()).toEqual(flaw ? ["16x16"] : ["8x8"]);
  await call(page, "remove", one);
  expect(await held()).toEqual([]);
});

test("a picture with no repeat, or a smooth one, makes no canvas: not even to try the browser", async ({
  page,
}) => {
  await start(page);
  await add(page, {
    images: [
      { ...HARD, w: 64 },
      { image: art("hard.png"), w: 64, repeat: [32, 32] },
    ],
  });
  expect(await canvases(page)).toEqual({ made: 0, held: [] });
});

test("the browser is tried once for the page", async ({ page }) => {
  await start(page);
  const flaw = await smooths(page);
  const looks = [art("hard.png"), art("other.png"), art("glass.png")].map(
    (image) => ({ ...HARD, image, w: 64, h: 64, repeat: [32, 32] }) as const,
  );
  for (const look of looks) await add(page, { images: [look] });
  // Two for the try: the pattern and what it is drawn on.
  expect((await canvases(page)).made).toBe(flaw ? 5 : 2);
});

test("a browser that refuses the try draws the pattern, with no error", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    Object.assign(HTMLCanvasElement.prototype, {
      getContext(this: HTMLCanvasElement, ...given: Parameters<typeof getContext>) {
        return this.isConnected ? getContext.apply(this, given) : null;
      },
    });
  });
  await add(page, { images: [{ ...HARD, w: 64, h: 64, repeat: [32, 32] }] });
  expect(await extent(page, BACK)).toEqual([-32, -32, 64, 64]);
  expect(await call(page, "errors")).toEqual([]);
  expect((await canvases(page)).held).toEqual([]);
});

test("the copies hold at most 4 million pixels: rounded, then as they are, then the pattern", async ({
  page,
}) => {
  await start(page);
  const flaw = await smooths(page);
  // Copies of 8 by 8 pixels: 256 by 256 of them are the limit.
  const look = { ...HARD, w: 256, h: 256, repeat: [1, 1] } as const;
  const id = await add(page, { images: [look] });
  const held = async (w: number, h: number): Promise<string[]> => {
    await call(page, "changeImage", id, 0, { w, h });
    return (await canvases(page)).held;
  };
  expect(await held(256, 256)).toEqual(flaw ? ["2048x2048"] : []);
  expect(await held(257, 256)).toEqual([]);
  // The sides are on half a pixel: each browser has its way.
  const [, , w, h] = await extent(page, BACK);
  expect([257, 258]).toContain(w);
  expect(h).toBe(256);
  // Rounded to 512 by 256 copies, it is over the limit. As it is, it is just under.
  expect(await held(257, 255)).toEqual(flaw ? ["2056x2040"] : []);
  expect(await call(page, "errors")).toEqual([]);
});

test("a side of more than 32,768 pixels is the pattern", async ({ page }) => {
  await start(page);
  const flaw = await smooths(page);
  const id = await add(page, { images: [{ ...HARD, w: 1024, h: 1, repeat: [0.25, 1] }] });
  expect((await canvases(page)).held).toEqual(flaw ? ["32768x8"] : []);
  await call(page, "changeImage", id, 0, { w: 1024.25 });
  expect((await canvases(page)).held).toEqual([]);
  expect(await call(page, "errors")).toEqual([]);
});

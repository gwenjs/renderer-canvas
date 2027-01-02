/**
 * An SVG file drawn by `useImage` at another ratio than its own, in a built game: it fills its box, as the PNG of the
 * same picture does. Firefox keeps its ratio when it draws the file itself (gwenjs/gwen#2421).
 */
import { expect, test } from "../support/browsers.js";
import type { Page } from "@playwright/test";
import type { ImageLook } from "@gwenjs/schema";
import { add, call } from "./board.js";
import { png } from "../support/png.js";
import type { Pixel } from "../support/png.js";
import { picture } from "./screen.js";

/** Four colours over four others, each on 10 by 10 units: none is its neighbour, and a part has its own. */
const COLOURS: readonly Pixel[] = [
  [255, 0, 0, 255],
  [0, 255, 0, 255],
  [0, 0, 255, 255],
  [255, 255, 0, 255],
  [0, 255, 255, 255],
  [255, 0, 255, 255],
  [255, 255, 255, 255],
  [255, 128, 0, 255],
];
const svg = (root: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${root}>${COLOURS.map(
    ([r, g, b], i) =>
      `<rect x="${(i % 4) * 10}" y="${i < 4 ? 0 : 10}" width="10" height="10" fill="rgb(${r},${g},${b})"/>`,
  ).join("")}</svg>`;
const colour = (x: number, y: number): Pixel =>
  COLOURS[Math.floor(y / 10) * 4 + Math.floor(x / 10)] ?? [0, 0, 0, 0];
const SIZED = svg('width="40" height="20" viewBox="0 0 40 20"');
const FILES: Record<string, string | Buffer> = {
  "flag.svg": SIZED,
  "other.svg": SIZED,
  /** An address that does not say what the file is. */
  flag: SIZED,
  // Its ratio is not the one of its viewBox: 10 clear units above and under the picture.
  "bands.svg": svg('width="40" height="40" viewBox="0 0 40 20"'),
  // Its viewBox is the middle of the picture: at its own size, the file shows what is around it too.
  "middle.svg": svg('width="40" height="20" viewBox="10 0 20 20"'),
  // gwen writes a size in it, and that it fills its box.
  "bare.svg": svg('viewBox="0 0 40 20"'),
  "long.svg": svg('width="4000" height="2" viewBox="0 0 40 20"'),
  "large.svg": svg('width="4000" height="2000" viewBox="0 0 40 20"'),
  "flag.png": png(40, 20, colour),
  "bands.png": png(40, 40, (x, y) => (y < 10 || y > 29 ? [0, 0, 0, 0] : colour(x, y - 10))),
};
const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;
const FLAG = art("flag.svg");

declare global {
  interface Window {
    /** The canvases that the page made, but the one of the game. */
    stretchCanvases?: HTMLCanvasElement[];
  }
}

async function start(page: Page): Promise<void> {
  await page.route("**/art/*", (route) => {
    const body = FILES[route.request().url().split("/").at(-1) ?? ""] ?? "";
    return route.fulfill({
      contentType: typeof body === "string" ? "image/svg+xml" : "image/png",
      body,
    });
  });
  await page.addInitScript(() => {
    const made: HTMLCanvasElement[] = [];
    window.stretchCanvases = made;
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
  // The canvas of the game is in the page by now.
  await page.evaluate(() => window.stretchCanvases?.splice(0));
}

interface Case {
  readonly look: ImageLook;
  /** The PNG of the same picture. */
  readonly same?: string;
  readonly scale?: readonly [x: number, y: number];
  readonly turn?: number;
}

/** How many pixels of the screen are not those of the same look with the PNG. */
async function wrong(page: Page, { look, same = "flag.png", ...pose }: Case): Promise<string> {
  const shots: number[][] = [];
  // Hard pixels: at twice or four times its size, the PNG has no mixed one, as the vectors.
  for (const image of [look, { ...look, image: art(same), pixelated: true }]) {
    expect(await call(page, "preload", image.image.url)).toBeUndefined();
    const id = await add(page, { images: [image], ...pose });
    shots.push((await picture(page)).pixels);
    await call(page, "remove", id);
  }
  const [drawn = [], wanted = []] = shots;
  expect(new Set(wanted).size).toBeGreaterThan(4);
  const far = (one: number, two: number): boolean =>
    [16, 8, 0].some((by) => Math.abs(((one >> by) & 255) - ((two >> by) & 255)) > 24);
  return `${drawn.filter((pixel, i) => far(pixel, wanted[i] ?? 0)).length} wrong`;
}

const HIGH = { image: FLAG, w: 80, h: 80 } as const;
const PART = { image: FLAG, frame: [10, 0, 20, 20], pixelated: true, w: 80, h: 40 } as const;
const CASES: Record<string, Case> = {
  "its own ratio": { look: { image: FLAG, w: 80 } },
  higher: { look: HIGH },
  wider: { look: { image: FLAG, w: 160, h: 40 } },
  "hard pixels": { look: { ...HIGH, pixelated: true } },
  "a flip": { look: { ...HIGH, flipX: true } },
  "a part": { look: PART },
  "a part and a flip": { look: { ...PART, flipX: true } },
  "the ratio of its actor": { look: { image: FLAG, w: 80 }, scale: [1, 2] },
  "a box that its actor brings back to its ratio": { look: HIGH, scale: [2, 1] },
  "a quarter of a turn": { look: HIGH, turn: Math.PI / 2 },
  "a file with bands": { look: { image: art("bands.svg"), w: 160, h: 40 }, same: "bands.png" },
  "a viewBox smaller than the file": { look: { ...HIGH, image: art("middle.svg") } },
  "a part of it": { look: { ...PART, image: art("middle.svg") } },
  "a file with no size": { look: { ...HIGH, image: art("bare.svg") } },
  "a data: url": {
    look: {
      ...HIGH,
      image: { ...FLAG, url: `data:image/svg+xml,${encodeURIComponent(SIZED)}` },
    },
  },
  "an address with no extension": { look: { ...HIGH, image: art("flag") } },
};

for (const density of [1, 2]) {
  test(`a stretched SVG has the pixels of the PNG of the same picture, at density ${density}`, async ({
    browser,
  }) => {
    const viewport = { width: 400, height: 200 };
    const page = await browser.newPage({ deviceScaleFactor: density, viewport });
    try {
      await start(page);
      const [found, wanted]: [Record<string, string>, Record<string, string>] = [{}, {}];
      for (const [name, one] of Object.entries(CASES)) {
        wanted[name] = "0 wrong";
        found[name] = await wrong(page, one);
      }
      expect(found).toEqual(wanted);
      expect(await call(page, "errors")).toEqual([]);
    } finally {
      await page.close();
    }
  });
}

/** The size of each canvas that still has memory. */
const held = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (window.stretchCanvases ?? [])
      .filter(({ width, height }) => width > 0 && height > 1)
      .map(({ width, height }) => `${width}x${height}`),
  );

/** This browser keeps the ratio of an SVG. Read on the browser, not on its name: it may be repaired one day. */
const keeps = (page: Page): Promise<boolean> =>
  page.evaluate(async (url) => {
    const file = Object.assign(new Image(), { src: url });
    await file.decode();
    const context = new OffscreenCanvas(80, 80).getContext("2d");
    context?.drawImage(file, 0, 0, 40, 20, 0, 0, 80, 80);
    return context?.getImageData(40, 2, 1, 1).data[3] === 0;
  }, FLAG.url);

test("the looks of one SVG share a canvas, and the last of them frees it", async ({ page }) => {
  await start(page);
  const flaw = await keeps(page);
  const only = (...sizes: string[]): string[] => (flaw ? sizes : []);
  await call(page, "preload", FLAG.url);
  const one = await add(page, { images: [{ ...HIGH, pixelated: true }] });
  const two = await add(page, { images: [HIGH] });
  expect(await held(page)).toEqual(only("160x80"));
  // Another file, another part: the first canvas stays for the look that did not change.
  await call(page, "preload", "/art/other.svg");
  await call(page, "changeImage", one, 0, { image: art("other.svg") });
  expect(await held(page)).toEqual(only("160x80", "160x80"));
  // The one of every browser, for a part.
  await call(page, "changeImage", one, 0, { frame: [0, 0, 10, 20] });
  expect(await held(page)).toEqual([...only("160x80"), "80x160"]);
  await call(page, "remove", two);
  expect(await held(page)).toEqual(["80x160"]);
  await call(page, "changeImage", one, 0, { tint: "#fff" });
  expect(await held(page)).toEqual(["80x160"]);
  await call(page, "changeImage", one, 0, { tint: undefined });
  expect(await held(page)).toEqual(["80x160"]);
  await call(page, "remove", one);
  expect(await held(page)).toEqual([]);
});

test("a look that grows makes a few canvases, of 16 MB at most", async ({ page }) => {
  await start(page);
  const flaw = await keeps(page);
  const id = await add(page, { images: [HIGH] });
  const made = () =>
    page.evaluate(() => (window.stretchCanvases ?? []).filter(({ height }) => height !== 1).length);
  const before = await made();
  for (let h = 100; h <= 600; h += 20) await call(page, "changeImage", id, 0, { h });
  // 8, 16 and 32 times the file.
  expect((await made()) - before).toBe(flaw ? 3 : 0);
  expect(await held(page)).toEqual(flaw ? ["1280x640"] : []);
  await call(page, "changeImage", id, 0, { h: 20_000 });
  expect(await held(page)).toEqual(flaw ? ["2560x1280"] : []);
  await call(page, "remove", id);
  // A side that no canvas of Firefox has, then a file that is itself above 16 MB.
  for (const [name, size] of [
    ["long.svg", "32000x16"],
    ["large.svg", "2000x1000"],
  ] as const) {
    await call(page, "preload", `/art/${name}`);
    const other = await add(page, { images: [{ image: art(name), w: 80, h: 80 }] });
    expect(await held(page)).toEqual(flaw ? [size] : []);
    await call(page, "remove", other);
  }
  expect(await call(page, "errors")).toEqual([]);
});

test("a PNG, and an SVG that fills its box without help, have no canvas", async ({ page }) => {
  await start(page);
  const images = [
    { ...HIGH, image: art("flag.png") },
    { ...PART, image: art("flag.png") },
    { ...HIGH, image: art("bare.svg") },
    { image: FLAG, w: 80 },
    { image: FLAG, h: 50, flipX: true },
  ];
  for (const { image } of images) await call(page, "preload", image.url);
  await add(page, { images });
  // An actor that is not there yet: it grows from nothing.
  await add(page, { images: [{ image: FLAG, w: 80 }], scale: [0, 0] });
  expect(await held(page)).toEqual([]);
});

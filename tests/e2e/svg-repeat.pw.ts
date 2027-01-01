/**
 * An SVG file that repeats, drawn by `useImage` in a built game: each copy is as sharp as the same picture drawn
 * alone, whatever the density, the zoom and the size of a copy (renderer-canvas#44).
 */
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import type { ImageLook } from "@gwenjs/schema";
import { BACK, add, call } from "./board.js";
import { png } from "../support/png.js";
import { picture } from "./screen.js";

const svg = (root: string, ink: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${root}><rect width="40" height="20" fill="#124"/>${ink}</svg>`;
/** Round and oblique sides: each size of it has its own pixels. Its two halves are not the same. */
const INK =
  '<circle cx="10" cy="10" r="8" fill="#fc0"/><path d="M24 3l12 14M36 3l-12 14" stroke="#f0f" stroke-width="1.5"/>';
const SIZED = svg('width="40" height="20" viewBox="0 0 40 20"', INK);
const FILES: Record<string, string | Buffer> = {
  "drawing.svg": SIZED,
  "other.svg": SIZED,
  /** An address that does not say what the file is. */
  drawing: SIZED,
  // gwen writes a size in it.
  "bare.svg": svg('viewBox="0 0 40 20"', INK),
  "plain.svg": svg('width="40" height="20" viewBox="0 0 40 20"', ""),
  // Half of it is not whole: on a canvas of another ratio, Firefox would leave a line on a side.
  "odd.svg":
    '<svg xmlns="http://www.w3.org/2000/svg" width="41" height="21" viewBox="0 0 41 21"><rect width="41" height="21" fill="#124"/></svg>',
  "large.svg": svg('width="4000" height="2000" viewBox="0 0 40 20"', INK),
  "drawing.png": png(40, 20, (x, y) => [x * 6, y * 12, 90, 255]),
};
const art = (name: string) => ({ kind: "image", key: name, url: `/art/${name}` }) as const;
const DRAWING = art("drawing.svg");
/** Under the looks: it tells the scale of the last frame. */
const GROUND = { w: 1000, h: 600, color: BACK } as const;

declare global {
  interface Window {
    /** The canvases that the page made, but the one of the game. */
    svgCanvases?: HTMLCanvasElement[];
    /** The pixels of the canvas for one unit of the game, when it last drew the ground. */
    svgScale?: number;
    /** How many times the game asked where it draws. */
    svgAsked?: number;
  }
}

async function open(browser: Browser, density: number): Promise<Page> {
  const page = await browser.newPage({
    deviceScaleFactor: density,
    viewport: { width: 600, height: 400 },
  });
  await page.route("**/art/*", (route) => {
    const body = FILES[route.request().url().split("/").at(-1) ?? ""] ?? "";
    const contentType = typeof body === "string" ? "image/svg+xml" : "image/png";
    return route.fulfill({ contentType, body });
  });
  await page.addInitScript(() => {
    const made: HTMLCanvasElement[] = [];
    window.svgCanvases = made;
    window.svgAsked = 0;
    const { getTransform, fillRect } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.getTransform = function ask() {
      window.svgAsked = (window.svgAsked ?? 0) + 1;
      return getTransform.call(this);
    };
    CanvasRenderingContext2D.prototype.fillRect = function fill(...given) {
      if (given[2] === 1000) window.svgScale = getTransform.call(this).a;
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
  await add(page, { looks: [GROUND] });
  // The canvas of the game, and those of the trials of the browser.
  await page.evaluate(() => window.svgCanvases?.splice(0));
  return page;
}

/** Points the camera, and waits for it: gwen moves it between two steps of the game. */
async function zoomTo(page: Page, zoom: number, density: number): Promise<void> {
  await call(page, "look", 0, zoom);
  await page.waitForFunction(
    (wanted) => Math.abs((window.svgScale ?? 0) - wanted) < 1e-6,
    zoom * density,
  );
}

/** The pixels of the page with these looks, then without them. */
async function pixelsOf(page: Page, pieces: Parameters<typeof add>[1][]): Promise<number[]> {
  const ids: number[] = [];
  for (const piece of pieces) ids.push(await add(page, piece));
  const { pixels } = await picture(page);
  for (const id of ids) await call(page, "remove", id);
  return pixels;
}

interface Case {
  readonly look: Omit<ImageLook, "repeat">;
  readonly copy: readonly [w: number, h: number];
}

/** How many pixels of two copies by two are not those of four looks, one for each copy. */
async function wrong(page: Page, { look, copy: [w, h] }: Case): Promise<string> {
  const wall = { ...look, w: w * 2, h: h * 2, repeat: [w, h] } as const;
  const drawn = await pixelsOf(page, [{ images: [wall] }]);
  const places = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [-w / 2, h / 2],
    [w / 2, h / 2],
  ] as const;
  // Hard: with a `frame`, the look then draws the file itself.
  const alone = { ...look, w, h, pixelated: true } as const;
  const wanted = await pixelsOf(
    page,
    places.map((at) => ({ at, images: [alone] })),
  );
  expect(new Set(wanted).size).toBeGreaterThan(8);
  const far = (one: number, two: number): boolean =>
    [16, 8, 0].some((by) => Math.abs(((one >> by) & 255) - ((two >> by) & 255)) > 24);
  return `${drawn.filter((pixel, i) => far(pixel, wanted[i] ?? 0)).length} wrong`;
}

const FRAME = [20, 0, 20, 20] as const;
const CASES: Record<string, Case> = {
  "copies of the size of the file": { look: { image: DRAWING }, copy: [40, 20] },
  "larger copies": { look: { image: DRAWING }, copy: [80, 40] },
  "smaller copies": { look: { image: DRAWING }, copy: [20, 10] },
  "a part": { look: { image: DRAWING, frame: FRAME }, copy: [20, 20] },
  "a flip": { look: { image: DRAWING, flipX: true }, copy: [40, 20] },
  "a file with no size": { look: { image: art("bare.svg") }, copy: [40, 20] },
  "a data: url": {
    look: { image: { ...DRAWING, url: `data:image/svg+xml,${encodeURIComponent(SIZED)}` } },
    copy: [40, 20],
  },
};

for (const density of [1, 2]) {
  test(`each copy of an SVG is as sharp as the file drawn alone, at density ${density}`, async ({
    browser,
  }) => {
    const page = await open(browser, density);
    try {
      const [found, wanted]: [Record<string, string>, Record<string, string>] = [{}, {}];
      for (const zoom of [1, 2]) {
        await zoomTo(page, zoom, density);
        for (const [name, one] of Object.entries(CASES)) {
          wanted[`${name}, zoom ${zoom}`] = "0 wrong";
          found[`${name}, zoom ${zoom}`] = await wrong(page, one);
        }
      }
      expect(found).toEqual(wanted);
      expect(await call(page, "errors")).toEqual([]);
    } finally {
      await page.close();
    }
  });

  test(`no line shows between two copies of an SVG, at density ${density}`, async ({ browser }) => {
    const page = await open(browser, density);
    try {
      const [found, wanted]: [Record<string, string[]>, Record<string, string[]>] = [{}, {}];
      for (const zoom of [0.4, 1, 1.37, 2.6]) {
        await zoomTo(page, zoom, density);
        for (const name of ["plain.svg", "odd.svg"]) {
          for (const pixelated of [false, true]) {
            const look = { image: art(name), w: 200, h: 100, repeat: [20, 10], pixelated } as const;
            const id = await add(page, { images: [look] });
            const { width, height, pixels } = await picture(page);
            await call(page, "remove", id);
            const [x, y] = [90 * zoom * density, 40 * zoom * density];
            const inside = pixels.filter(
              (_, i) =>
                Math.abs((i % width) - width / 2) < x &&
                Math.abs(Math.floor(i / width) - height / 2) < y,
            );
            const key = `${name}, zoom ${zoom}${pixelated ? ", pixelated" : ""}`;
            wanted[key] = ["112244"];
            found[key] = [...new Set(inside)].map((one) => one.toString(16).padStart(6, "0"));
          }
        }
      }
      expect(found).toEqual(wanted);
    } finally {
      await page.close();
    }
  });
}

/** The size of each canvas that still has memory. */
const held = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (window.svgCanvases ?? [])
      .filter(({ width }) => width > 0)
      .map(({ width, height }) => `${width}x${height}`),
  );
const made = (page: Page): Promise<number> => page.evaluate(() => window.svgCanvases?.length ?? 0);
const WALL = { image: DRAWING, w: 120, h: 60, repeat: [40, 20] } as const;

test("a zoom from 1 to 4 and back makes one canvas for each power of two, and the looks share them", async ({
  browser,
}) => {
  const page = await open(browser, 1);
  try {
    const one = await add(page, { images: [WALL] });
    const two = await add(page, { at: [0, 100], images: [{ ...WALL, w: 80 }] });
    for (let turn = 0; turn < 2; turn += 1) {
      for (let i = 0; i <= 30; i += 1) await call(page, "look", 0, 1 + i / 10);
      await zoomTo(page, 4, 1);
      for (let i = 30; i >= 0; i -= 1) await call(page, "look", 0, 1 + i / 10);
      await zoomTo(page, 1, 1);
    }
    expect(await held(page)).toEqual(["40x20", "80x40", "160x80"]);
    expect(await made(page)).toBe(3);
    await call(page, "remove", one);
    expect(await held(page)).toEqual(["40x20", "80x40", "160x80"]);
    await call(page, "remove", two);
    expect(await held(page)).toEqual([]);
  } finally {
    await page.close();
  }
});

test("another file, another part and a tint free the canvas of an SVG", async ({ browser }) => {
  const page = await open(browser, 2);
  try {
    const id = await add(page, { images: [WALL] });
    expect(await held(page)).toEqual(["80x40"]);
    await call(page, "changeImage", id, 0, { opacity: 0.5, w: 100 });
    expect(await made(page), "a change of something else").toBe(1);
    await call(page, "changeImage", id, 0, { image: art("other.svg") });
    expect(await held(page)).toEqual(["80x40"]);
    expect(await made(page), "another file").toBe(2);
    await call(page, "changeImage", id, 0, { frame: [0, 0, 20, 20], repeat: [20, 20] });
    // A part that repeats has one in the pixels of the file too, in every look.
    expect(await held(page)).toEqual(["20x20", "40x40"]);
    await call(page, "changeImage", id, 0, { w: 0 });
    expect(await held(page), "a look that draws nothing").toEqual([]);
    await call(page, "changeImage", id, 0, { w: 100 });
    expect(await held(page)).toEqual(["20x20", "40x40"]);
    await call(page, "changeImage", id, 0, { tint: "#fff" });
    expect(await held(page), "the one of a tint").toEqual(["20x20"]);
  } finally {
    await page.close();
  }
});

test("a canvas for an SVG that repeats has at most 16 MB", async ({ browser }) => {
  const page = await open(browser, 2);
  try {
    const id = await add(page, { images: [{ ...WALL, repeat: [20_000, 10_000] }] });
    expect(await held(page), "a copy larger than the screen").toEqual(["2560x1280"]);
    await call(page, "remove", id);
    // Larger than that by itself, and drawn small, then not.
    const large = { ...WALL, image: art("large.svg") };
    const two = await add(page, { images: [{ ...large, repeat: [500, 250] }] });
    expect(await held(page)).toEqual(["1000x500"]);
    await call(page, "changeImage", two, 0, { repeat: [4000, 2000] });
    expect(await held(page)).toEqual(["1000x500"]);
    expect(await call(page, "errors")).toEqual([]);
  } finally {
    await page.close();
  }
});

test("a PNG that repeats has no canvas, and asks nothing more at each draw", async ({
  browser,
}) => {
  const page = await open(browser, 2);
  try {
    await page.evaluate(() => void (window.svgAsked = 0));
    await add(page, { images: [{ ...WALL, image: art("drawing.png") }] });
    await call(page, "look", 0, 3);
    expect(await made(page)).toBe(0);
    expect(await page.evaluate(() => window.svgAsked)).toBe(0);
  } finally {
    await page.close();
  }
});

test("an SVG with no extension is sharp where the browser says the type of a file", async ({
  browser,
}) => {
  const page = await open(browser, 2);
  try {
    const says = await page.evaluate(() => "contentType" in PerformanceResourceTiming.prototype);
    const found = await wrong(page, { look: { image: art("drawing") }, copy: [40, 20] });
    expect(found === "0 wrong").toBe(says);
  } finally {
    await page.close();
  }
});

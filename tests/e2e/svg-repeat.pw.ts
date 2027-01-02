/**
 * An SVG file that goes through a canvas, drawn by `useImage` in a built game: with `repeat`, with a `tint`, or a part
 * of it. It is as sharp as the file drawn alone, whatever the density, the zoom and its size (renderer-canvas#44), and
 * nothing shows of what is beside a part (renderer-canvas#47).
 */
import { expect, test } from "../support/browsers.js";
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
/** The colours of the drawing, each multiplied by this tint. */
const TINT = "#f80";
const TINTED = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"><rect width="40" height="20" fill="#111200"/>${INK.replace("#fc0", "#ff6d00").replace("#f0f", "#f00")}</svg>`;
const SIZED = svg('width="40" height="20" viewBox="0 0 40 20"', INK);
/** Parts of a file of 40 by 30: red, and blue around them. Two of them have edges that are not whole. */
const PARTS = [
  [0, 0, 20, 20],
  [10, 5, 20, 20],
  [0, 0, 20.5, 20],
  [10.3, 5.3, 20.3, 20.3],
] as const;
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
  "tinted.svg": TINTED,
  // Their right half, and nothing else.
  "right.svg": svg('width="20" height="20" viewBox="20 0 20 20"', INK),
  "tinted-right.svg": TINTED.replace(
    '"40" height="20" viewBox="0 0 40',
    '"20" height="20" viewBox="20 0 20',
  ),
  "wide.svg": svg('width="2000" height="1000" viewBox="0 0 40 20"', INK),
  "large.svg": svg('width="4000" height="2000" viewBox="0 0 40 20"', INK),
  "drawing.png": png(40, 20, (x, y) => [x * 6, y * 12, 90, 255]),
};
for (const [i, [x, y, w, h]] of PARTS.entries())
  FILES[`part${i}.svg`] =
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30" viewBox="0 0 40 30"><rect width="40" height="30" fill="#00f"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#f00"/></svg>`;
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
  /** The same picture, in a file that holds no more than it. */
  readonly same?: ImageLook["image"];
}

/** How many pixels are not the same, when they are more than this share of the picture. */
function differ(drawn: number[], wanted: number[], share = 0): string {
  expect(new Set(wanted).size).toBeGreaterThan(8);
  const far = (one: number, two: number): boolean =>
    [16, 8, 0].some((by) => Math.abs(((one >> by) & 255) - ((two >> by) & 255)) > 24);
  const bad = drawn.filter((pixel, i) => far(pixel, wanted[i] ?? 0)).length;
  const back = Number.parseInt(BACK.slice(1), 16);
  return `${bad <= share * wanted.filter((pixel) => pixel !== back).length ? 0 : bad} wrong`;
}

/** How many pixels of two copies by two are not those of four looks, one for each copy. */
async function wrong(page: Page, { look, copy: [w, h], same }: Case): Promise<string> {
  const wall = { ...look, w: w * 2, h: h * 2, repeat: [w, h] } as const;
  const drawn = await pixelsOf(page, [{ images: [wall] }]);
  const places = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [-w / 2, h / 2],
    [w / 2, h / 2],
  ] as const;
  const alone = same ? { image: same, w, h } : { ...look, w, h };
  const wanted = await pixelsOf(
    page,
    places.map((at) => ({ at, images: [alone] })),
  );
  return differ(drawn, wanted);
}

const FRAME = [20, 0, 20, 20] as const;
const CASES: Record<string, Case> = {
  "copies of the size of the file": { look: { image: DRAWING }, copy: [40, 20] },
  "larger copies": { look: { image: DRAWING }, copy: [80, 40] },
  "smaller copies": { look: { image: DRAWING }, copy: [20, 10] },
  "a part": { look: { image: DRAWING, frame: FRAME }, copy: [20, 20], same: art("right.svg") },
  "a flip": { look: { image: DRAWING, flipX: true }, copy: [40, 20] },
  "a file with no size": { look: { image: art("bare.svg") }, copy: [40, 20] },
  "a data: url": {
    look: { image: { ...DRAWING, url: `data:image/svg+xml,${encodeURIComponent(SIZED)}` } },
    copy: [40, 20],
  },
};

const RIGHT = art("right.svg");
/**
 * A look, and one that draws the same picture from the file itself. Between two powers of two, the canvas is made
 * smaller: a few pixels are not the same, on the oblique sides.
 */
const ALONE: Record<string, readonly [look: ImageLook, same: ImageLook]> = {
  "a tint": [{ image: DRAWING, tint: TINT }, { image: art("tinted.svg") }],
  "a tint, larger and hard": [
    { image: DRAWING, tint: TINT, w: 80, pixelated: true },
    { image: art("tinted.svg"), w: 80 },
  ],
  "a tint, near: at another ratio": [
    { image: DRAWING, tint: TINT, w: 80, h: 80 },
    { image: art("tinted.svg"), w: 80, h: 80 },
  ],
  "a tint and a part": [
    { image: DRAWING, tint: TINT, frame: FRAME, flipX: true },
    { image: art("tinted-right.svg"), flipX: true },
  ],
  "a tint that repeats": [
    { image: DRAWING, tint: TINT, w: 120, h: 60, repeat: [40, 20] },
    { image: art("tinted.svg"), w: 120, h: 60, repeat: [40, 20] },
  ],
  "a soft part": [{ image: DRAWING, frame: FRAME }, { image: RIGHT }],
  "a soft part, larger": [
    { image: DRAWING, frame: FRAME, w: 80 },
    { image: RIGHT, w: 80 },
  ],
  "a soft part, near: three times larger": [
    { image: DRAWING, frame: FRAME, w: 60 },
    { image: RIGHT, w: 60 },
  ],
  "a hard part": [{ image: DRAWING, frame: FRAME, pixelated: true }, { image: RIGHT }],
  "a hard part, near: three times larger": [
    { image: DRAWING, frame: FRAME, w: 60, pixelated: true },
    { image: RIGHT, w: 60 },
  ],
};

for (const density of [1, 2]) {
  test(`an SVG with a tint, or a part of it, is as sharp as the file, at density ${density}`, async ({
    browser,
  }) => {
    const page = await open(browser, density);
    try {
      const [found, wanted]: [Record<string, string>, Record<string, string>] = [{}, {}];
      for (const zoom of [1, 2]) {
        await zoomTo(page, zoom, density);
        for (const [name, [look, same]] of Object.entries(ALONE)) {
          wanted[`${name}, zoom ${zoom}`] = "0 wrong";
          const drawn = await pixelsOf(page, [{ images: [look] }]);
          const alone = await pixelsOf(page, [{ images: [same] }]);
          found[`${name}, zoom ${zoom}`] = differ(drawn, alone, name.includes("near") ? 0.01 : 0);
        }
      }
      expect(found).toEqual(wanted);
      expect(await call(page, "errors")).toEqual([]);
    } finally {
      await page.close();
    }
  });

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

  test(`nothing shows of what is beside a part of an SVG, at density ${density}`, async ({
    browser,
  }) => {
    const page = await open(browser, density);
    try {
      await add(page, { looks: [{ w: 2000, h: 1200, color: "#000" }] });
      // A column for each part, soft then hard, and a row for each place between two pixels.
      for (const [i, frame] of PARTS.entries())
        for (const hard of [0, 1])
          for (const [row, off] of [0, 0.3, 0.5].entries())
            await add(page, {
              at: [(i * 2 + hard) * 26 - 91 + off, row * 26 - 26 + off],
              images: [{ image: art(`part${i}.svg`), frame, pixelated: hard === 1 }],
            });
      const seen: Record<string, number> = {};
      for (const zoom of [0.4, 1, 1.37, 2, 2.6]) {
        await zoomTo(page, zoom, density);
        const { width, pixels } = await picture(page);
        expect(pixels.filter((one) => one >> 16 > 200).length).toBeGreaterThan(1000 * zoom ** 2);
        for (const [at, one] of pixels.entries()) {
          if ((one & 255) <= 8) continue;
          const column = Math.floor((((at % width) - width / 2) / zoom / density + 104) / 26);
          const name = `${PARTS[column >> 1]?.join()}${column % 2 ? ", hard" : ""}, zoom ${zoom}`;
          seen[name] = (seen[name] ?? 0) + 1;
        }
      }
      expect(seen, "pixels with the blue that is around the part").toEqual({});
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
      .filter(({ width, height }) => width > 0 && height > 1)
      .map(({ width, height }) => `${width}x${height}`),
  );
const made = (page: Page): Promise<number> =>
  page.evaluate(() => (window.svgCanvases ?? []).filter(({ height }) => height !== 1).length);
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
    expect(await held(page)).toEqual(["40x40"]);
    await call(page, "changeImage", id, 0, { w: 0 });
    expect(await held(page), "a look that draws nothing").toEqual([]);
    await call(page, "changeImage", id, 0, { w: 100 });
    expect(await held(page)).toEqual(["40x40"]);
    await call(page, "changeImage", id, 0, { tint: "#fff" });
    expect(await held(page), "the one of a tint").toEqual(["40x40"]);
    await call(page, "remove", id);
    expect(await held(page)).toEqual([]);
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

test("a canvas with a tint grows up to 2 MB, and a larger file keeps its size", async ({
  browser,
}) => {
  const page = await open(browser, 1);
  try {
    const sizes: Record<string, string[]> = {};
    const looks: Record<string, ImageLook> = {
      "a small file": { image: DRAWING, tint: TINT, w: 8000 },
      "a small file, that repeats": { image: DRAWING, tint: TINT, w: 9000, repeat: [8000, 4000] },
      "a file above 2 MB, larger": { image: art("wide.svg"), tint: TINT, w: 8000 },
      "a file above 2 MB, at its size": { image: art("wide.svg"), tint: TINT },
      "a file above 2 MB, small": { image: art("wide.svg"), tint: TINT, w: 500 },
      "a file above 16 MB": { image: art("large.svg"), tint: TINT },
      "a soft part, with no tint": { image: DRAWING, frame: FRAME, w: 20_000 },
    };
    for (const [name, look] of Object.entries(looks)) {
      const id = await add(page, { images: [look] });
      sizes[name] = await held(page);
      await call(page, "remove", id);
    }
    expect(sizes).toEqual({
      "a small file": ["640x320"],
      "a small file, that repeats": ["640x320"],
      "a file above 2 MB, larger": ["2000x1000"],
      "a file above 2 MB, at its size": ["2000x1000"],
      "a file above 2 MB, small": ["500x250"],
      "a file above 16 MB": ["4000x2000"],
      "a soft part, with no tint": ["1280x1280"],
    });
    expect(await held(page)).toEqual([]);
    expect(await call(page, "errors")).toEqual([]);
  } finally {
    await page.close();
  }
});

test("a zoom that goes and comes makes few canvases for a tint, and another tint frees them", async ({
  browser,
}) => {
  const page = await open(browser, 1);
  try {
    const id = await add(page, { images: [{ image: DRAWING, tint: TINT }] });
    for (const zoom of [2, 3, 4, 3, 2, 1, 4, 1]) await zoomTo(page, zoom, 1);
    expect(await held(page)).toEqual(["40x20", "80x40", "160x80"]);
    await call(page, "changeImage", id, 0, { opacity: 0.5 });
    expect(await made(page)).toBe(3);
    await call(page, "changeImage", id, 0, { tint: "#0f8" });
    expect(await held(page)).toEqual(["40x20"]);
    await call(page, "changeImage", id, 0, { tint: undefined });
    expect(await held(page)).toEqual([]);
  } finally {
    await page.close();
  }
});

test("a hard part of an SVG shares the canvas of a soft one, and has none above 16 MB", async ({
  browser,
}) => {
  const page = await open(browser, 1);
  try {
    const part = { image: DRAWING, frame: FRAME } as const;
    const one = await add(page, { images: [part] });
    const two = await add(page, { images: [{ ...part, pixelated: true }] });
    expect(await held(page)).toEqual(["20x20"]);
    await call(page, "remove", one);
    expect(await held(page)).toEqual(["20x20"]);
    await call(page, "remove", two);
    expect(await held(page)).toEqual([]);
    const large = { image: art("large.svg"), frame: [0, 0, 3000, 2000], pixelated: true } as const;
    await add(page, { images: [large] });
    expect(await held(page)).toEqual([]);
    expect(await call(page, "errors")).toEqual([]);
  } finally {
    await page.close();
  }
});

test("a PNG with a tint, and a soft part of it, keep their one canvas in the pixels of the file", async ({
  browser,
}) => {
  const page = await open(browser, 2);
  try {
    await page.evaluate(() => void (window.svgAsked = 0));
    const image = art("drawing.png");
    await add(page, {
      images: [
        { image, tint: TINT },
        { image, frame: FRAME },
        // This one has none.
        { image, frame: FRAME, pixelated: true },
      ],
    });
    await call(page, "look", 0, 3);
    expect(await held(page)).toEqual(["40x20", "20x20"]);
    expect(await made(page)).toBe(2);
    expect(await page.evaluate(() => window.svgAsked)).toBe(0);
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

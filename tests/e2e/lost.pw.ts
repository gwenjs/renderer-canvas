/**
 * The browser can lose what its canvases hold: its graphics process stops, and starts again. In Chromium this is a real
 * loss. WebKit has no command for it: the canvas that the renderer listens to loses its context and gets it back, and
 * the canvases that it keeps are emptied, as a real loss does. Firefox has no graphics process to stop on each machine.
 */
import { expect, test } from "../support/browsers.js";
import type { Page } from "@playwright/test";
import type { ImageLook } from "@gwenjs/schema";
import { png } from "../support/png.js";
import { add, call } from "./board.js";
import { frames } from "./screen.js";

declare global {
  interface Window {
    /** The canvases that the page made, but the one of the game. */
    lostCanvases?: HTMLCanvasElement[];
    /** The canvas of each pattern that was made. */
    lostPatterns?: HTMLCanvasElement[];
    /** The pixels of each look before the loss. */
    lostBefore?: Uint8ClampedArray[];
  }
}

test.use({ baseURL: "http://127.0.0.1:4191", viewport: { width: 700, height: 700 } });

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"><rect width="40" height="20" fill="#8cf"/><circle cx="10" cy="10" r="8" fill="#fc0"/></svg>';
const PNG = png(40, 20, (x, y) =>
  x > 3 && x < 16 && y > 3 && y < 16 ? [255, 204, 0, 255] : [136, 204, 255, 255],
);
const art = (name: string): ImageLook => ({
  image: { kind: "image", key: name, url: `/art/${name}` },
  w: 120,
  h: 60,
});
const [FILE, DRAWING] = [art("file.png"), art("drawing.svg")];
const PART = { frame: [2, 2, 20, 16] } as const;
const WALL = { ...DRAWING, repeat: [30, 15] } as const;
const PART_WALL = { ...FILE, ...PART, repeat: [20, 16] } as const;
const LOOKS: Record<string, ImageLook> = {
  "a PNG": FILE,
  "an SVG": DRAWING,
  "a PNG with a tint": { ...FILE, tint: "#f80" },
  "an SVG with a tint": { ...DRAWING, tint: "#f80" },
  "a part of a PNG": { ...FILE, ...PART },
  "a part of an SVG": { ...DRAWING, ...PART },
  "a PNG that repeats": { ...FILE, repeat: [30, 15] },
  "a hard PNG that repeats": { ...FILE, repeat: [60, 30], pixelated: true },
  "an SVG that repeats": WALL,
  "a part of a PNG that repeats": PART_WALL,
};
const placeOf = (i: number) => [-250 + (i % 4) * 160, -200 + Math.floor(i / 4) * 120] as const;
const PLACES = Object.keys(LOOKS).map((_, i) => placeOf(i));

test.beforeEach(async ({ page }) => {
  await page.route("**/art/*", (route) =>
    route.fulfill(
      route.request().url().endsWith(".svg")
        ? { contentType: "image/svg+xml", body: SVG }
        : { contentType: "image/png", body: PNG },
    ),
  );
  await page.addInitScript(() => {
    const made: HTMLCanvasElement[] = (window.lostCanvases = []);
    const drawn: HTMLCanvasElement[] = (window.lostPatterns = []);
    const { createElement } = Document.prototype;
    Object.assign(Document.prototype, {
      createElement(this: Document, ...given: Parameters<typeof createElement>) {
        const element = createElement.apply(this, given);
        if (element instanceof HTMLCanvasElement) made.push(element);
        return element;
      },
    });
    const { createPattern } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.createPattern = function pattern(...given) {
      if (given[0] instanceof HTMLCanvasElement) drawn.push(given[0]);
      return createPattern.apply(this, given);
    };
  });
  await page.goto("/");
  await page.waitForFunction(() => window.boardLab?.stop !== undefined);
  for (const { image } of [FILE, DRAWING]) await call(page, "preload", image.url);
  // The canvas of the game is in the page by now, and the trial of an SVG is over.
  await page.evaluate(() => window.lostCanvases?.splice(0));
});

/** The canvases that hold a part of a picture: the one of 1 pixel is the one that listens. */
const held = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (window.lostCanvases ?? [])
      .filter(({ width, height }) => width > 0 && height > 1)
      .map(({ width, height }) => `${width}x${height}`),
  );

/** How many canvases listen to the browser. */
const listening = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      (window.lostCanvases ?? []).filter((canvas) => {
        if (canvas.width !== 1 || canvas.height !== 1) return false;
        const webgl = canvas.getContext("webgl");
        return webgl === null || !webgl.isContextLost();
      }).length,
  );

/** How many canvases have listened since the start. */
const listened = (page: Page): Promise<number> =>
  page.evaluate(() => (window.lostCanvases ?? []).filter(({ height }) => height === 1).length);

/** Keeps the pixels of each look, or says how many are not the ones that were kept. */
const pixels = (page: Page, keep: boolean): Promise<number[]> =>
  page.evaluate(
    ([places, first]) => {
      const canvas = document.querySelector("canvas");
      const copy = new OffscreenCanvas(700, 700).getContext("2d");
      if (!canvas || !copy) throw new Error("no canvas");
      copy.drawImage(canvas, 0, 0);
      const now = places.map(([x, y]) => copy.getImageData(x + 290, y + 320, 120, 60).data);
      if (first) window.lostBefore = now;
      const before = window.lostBefore ?? [];
      return now.map((data, look) => {
        let wrong = 0;
        for (let at = 0; at < data.length; at += 4) {
          const same = [0, 1, 2, 3].every((i) => data[at + i] === before[look]?.[at + i]);
          if (!same || data[at + 3] === 0) wrong += 1;
        }
        return wrong;
      });
    },
    [PLACES, keep] as const,
  );

async function lose(page: Page, browserName: string): Promise<void> {
  if (browserName === "chromium") {
    const back = page
      .locator("canvas")
      .evaluate(
        (canvas) =>
          new Promise<void>((done) =>
            canvas.addEventListener("contextrestored", () => done(), { once: true }),
          ),
      );
    const session = await page.context().browser()?.newBrowserCDPSession();
    if (!session) throw new Error("no browser");
    // It never answers: the process that would is the one that stops.
    void session.send("Browser.crashGpuProcess").catch(() => {});
    await back;
  } else {
    await page.evaluate(async () => {
      const all = (window.lostCanvases ?? []).filter(({ width }) => width > 0);
      const context = all
        .filter(({ height }) => height === 1)
        .map((canvas) => canvas.getContext("webgl"))
        .find((one) => one?.isContextLost() === false);
      const tool = context?.getExtension("WEBGL_lose_context");
      const heard = (type: string) =>
        new Promise((done) => context?.canvas.addEventListener(type, done, { once: true }));
      const lost = heard("webglcontextlost");
      tool?.loseContext();
      if (tool) await lost;
      // In the event itself, a context cannot come back yet.
      await new Promise((done) => requestAnimationFrame(done));
      for (const canvas of all) if (canvas.height > 1) canvas.width = Number(canvas.width);
      const back = heard("webglcontextrestored");
      tool?.restoreContext();
      if (tool) await back;
    });
  }
  await frames(page);
}

async function addAll(page: Page): Promise<void> {
  for (const [i, look] of Object.values(LOOKS).entries())
    await add(page, { at: placeOf(i), images: [look] });
  await expect.poll(() => pixels(page, true), "before").toEqual(PLACES.map(() => 0));
}
const wrong = async (page: Page) => {
  const all = await pixels(page, false);
  return Object.fromEntries(Object.keys(LOOKS).map((name, i) => [name, all[i]]));
};
const NONE = Object.fromEntries(Object.keys(LOOKS).map((name) => [name, 0]));

test("each look has all its pixels again after a loss", async ({ page, browserName }) => {
  await addAll(page);
  await lose(page, browserName);
  await expect.poll(() => wrong(page), "the pixels that are wrong").toEqual(NONE);
  expect(await call(page, "errors")).toEqual([]);
});

test("each look has all its pixels again after two losses in a row", async ({
  page,
  browserName,
}) => {
  await addAll(page);
  await lose(page, browserName);
  await lose(page, browserName);
  await expect.poll(() => wrong(page), "the pixels that are wrong").toEqual(NONE);
});

test("two looks that share a canvas share a new one after a loss, and the last of them frees it", async ({
  page,
  browserName,
}) => {
  const tinted = { ...FILE, tint: "#f80" } as const;
  const one = await add(page, { images: [tinted] });
  const two = await add(page, { at: [0, 100], images: [tinted] });
  expect(await held(page)).toEqual(["40x20"]);
  const old = await page.evaluateHandle(() =>
    (window.lostCanvases ?? []).find(({ height }) => height > 1),
  );
  await lose(page, browserName);
  await expect.poll(() => old.evaluate((canvas) => canvas?.width), "the lost one").toBe(0);
  expect(await held(page), "the new one").toEqual(["40x20"]);
  await call(page, "remove", one);
  expect(await held(page), "one look is left").toEqual(["40x20"]);
  await call(page, "remove", two);
  expect(await held(page)).toEqual([]);
});

// WebKit paints black on a lost canvas that is used again.
test("after a loss, each canvas is a new one, and each pattern is made from a new one", async ({
  page,
  browserName,
}) => {
  await add(page, { images: [WALL] });
  await add(page, { at: [0, 100], images: [PART_WALL] });
  await add(page, { at: [0, 200], images: [{ ...FILE, tint: "#f80" }] });
  const sizes = ["40x20", "20x16", "40x20"];
  expect(await held(page)).toEqual(sizes);
  const made = await page.evaluate(() => {
    window.lostPatterns?.splice(0);
    return window.lostCanvases?.length ?? 0;
  });
  await lose(page, browserName);
  const now = (): Promise<unknown> =>
    page.evaluate((count) => {
      const [all, from] = [window.lostCanvases ?? [], window.lostPatterns ?? []];
      const sizeOf = (canvas: HTMLCanvasElement) => `${canvas.width}x${canvas.height}`;
      return {
        old: all.slice(0, count).filter(({ width, height }) => width > 0 && height > 1).length,
        kept: all.slice(count).map(sizeOf),
        patterns: from.filter((canvas) => all.indexOf(canvas) >= count).map(sizeOf),
      };
    }, made);
  await expect.poll(now).toEqual({ old: 0, kept: sizes, patterns: ["40x20", "20x16"] });
});

test("only a game that keeps a canvas listens to the browser, with one canvas, until it ends", async ({
  page,
}) => {
  await add(page, { looks: [{ w: 20, h: 20, color: "#fff" }], images: [FILE, DRAWING] });
  await add(page, { at: [0, 100], images: [{ ...FILE, repeat: [30, 15] }] });
  expect(await listening(page), "nothing is kept").toBe(0);
  await add(page, { at: [0, 200], images: [{ ...FILE, tint: "#f80" }] });
  await add(page, { at: [0, -200], images: [WALL] });
  expect(await listening(page), "two canvases are kept").toBe(1);
  await page.evaluate(() => window.boardLab?.stop?.());
  expect(await listening(page), "the game is over").toBe(0);
});

test("an animation that makes a canvas for each of its frames listens with one canvas", async ({
  page,
}) => {
  const ids = [await add(page, { images: [{ ...FILE, ...PART }] })];
  ids.push(await add(page, { at: [0, 100], images: [{ ...DRAWING, ...PART }] }));
  const before = await page.evaluate(() => window.lostCanvases?.length ?? 0);
  for (let i = 1; i <= 20; i += 1)
    for (const id of ids) await call(page, "changeImage", id, 0, { frame: [i, 2, 20, 16] });
  const made = (await page.evaluate(() => window.lostCanvases?.length ?? 0)) - before;
  expect(made, "the canvases of the animation").toBeGreaterThanOrEqual(38);
  expect(await listened(page)).toBe(1);
});

test("when Safari drops the canvas that listens, the next copy makes it again, and a loss is heard", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "webkit", "the other browsers listen with no WebGL context");
  await add(page, { at: placeOf(2), images: [{ ...FILE, tint: "#f80" }] });
  await page.evaluate(() => {
    const canvas = window.lostCanvases?.find(({ height }) => height === 1);
    canvas?.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext();
  });
  await expect.poll(() => listening(page), "dropped").toBe(0);
  await add(page, { at: placeOf(4), images: [{ ...FILE, ...PART }] });
  await add(page, { at: placeOf(5), images: [{ ...DRAWING, ...PART }] });
  expect(await listened(page), "asked again once").toBe(2);
  await addAll(page);
  await lose(page, browserName);
  await expect.poll(() => wrong(page), "the pixels that are wrong").toEqual(NONE);
});

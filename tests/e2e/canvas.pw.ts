/** The canvas of a built game, on the real WASM, read on the pixels of Chromium. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { frames, picture } from "./screen.js";

declare global {
  interface Window {
    /** The width of the page and the opacity of the first pixel, each time the size changed. */
    canvasSeen?: Map<number, number | undefined>;
  }
}

/** The background of the page of fixtures/app-empty. */
const BACK = 0x204060;

let problems: string[] = [];
test.beforeEach(({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
});
test.afterEach(() => expect(problems).toEqual([]));

async function open(page: Page): Promise<void> {
  await page.goto("/");
  await page.locator('canvas[data-gwen-layer="renderer:canvas:world"]').waitFor();
  await frames(page);
}

/** Draw a chessboard on the canvas, one pixel of the canvas for each square, over `count` pictures. */
async function chessboard(page: Page, count: number): Promise<void> {
  await page.evaluate((times) => {
    let left = times;
    // Asked after the frame of the engine: it comes after it in each picture.
    const paint = (): void => {
      const context = document.querySelector("canvas")?.getContext("2d");
      if (!context) throw new Error("no canvas");
      const { width, height } = context.canvas;
      const board = context.createImageData(width, height);
      for (let i = 0; i < width * height; i += 1) {
        const white = (i + Math.floor(i / width) * ((width + 1) % 2)) % 2 === 0;
        board.data.fill(white ? 255 : 0, i * 4, i * 4 + 3);
        board.data[i * 4 + 3] = 255;
      }
      context.putImageData(board, 0, 0);
      if ((left -= 1) > 0) requestAnimationFrame(paint);
    };
    requestAnimationFrame(paint);
  }, count);
  await frames(page);
}

/** How many pixels of the screen are not the square of the chessboard that is there. */
async function wrongPixels(page: Page) {
  const { width, height, pixels } = await picture(page);
  const wrong = pixels.filter((colour, i) => {
    const white = ((i % width) + Math.floor(i / width)) % 2 === 0;
    return colour !== (white ? 0xffffff : 0);
  });
  return { width, height, wrong: wrong.length };
}

test("with nothing to draw, the page behind the canvas is seen", async ({ page }) => {
  await open(page);
  const { pixels } = await picture(page);
  expect(new Set(pixels)).toEqual(new Set([BACK]));
});

test("a picture leaves nothing of the one before", async ({ page }) => {
  await open(page);
  await chessboard(page, 1);
  const { pixels } = await picture(page);
  expect(new Set(pixels)).toEqual(new Set([BACK]));
});

test("a resize shows no empty picture", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const context = document.querySelector("canvas")?.getContext("2d");
    if (!context) throw new Error("no canvas");
    // The engine draws a white picture: there is no look yet.
    const clear = context.clearRect.bind(context);
    context.clearRect = (...box) => {
      clear(...box);
      context.fillStyle = "#fff";
      context.fillRect(...box);
    };
    const seen = new Map<number, number | undefined>();
    window.canvasSeen = seen;
    // After the observer of the framework, and just before the browser shows the picture.
    new ResizeObserver(() => {
      seen.set(innerWidth, context.getImageData(0, 0, 1, 1).data[3]);
    }).observe(document.documentElement);
  });
  for (const width of [500, 520, 540]) {
    await page.setViewportSize({ width, height: 300 });
    await page.waitForFunction((now) => window.canvasSeen?.has(now), width);
    expect(await page.evaluate((now) => window.canvasSeen?.get(now), width)).toBe(255);
  }
});

for (const [density, first, second] of [
  [1, [400, 300], [400, 200]],
  [2, [400, 300], [251, 300]],
  [1.5, [400, 300], [251, 333]],
] as const) {
  test.describe(`at density ${density}`, () => {
    test.use({
      deviceScaleFactor: density,
      viewport: { width: first[0], height: first[1] },
    });

    test("a pixel of the canvas is a pixel of the screen, also after a resize", async ({
      page,
    }) => {
      await open(page);
      await chessboard(page, Number.POSITIVE_INFINITY);
      expect(await wrongPixels(page)).toEqual({
        width: first[0] * density,
        height: first[1] * density,
        wrong: 0,
      });
      await page.setViewportSize({ width: second[0], height: second[1] });
      await frames(page);
      expect(await wrongPixels(page)).toEqual({
        width: Math.round(second[0] * density),
        height: Math.round(second[1] * density),
        wrong: 0,
      });
    });
  });
}

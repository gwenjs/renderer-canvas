/** One game that imports `#gwen/visual`, drawn by this package and by `@gwenjs/renderer-html`. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { png } from "../support/png.js";
import type { Pixel } from "../support/png.js";
import { BACK } from "../e2e/board.js";
import { colours, frames, picture } from "../e2e/screen.js";

const COLOURS: readonly Pixel[] = [
  [255, 0, 0, 255],
  [0, 255, 0, 255],
  [255, 255, 255, 255],
  [0, 0, 255, 255],
];
/** 40 by 20. Red and green over white and blue, 20 by 10 each. */
const sheet = png(40, 20, (x, y) => COLOURS[(y < 10 ? 0 : 2) + (x < 20 ? 0 : 1)] ?? [0, 0, 0, 0]);

/** 64 by 64, each pixel another colour. */
const noise = png(64, 64, (x, y) => [(x * 97) % 256, (y * 61) % 256, (x * y * 31) % 256, 255]);

async function drawnBy(page: Page, port: number) {
  await page.route("**/art/*.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: route.request().url().endsWith("noise.png") ? noise : sheet,
    }),
  );
  await page.goto(`http://127.0.0.1:${port}/`);
  // The last look of the game.
  await expect.poll(() => colours(page, [[-150, 100]])).not.toEqual([BACK]);
  await frames(page, 6);
  const onCanvas = await page.locator("canvas").evaluate((canvas) => {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no canvas");
    const { width, height } = canvas;
    const bytes = canvas.getContext("2d")?.getImageData(0, 0, width, height).data ?? [];
    return bytes.some((byte) => byte > 0);
  });
  return { ...(await picture(page)), onCanvas };
}

test("the canvas and renderer-html give the same pixels, but on edges that the browser softens", async ({
  page,
}) => {
  const canvas = await drawnBy(page, 4192);
  const html = await drawnBy(page, 4193);
  expect([canvas.onCanvas, html.onCanvas]).toEqual([true, false]);
  const { width } = html;
  /** One colour all around the pixel, in the picture of renderer-html. */
  const flat = (at: number): boolean =>
    [-1, 0, 1].every((down) =>
      [-1, 0, 1].every((across) => html.pixels[at + down * width + across] === html.pixels[at]),
    );
  // The noise has no flat part: its two looks are the same to the pixel.
  const isNoise = (at: number): boolean => at % width > 350 && Math.floor(at / width) > 420;
  const wrong = canvas.pixels.flatMap((colour, at) =>
    colour !== html.pixels[at] && (flat(at) || isNoise(at))
      ? [`${at % width},${Math.floor(at / width)}`]
      : [],
  );
  expect(wrong).toEqual([]);
});

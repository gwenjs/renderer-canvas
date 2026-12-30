/** One game that imports `#gwen/visual` and `#gwen/hud`, drawn by this package and by `@gwenjs/renderer-html`. */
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
  await expect(page.locator("[data-gwen-hud]"), "the texts of the game").toHaveCount(2);
  await frames(page, 6);
  const onCanvas = await page.locator("canvas").evaluate((canvas) => {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("no canvas");
    const { width, height } = canvas;
    const bytes = canvas.getContext("2d")?.getImageData(0, 0, width, height).data ?? [];
    return bytes.some((byte) => byte > 0);
  });
  return { ...(await picture(page)), onCanvas };
}

/** The looks of the gallery with an edge that each renderer softens in its own way: round, turned, tiles of 27 by 14. */
const SOFT = [3, 4, 21];
const LOOKS = 24;

test("the canvas and renderer-html give the same pixels, but on the soft edges of three looks", async ({
  page,
}) => {
  const canvas = await drawnBy(page, 4192);
  const html = await drawnBy(page, 4193);
  expect([canvas.onCanvas, html.onCanvas]).toEqual([true, false]);
  const { width, height } = html;
  /** The place of an actor of the gallery, and which look is around a pixel. */
  const [left, top] = [width / 2 - 450, height / 2 - 100];
  const lookAt = (x: number, y: number): number => {
    const [column, row] = [Math.floor((x - left + 50) / 100), Math.floor((y - top + 50) / 100)];
    return column < 0 || column > 9 || row < 0 ? -1 : row * 10 + column;
  };
  const empty = Number.parseInt(BACK.slice(1), 16);
  const missing = Array.from({ length: LOOKS }, (_, look) => look).filter((look) => {
    const [x, y] = [left + (look % 10) * 100 + 5, top + Math.floor(look / 10) * 100];
    return [y - 5, y + 5].every((down) => html.pixels[down * width + x] === empty);
  });
  expect(missing, "the looks that the game does not show").toEqual([]);
  /** One colour all around the pixel, in the picture of renderer-html. */
  const flat = (at: number): boolean =>
    [-1, 0, 1].every((down) =>
      [-1, 0, 1].every((across) => html.pixels[at + down * width + across] === html.pixels[at]),
    );
  const wrong = canvas.pixels.flatMap((colour, at) => {
    if (colour === html.pixels[at]) return [];
    const [x, y] = [at % width, Math.floor(at / width)];
    const look = lookAt(x, y);
    return SOFT.includes(look) && !flat(at) ? [] : [`look ${look}: ${x},${y}`];
  });
  expect(wrong).toEqual([]);
});

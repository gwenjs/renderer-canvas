/** The canvas has the size that gwen gives, whatever the CSS of the page says of its root. */
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { chessboard, frames, wrongPixels } from "./screen.js";

declare global {
  interface Window {
    /** The size that gwen gives to the game now, in CSS pixels: the game of the fixture sets it. */
    gameSize?: () => [width: number, height: number];
  }
}

/** The scrollbars of a desktop take a part of the page: Playwright hides them by default. */
test.use({
  launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] },
  viewport: { width: 400, height: 300 },
});

let problems: string[] = [];
test.beforeEach(({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
});
test.afterEach(() => expect(problems).toEqual([]));

/** A window that is smaller in width and in height, then larger than the first one. */
const WINDOWS = [
  [400, 300],
  [300, 200],
  [500, 400],
] as const;

/** Open the game of fixtures/app-empty in a page with this CSS, and no other rule. */
async function openWith(page: Page, css: string): Promise<void> {
  await page.route("/", async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({
      response,
      body: html.replace(/<style>[^]*<\/style>/, `<style>${css}</style>`),
    });
  });
  await page.goto("/");
  await page.locator("canvas").waitFor({ state: "attached" });
  await frames(page);
}

/**
 * The size that gwen gives now, the box of the canvas in the page, its size in pixels of its own, and
 * how many of its pixels are not sharp.
 */
async function look(page: Page, density: number, where = "canvas") {
  const box = await page.locator(where).evaluate((canvas: HTMLCanvasElement) => {
    const { x, y, width, height } = canvas.getBoundingClientRect();
    const own = [canvas.width, canvas.height] as const;
    return { given: window.gameSize?.(), x, y, size: [width, height], own };
  });
  const [left, top] = [Math.round(box.x * density), Math.round(box.y * density)];
  const part = { left, top, right: left + box.own[0], bottom: top + box.own[1] };
  return { ...box, wrong: (await wrongPixels(page, part)).wrong };
}

for (const [name, css, margin] of [
  ["html and body fill the window", "html, body { height: 100%; margin: 0 }", 0],
  ["body has no height", "body { margin: 0 }", 0],
  ["no rule at all", "", 8],
  ["the margin of the browser", "html, body { height: 100% }", 8],
  ["a margin of 30px", "html, body { height: 100% } body { margin: 30px }", 30],
] as const) {
  for (const density of [1, 1.5, 2]) {
    test.describe(`${name}, at density ${density}`, () => {
      test.use({ deviceScaleFactor: density });

      test("the canvas fills the page and is sharp, in a window that shrinks then grows", async ({
        page,
      }) => {
        // Without the scrollbars, the size is a plain sum.
        await openWith(page, `::-webkit-scrollbar { display: none } ${css}`);
        await chessboard(page, Number.POSITIVE_INFINITY);
        for (const [width, height] of WINDOWS) {
          await page.setViewportSize({ width, height });
          await frames(page);
          const seen = await look(page, density);
          expect(seen.size).toEqual(seen.given);
          expect(seen.size[0]).toBe(width - 2 * margin);
          expect(seen.size[1]).toBeGreaterThan(height / 2);
          expect(seen.own).toEqual(seen.size.map((side) => side * density));
          expect(seen.wrong).toBe(0);
        }
      });
    });
  }
}

test("on a body with no height, the size stays from picture to picture, with no scrollbar", async ({
  page,
}) => {
  await openWith(page, "::-webkit-scrollbar { width: 15px; height: 15px } body { margin: 0 }");
  for (const [width, height] of WINDOWS) {
    await page.setViewportSize({ width, height });
    await frames(page);
    const seen = await page.evaluate(async () => {
      const sizes = new Set<string>();
      for (let i = 0; i < 30; i += 1) {
        await new Promise((done) => requestAnimationFrame(done));
        const canvas = document.querySelector("canvas");
        if (canvas === null) throw new Error("no canvas");
        const box = canvas.getBoundingClientRect();
        const room = document.documentElement;
        sizes.add(
          `canvas ${canvas.width}x${canvas.height}, box ${box.width}x${box.height}, room ${room.clientWidth}x${room.clientHeight}`,
        );
      }
      return [...sizes];
    });
    const size = `${width}x${height}`;
    expect(seen).toEqual([`canvas ${size}, box ${size}, room ${size}`]);
  }
});

test("a style of the page on canvas does not move the canvas, nor cut it", async ({ page }) => {
  const size = "margin: auto; width: 50%; height: 50%; max-width: 50%; max-height: 100%";
  // A usual way to put a canvas in the middle of a page.
  const middle = "position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%)";
  await openWith(page, `body { margin: 0 } canvas { ${size}; ${middle} }`);
  expect(await look(page, 1)).toMatchObject({ x: 0, y: 0, size: [400, 300], own: [400, 300] });
});

test("the canvas follows a size that changes with the density, for as many pixels as before", async ({
  page,
}) => {
  await openWith(page, "body { margin: 0 }");
  expect(await look(page, 1)).toMatchObject({ size: [400, 300], own: [400, 300] });
  // A window that goes to a screen twice as dense, and is made twice as small.
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setDeviceMetricsOverride", {
    width: 200,
    height: 150,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await page.waitForFunction(() => window.gameSize?.()[0] === 200);
  await frames(page);
  const seen = await page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas.getBoundingClientRect();
    return { density: devicePixelRatio, box: [width, height], own: [canvas.width, canvas.height] };
  });
  expect(seen).toEqual({ density: 2, box: [200, 150], own: [400, 300] });
});

test.describe("a game in an element of its page", () => {
  const canvas = "#game canvas";

  test.beforeEach(async ({ page }) => {
    // A page that starts its own engine serves the WASM: here, the one of the package.
    const wasm = path.resolve(import.meta.dirname, "../../node_modules/@gwenjs/core/wasm/light");
    await page.route("**/wasm/light/*", (route) =>
      route.fulfill({ path: path.join(wasm, path.basename(route.request().url())) }),
    );
    await page.goto("http://127.0.0.1:4196/");
    await page.locator(canvas).waitFor({ state: "attached" });
    await frames(page);
  });

  for (const density of [1, 1.5, 2]) {
    test.describe(`at density ${density}`, () => {
      test.use({ deviceScaleFactor: density });

      test("the canvas has the size that gwen gives, sharp, when the element shrinks then grows", async ({
        page,
      }) => {
        await chessboard(page, Number.POSITIVE_INFINITY, canvas);
        for (const size of [
          [200.6, 150.4],
          [120.4, 90.6],
          [300.6, 220.3],
        ] as const) {
          await page.locator("#game").evaluate((game, [width, height]) => {
            game.style.width = `${width}px`;
            game.style.height = `${height}px`;
          }, size);
          await frames(page);
          const seen = await look(page, density, canvas);
          expect(seen.size).toEqual(seen.given);
          // gwen gives a whole number of pixels: less than one from the size of the element.
          expect(Math.abs((seen.size[0] ?? 0) - size[0])).toBeLessThan(1);
          expect(Math.abs((seen.size[1] ?? 0) - size[1])).toBeLessThan(1);
          expect([seen.x, seen.y]).toEqual([40, 20]);
          expect(seen.own).toEqual(seen.size.map((side) => Math.round(side * density)));
          expect(seen.wrong).toBe(0);
        }
      });
    });
  }

  test("the end of the game leaves nothing in the element, and its size as it was", async ({
    page,
  }) => {
    await page.evaluate(() => dispatchEvent(new Event("game:stop")));
    await page.locator(canvas).waitFor({ state: "detached" });
    const left = await page.locator("#game").evaluate((game) => {
      const { width, height } = game.getBoundingClientRect();
      return { nodes: game.childNodes.length, width, height };
    });
    expect(left).toEqual({
      nodes: 0,
      width: expect.closeTo(200.6, 1),
      height: expect.closeTo(150.4, 1),
    });
  });
});

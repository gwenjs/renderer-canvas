/**
 * A pixel of the canvas is a pixel of the screen at a density like 1.25 too, wherever the game starts. Each test
 * starts a browser at that density: `deviceScaleFactor` of Playwright lays the page out at 1, then
 * scales it, so a canvas that is right is blurred there.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { add, call } from "./board.js";
import { openEmbedded, openWith, watchPictures } from "./pages.js";
import { chessboard, frames, picture, scrollBar } from "./screen.js";

const DENSITIES = [1, 1.1, 1.25, 1.5, 1.75, 2];
/** A part of a page. Its place is what the tests change. */
const PART =
  "body { position: absolute; margin: 0; left: 10px; top: 8px; width: 505px; height: 301px; background: red }";

/** Empty, drawn twice, or an error: see `watchPictures`. */
const isWrong = (shown: string): boolean => !shown.endsWith(" 255");
const moveTo = async (page: Page, left: number): Promise<void> => {
  await page.evaluate((side) => {
    document.body.style.left = `${side}px`;
    document.body.style.top = `${side - 2}px`;
  }, left);
  await frames(page);
};

/** Run `play` on a page of a screen of this density, with the scroll bars of a desktop. */
async function onScreen(density: number, play: (page: Page) => Promise<void>): Promise<void> {
  const browser = await chromium.launch({
    args: [`--force-device-scale-factor=${density}`],
    ignoreDefaultArgs: ["--hide-scrollbars"],
  });
  try {
    const page = await browser.newPage({ viewport: null });
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    await play(page);
    expect(await page.evaluate(() => devicePixelRatio)).toBeCloseTo(density, 5);
    expect(problems).toEqual([]);
  } finally {
    await browser.close();
  }
}

/** Give the window a size, in CSS pixels: the browser makes it a whole number of pixels of the screen. */
async function resizeWindow(page: Page, width: number, height: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const { windowId } = await session.send("Browser.getWindowForTarget");
  await session.send("Browser.setWindowBounds", { windowId, bounds: { width, height } });
  const near = ([w, h]: readonly [number, number]) =>
    Math.abs(innerWidth - w) <= 1 && Math.abs(innerHeight - h) <= 1;
  await page.waitForFunction(near, [width, height] as const);
  await frames(page);
}

/** How many pixels of the box of the canvas, in what the window shows, are not a black square beside a white one. */
async function blurred(page: Page, where = "canvas", shot?: Promise<Buffer>): Promise<number> {
  const { width, pixels } = await picture(page, shot);
  const { left, top, right, bottom } = await page.locator(where).evaluate((canvas) => {
    const box = canvas.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const at = (side: number) => Math.round(side * devicePixelRatio);
    return {
      left: at(box.left),
      top: at(box.top),
      // The pixel beside is read too. A scroll bar can take a part of the last pixel of the page.
      right: at(Math.min(box.right, clientWidth - 1)) - 1,
      bottom: at(Math.min(box.bottom, clientHeight - 1)),
    };
  });
  expect(Math.min(right - left, bottom - top), "the canvas is seen").toBeGreaterThan(100);
  let wrong = 0;
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const pair = [pixels[y * width + x], pixels[y * width + x + 1]];
      if (!pair.includes(0) || !pair.includes(0xffffff)) wrong += 1;
    }
  }
  return wrong;
}

const giveCss = async (page: Page, css: string): Promise<void> => {
  await page.locator("#game").evaluate((game, rules) => (game.style.cssText = rules), css);
  await frames(page);
};

/** The scroll bars of the element `#game`, the box of its canvas in the page, and the pixels of this canvas. */
const inElement = (page: Page) =>
  page.locator("#game").evaluate((game: HTMLElement) => {
    const canvas = game.querySelector("canvas");
    if (canvas === null) throw new Error("no canvas");
    const { x, y, width, height } = canvas.getBoundingClientRect();
    return {
      bars: [game.offsetWidth - game.clientWidth, game.offsetHeight - game.clientHeight],
      box: [x, y, width, height],
      own: [canvas.width, canvas.height],
    };
  });

/** The pixels of the box of the canvas, asked to the browser now. */
const countedBy = (page: Page): Promise<string> =>
  page.locator("canvas").evaluate(
    (canvas) =>
      new Promise<string>((done) => {
        const observer = new ResizeObserver(([entry]) => {
          const size = entry?.devicePixelContentBoxSize[0];
          observer.disconnect();
          done(`${size?.inlineSize}x${size?.blockSize}`);
        });
        observer.observe(canvas, { box: "device-pixel-content-box" });
      }),
  );

/** How many pixels of the box of the canvas show the red page behind it. The game is green and blue. */
async function uncovered(page: Page): Promise<number> {
  const { width, pixels } = await picture(page);
  const [left = 0, top = 0, right = 0, bottom = 0] = await page
    .locator("canvas")
    .evaluate((one) => {
      const { left, top, right, bottom } = one.getBoundingClientRect();
      return [left, top, right, bottom].map((side) => Math.round(side * devicePixelRatio));
    });
  let count = 0;
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) if ((pixels[y * width + x] ?? 0) > 0xffff) count += 1;
  }
  return count;
}

for (const density of DENSITIES) {
  test(`at density ${density}, the canvas is sharp in a page of the developer, at each width of the window`, async () => {
    await onScreen(density, async (page) => {
      for (const css of [
        "",
        "html, body { height: 100%; margin: 0 }",
        "body { margin: 0 auto; width: 300px }",
        "body { margin: 0.3px 0 0 9.5px }",
      ]) {
        await openWith(page, css);
        expect(await scrollBar(page), "a scroll bar takes a part of a box").toBeGreaterThan(0);
        await chessboard(page, Number.POSITIVE_INFINITY);
        const seen: string[] = [];
        for (const width of [400, 401, 402, 403, 402, 401]) {
          await resizeWindow(page, width, width - 100);
          const wrong = await blurred(page);
          if (wrong > 0) seen.push(`${css} ${width}: ${wrong}`);
        }
        expect(seen).toEqual([]);
      }
    });
  });

  test(`at density ${density}, one view or two fill the canvas, and a box is at its place`, async () => {
    await onScreen(density, async (page) => {
      await openWith(page, PART, 4191);
      await page.waitForFunction(() => window.boardLab?.stop !== undefined);
      await add(page, { looks: [{ w: 4000, h: 4000, color: "#00ff00" }] });
      await add(page, { at: [100, 50], looks: [{ w: 40, h: 20, color: "#0000ff" }] });
      const canvas = page.locator("canvas");
      const sizes = new Set<string>();
      for (const left of [10, 10.3, 10.7, 11.3]) {
        await moveTo(page, left);
        const box = await canvas.evaluate((one: HTMLCanvasElement) => {
          const { left, top, right, bottom } = one.getBoundingClientRect();
          return { left, top, right, bottom, own: `${one.width}x${one.height}` };
        });
        sizes.add(box.own);
        const { width, pixels } = await picture(page);
        const colour = (x: number, y: number) => pixels[y * width + x]?.toString(16);
        expect(await uncovered(page), "one view").toBe(0);
        // One pixel of the screen out of the box is green, one pixel in it is blue.
        const [x, y] = [(box.left + box.right) / 2 + 100, (box.top + box.bottom) / 2 + 50];
        const sides = [x - 20, x + 20].map((side) => side * density);
        const row = Math.round(y * density);
        const [from = 0, to = 0] = sides;
        const near = [from - 1.5, from + 1.5, to - 1.5, to + 1.5].map((side) =>
          colour(Math.floor(side), row),
        );
        expect(near).toEqual(["ff00", "ff", "ff", "ff00"]);
      }
      // At such a density, the place of the game changes the number of its pixels: the canvas was written again.
      if (!Number.isInteger(density)) expect(sizes.size).toBeGreaterThan(1);
      await call(page, "split");
      for (const left of [10, 10.3, 10.7, 11.3]) {
        await moveTo(page, left);
        expect(await uncovered(page), `two views at ${left}`).toBe(0);
      }
      const own = () => canvas.evaluate((one: HTMLCanvasElement) => `${one.width}x${one.height}`);
      // A menu stops the game, not its pictures.
      await call(page, "push", "menu");
      await moveTo(page, 10.3);
      expect(await own(), "under a menu").toBe(await countedBy(page));
      await call(page, "back");
      // A size that changes, then comes back before the next picture.
      const before = await own();
      await page.evaluate(() => {
        for (const width of ["400px", "505px"]) {
          document.body.style.width = width;
          dispatchEvent(new Event("resize"));
        }
      });
      await frames(page);
      expect(await own()).toBe(before);
    });
  });

  test(`at density ${density}, no picture is empty or drawn twice, at the start, in a move or in a resize, and the canvas keeps its pixels when nothing changes`, async () => {
    await onScreen(density, async (page) => {
      const pictures = await watchPictures(page);
      // Its actor covers the screen from the first picture.
      await openWith(page, PART.replace("10px", "10.3px"), 4195);
      const start = await pictures();
      expect(start.length).toBeGreaterThan(0);
      expect(start.filter(isWrong), "at the start").toEqual([]);
      for (const left of [10, 10.7, 11.2, 10.3]) await moveTo(page, left);
      expect((await pictures()).filter(isWrong), "in a move").toEqual([]);
      await frames(page, 30);
      expect(new Set(await pictures()).size, "when nothing changes").toBe(1);
      await page.evaluate(() => (document.body.style.cssText = "width: auto; height: 100vh"));
      await frames(page);
      await pictures();
      for (const width of [601, 612, 623, 635]) await resizeWindow(page, width, width - 100);
      const resized = await pictures();
      expect(new Set(resized).size).toBeGreaterThanOrEqual(4);
      expect(resized.filter(isWrong), "in a resize of the window").toEqual([]);
    });
  });
}

for (const density of [...DENSITIES, 3]) {
  test(`at density ${density}, the canvas is sharp in an element that grows, shrinks and moves, with no scroll bar and no empty side`, async () => {
    await onScreen(density, async (page) => {
      await openEmbedded(page);
      expect(await scrollBar(page), "a scroll bar takes a part of a box").toBeGreaterThan(0);
      await chessboard(page, Number.POSITIVE_INFINITY, "#game canvas");
      const seen: string[] = [];
      for (const [left, top, width, height] of [
        [41, 21, 200, 150],
        [41, 21, 201, 151],
        [41, 21, 202, 152],
        [41, 21, 201, 151],
        [42, 22, 201, 151],
        [43.3, 23.7, 201, 151],
        [40, 20, 200.6, 150.4],
        [40, 20, 120.4, 110.6],
        [40, 20, 300.6, 220.3],
        [41, 21, 200.6, 150.6],
        [41, 21, 200.5, 150.5],
        // gwen gives 202 by 151: the box is two pixels away from it at some densities, such as 3.
        [51, 31, 201.5, 150.5],
        [51.1, 31.1, 201.45, 150.45],
      ] as const) {
        const place = `left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px`;
        await giveCss(page, `${place}; overflow: auto; background: red`);
        const wrong = await blurred(page, "#game canvas");
        if (wrong > 0) seen.push(`${place}: ${wrong}`);
        const { bars, box, own } = await inElement(page);
        expect(bars, `the scroll bars, ${place}`).toEqual([0, 0]);
        // The box is the one of the element, and the pixels are those that the browser counts for it.
        [left, top, width, height].forEach((side, i) => expect(box[i]).toBeCloseTo(side, 1));
        [width, height].forEach((side, i) =>
          expect(Math.abs((own[i] ?? 0) - side * density)).toBeLessThan(1.5),
        );
      }
      expect(seen).toEqual([]);
    });
  });
}

for (const density of [1, 1.25, 1.5, 2]) {
  test(`at density ${density}, a game with its own size fills its element with no scroll bar, also hidden then shown, or closed then open`, async () => {
    await onScreen(density, async (page) => {
      for (const [width, height] of [
        [640, 360],
        [160, 90],
      ] as const) {
        await openEmbedded(page, `?${width}x${height}`);
        expect(await scrollBar(page), "a scroll bar takes a part of a box").toBeGreaterThan(0);
        const css = "left: 40px; top: 20px; width: 320px; height: 180px; overflow: auto";
        const seen: Awaited<ReturnType<typeof inElement>>[] = [];
        // It closes: `100%` is 0, so the canvas has the height of the game, out of the element.
        const closed = `${css}; height: 0; overflow: visible`;
        for (const rule of [css, `${css}; display: none`, css, closed, css]) {
          await giveCss(page, rule);
          seen.push(await inElement(page));
        }
        // The page stretches the picture: its number of pixels is the one of the game.
        const own = [width, height].map((side) => Math.round(side * density));
        const bars = [0, 0];
        const full = { bars, box: [40, 20, 320, 180], own };
        const hidden = { bars, box: [0, 0, 0, 0], own };
        const out = { bars, box: [40, 20, 320, height], own };
        expect(seen).toEqual([full, hidden, full, out, full]);
      }
    });
  });
}

test("at density 1, a page with no CSS at all has no scroll bar, and the canvas is sharp with the size that gwen gives", async () => {
  await onScreen(1, async (page) => {
    await openWith(page, "");
    expect(await scrollBar(page), "a scroll bar takes a part of a box").toBeGreaterThan(0);
    await chessboard(page, Number.POSITIVE_INFINITY);
    for (const [width, height] of [
      [403, 303],
      [404, 302],
      [1001, 720],
    ] as const) {
      await resizeWindow(page, width, height);
      const seen = await page.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
        const { clientWidth, clientHeight } = document.documentElement;
        return {
          window: [innerWidth, innerHeight],
          bars: [innerWidth - clientWidth, innerHeight - clientHeight],
          given: window.gameSize?.(),
          box: [canvas.offsetWidth, canvas.offsetHeight],
          own: [canvas.width, canvas.height],
        };
      });
      // Without the 8 pixels of margin that the browser puts on each side of `body`.
      const size = [width - 16, height - 16];
      const full = { window: [width, height], bars: [0, 0] };
      expect(seen).toEqual({ ...full, given: size, box: size, own: size });
      expect(await blurred(page), `${width} by ${height}`).toBe(0);
    }
  });
});

for (const density of [1, 1.25, 1.5]) {
  test(`at density ${density}, an actor that moves is seen where gwen puts it, also while the page moves the game`, async () => {
    await onScreen(density, async (page) => {
      await openWith(page, PART, 4191);
      await page.waitForFunction(() => window.boardLab?.stop !== undefined);
      await add(page, { at: [-200, 0], speed: 300, looks: [{ w: 40, h: 20, color: "#0000ff" }] });
      const seen = await page.evaluate(async () => {
        const canvas = document.querySelector("canvas");
        const context = canvas?.getContext("2d");
        const pictures: { own: string; off: number }[] = [];
        const { port1, port2 } = new MessageChannel();
        // After the browser has drawn the frame: see `watchPictures`.
        port1.addEventListener("message", () => {
          if (!canvas || !context) return;
          const { width, height } = canvas;
          const { data } = context.getImageData(0, height >> 1, width, 1);
          const left = Array.from({ length: width }, (_, x) => data[x * 4 + 3]).findIndex(Boolean);
          const place = (window.boardLab?.place?.() ?? 0) - 20;
          const off = left - (canvas.offsetWidth / 2 + place) * devicePixelRatio;
          pictures.push({ own: `${width}x${height}`, off });
        });
        port1.start();
        for (let i = 0; i < 60; i += 1) {
          await new Promise(requestAnimationFrame);
          document.body.style.left = `${[10, 10.3, 10.7, 11.3][i % 4]}px`;
          port2.postMessage(0);
        }
        return pictures;
      });
      expect(seen.length).toBeGreaterThan(50);
      // The number of pixels changed on the way: it is the moment where a picture can be wrong.
      if (density !== 1) expect(new Set(seen.map(({ own }) => own)).size).toBeGreaterThan(1);
      expect(seen.filter(({ off }) => Math.abs(off) > 1.5)).toEqual([]);
    });
  });
}

test("the size can come from an element deeper than the canvas: the browser tells no error", async () => {
  await onScreen(1.25, async (page) => {
    await openEmbedded(page, "?deep");
    const errors = await page.evaluateHandle(() => {
      const told: string[] = [];
      addEventListener("error", ({ message }) => told.push(message));
      return told;
    });
    const canvas = page.locator("#game canvas");
    const pixels = () => canvas.evaluate((one: HTMLCanvasElement) => one.width);
    const before = await pixels();
    for (const width of [300, 301, 302, 303]) {
      await page.locator("#game").evaluate((game, side) => (game.style.width = `${side}px`), width);
      await frames(page);
    }
    expect(await pixels()).toBeGreaterThan(before);
    expect(await errors.jsonValue()).toEqual([]);
  });
});

test("with a browser that does not count the pixels of a box, the game runs with the rounded size", async ({
  page,
}) => {
  // As Safari does.
  await page.addInitScript(() => {
    Reflect.deleteProperty(ResizeObserverEntry.prototype, "devicePixelContentBoxSize");
    const { observe } = ResizeObserver.prototype;
    ResizeObserver.prototype.observe = function refuse(element, options) {
      if (options?.box === "device-pixel-content-box") throw new TypeError("no such box");
      observe.call(this, element, options);
    };
  });
  const pictures = await watchPictures(page);
  await openWith(page, "html, body { height: 100%; margin: 0 }", 4195);
  await frames(page, 10);
  const shown = await pictures();
  expect(shown.length, "the game draws").toBeGreaterThan(5);
  expect(new Set(shown)).toEqual(new Set(["1280x720 255"]));
});

test("the zoom of the browser changes the density during the game: the canvas stays sharp, and no picture is empty", async () => {
  // Only an extension can ask for a zoom, and only the whole Chromium runs one.
  const folder = await mkdtemp(path.join(tmpdir(), "gwen-zoom-"));
  await writeFile(
    path.join(folder, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "zoom",
      version: "1",
      background: { service_worker: "worker.js" },
      host_permissions: ["<all_urls>"],
    }),
  );
  await writeFile(path.join(folder, "worker.js"), "");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    viewport: null,
    args: [`--disable-extensions-except=${folder}`, `--load-extension=${folder}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const page = await context.newPage();
    const zoom = async (ratio: number): Promise<void> => {
      await worker.evaluate(`chrome.tabs.query({ active: true })
        .then((tabs) => Promise.all(tabs.map((tab) => chrome.tabs.setZoom(tab.id, ${ratio}))))`);
      await page.waitForFunction((asked) => Math.abs(devicePixelRatio - asked) < 0.01, ratio);
      await frames(page);
    };
    const pictures = await watchPictures(page);
    await openWith(page, PART, 4195);
    for (const ratio of DENSITIES) await zoom(ratio);
    const shown = await pictures();
    expect(new Set(shown).size).toBeGreaterThanOrEqual(DENSITIES.length);
    expect(shown.filter(isWrong)).toEqual([]);
    await openWith(page, PART);
    await chessboard(page, Number.POSITIVE_INFINITY);
    // Playwright makes its picture smaller by the zoom.
    const session = await context.newCDPSession(page);
    const shoot = async (): Promise<Buffer> =>
      Buffer.from((await session.send("Page.captureScreenshot")).data, "base64");
    const wrong: string[] = [];
    for (const ratio of [1, 1.25, 1.1, 1.5, 1.75, 2, 1.25]) {
      await zoom(ratio);
      const count = await blurred(page, "canvas", shoot());
      if (count > 0) wrong.push(`${ratio}: ${count}`);
    }
    expect(wrong).toEqual([]);
  } finally {
    await context.close();
    await rm(folder, { recursive: true });
  }
});

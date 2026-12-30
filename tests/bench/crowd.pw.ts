/** What a frame of 1,000 pictures costs here, in time and in memory, and on `@gwenjs/renderer-html`, in one run. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { png } from "../support/png.js";
import { frames, picture } from "../e2e/screen.js";

const COUNT = 1000;
const PASSES = 5;
const LIMIT = 1;
const WARM_UP = 120;
const FRAMES = 600;
const WAYS = { canvas: 4192, html: 4193 } as const;

declare global {
  interface Window {
    /** When each frame started, in real milliseconds. */
    frameStarts: number[];
  }
}

/** 32 by 32: a disc of many colours, clear around it. */
const walker = png(32, 32, (x, y) =>
  Math.hypot(x - 15.5, y - 15.5) > 15 ? [0, 0, 0, 0] : [x * 8, y * 8, 128, 255],
);

interface Cost {
  /**
   * The mean time from one frame to the next, when the browser makes them as fast as it can. It is the
   * whole frame, not its script alone: a page has its next frame once the browser took the one before,
   * with its styles, its layout and its paint. Work that two threads do at the same time counts once.
   */
  readonly ms: number;
  /** What all the processes of the browser worked for one frame, each thread added. */
  readonly work: number;
}

async function frameCost(page: Page, port: number, count: number): Promise<Cost> {
  await page.goto(`http://127.0.0.1:${port}/?count=${count}`);
  const session = await page.context().browser()?.newBrowserCDPSession();
  if (!session) throw new Error("no browser");
  /** After `n` frames: the time of each one, and the work of the browser until now. */
  const after = async (n: number) => {
    // `polling`: without it Playwright asks for animation frames too.
    await page.waitForFunction((least) => window.frameStarts.length > least, n, { polling: 100 });
    const { processInfo } = await session.send("SystemInfo.getProcessInfo");
    const work = processInfo.reduce((sum, { cpuTime }) => sum + cpuTime * 1000, 0);
    return { starts: await page.evaluate(() => window.frameStarts), work };
  };
  const from = await after(WARM_UP);
  const first = from.starts.length - 1;
  const to = await after(first + FRAMES);
  await session.detach();
  const last = to.starts.length - 1;
  return {
    ms: ((to.starts[last] ?? Number.NaN) - (to.starts[first] ?? Number.NaN)) / (last - first),
    work: (to.work - from.work) / (last - first),
  };
}

const median = (costs: readonly number[]): number =>
  [...costs].sort((a, b) => a - b)[Math.floor(costs.length / 2)] ?? Number.NaN;

test.beforeEach(async ({ page }) => {
  await page.route("**/art/walker.png", (route) =>
    route.fulfill({ contentType: "image/png", body: walker }),
  );
});

test("a frame of 1,000 moving pictures takes less time than on renderer-html", async ({ page }) => {
  // Each frame is one of a game at 60 frames a second, whatever its real time: without this clock, a
  // fast renderer would move its pictures less in each frame.
  await page.addInitScript(() => {
    const now = performance.now.bind(performance);
    const request = window.requestAnimationFrame.bind(window);
    let game = 0;
    let last = -1;
    window.frameStarts = [];
    performance.now = () => game;
    window.requestAnimationFrame = (run) =>
      request((time) => {
        if (time !== last) {
          last = time;
          game += 1000 / 60;
          window.frameStarts.push(now());
        }
        run(game);
      });
  });
  const costs: Record<keyof typeof WAYS, Cost[]> = { canvas: [], html: [] };
  // One after the other: a slow moment of the machine is in one value of each.
  for (let pass = 0; pass < PASSES; pass += 1) {
    for (const way of ["canvas", "html"] as const) {
      costs[way].push(await frameCost(page, WAYS[way], COUNT));
      const [one, two] = [await picture(page), await picture(page)];
      const back = one.pixels[0];
      const drawn = one.pixels.filter((colour) => colour !== back).length;
      expect(drawn, `the pixels of the crowd on ${way}`).toBeGreaterThan(one.pixels.length / 2);
      expect(
        one.pixels.some((colour, at) => colour !== two.pixels[at]),
        `the crowd moves on ${way}`,
      ).toBe(true);
    }
  }
  const middle = (way: keyof typeof WAYS, of: keyof Cost) =>
    median(costs[way].map((cost) => cost[of]));
  /** Of one run: a slow machine is slow for both. */
  const ratio = {
    ms: middle("canvas", "ms") / middle("html", "ms"),
    work: middle("canvas", "work") / middle("html", "work"),
  };
  process.stdout.write(`FRAME_COSTS ${JSON.stringify({ ratio, costs })}\n`);
  expect(ratio.ms, "the time of a frame, of the one on renderer-html").toBeLessThan(LIMIT);
});

/** What the page allocates in a frame, in bytes. It counts what is freed at once too. */
async function frameBytes(page: Page, count: number): Promise<number> {
  await page.goto(`http://127.0.0.1:${WAYS.canvas}/?count=${count}&still`);
  // The browser compiles the loop once it is warm: a loop that is not compiled allocates.
  await frames(page, 1200);
  const session = await page.context().newCDPSession(page);
  await session.send("HeapProfiler.startSampling", {
    samplingInterval: 512,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  await frames(page, FRAMES);
  const { profile } = await session.send("HeapProfiler.stopSampling");
  const sum = ({ selfSize, children }: typeof profile.head): number =>
    children.reduce((total, child) => total + sum(child), selfSize);
  return sum(profile.head) / FRAMES;
}

test("the draw loop allocates nothing for a picture", async ({ page }) => {
  const [none, all] = [await frameBytes(page, 0), await frameBytes(page, COUNT)];
  process.stdout.write(`FRAME_BYTES ${JSON.stringify({ none, all })}\n`);
  // One number in the heap is 12 bytes or more, for each picture and each frame.
  expect((all - none) / COUNT).toBeLessThan(1);
});

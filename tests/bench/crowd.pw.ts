/** What a frame of 1,000 pictures costs here, in time and in memory, and on `@gwenjs/renderer-html`, in one run. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { png } from "../support/png.js";
import { frames, picture } from "../e2e/screen.js";

const COUNT = 1000;
const PASSES = 5;
/**
 * What a frame here may cost in work, of the one on renderer-html. On the machines of the CI, nine right
 * measures gave 0.234 to 0.277, and ten that draw each picture twice gave 0.430 to 0.520. Another machine
 * has other numbers, so there it only has to cost less.
 */
const LIMIT = process.env.GITHUB_ACTIONS ? 0.35 : 1;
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

/**
 * The page has the renderer that it is about, and no other: a second one changes the time of the first,
 * even when it draws nothing.
 */
async function expectAlone(page: Page, way: keyof typeof WAYS): Promise<void> {
  const layers = await page
    .locator("[data-gwen-layer]")
    .evaluateAll((all) => all.map((one) => one.getAttribute("data-gwen-layer") ?? ""));
  const renderers = new Set(layers.map((layer) => layer.split(":", 2).join(":")));
  expect([...renderers], `the renderers of the page of ${way}`).toEqual([`renderer:${way}`]);
}

interface Cost {
  /**
   * What all the processes of the browser worked for one frame, each thread added: script, styles, layout,
   * paint and the drawing of the processor. The work of a graphics card itself is not in it.
   */
  readonly work: number;
  /**
   * The mean time from one frame to the next, when the browser makes them as fast as it can. It moves more
   * than `work`: the browser does the steps of a frame side by side or one after the other, as it likes.
   */
  readonly ms: number;
}

async function frameCost(page: Page, way: keyof typeof WAYS): Promise<Cost> {
  await page.goto(`http://127.0.0.1:${WAYS[way]}/?count=${COUNT}`);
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
  await after(WARM_UP);
  await expectAlone(page, way);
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

/** The part of the page that is not of the colour of its corner. */
async function covered(page: Page): Promise<number> {
  const { pixels } = await picture(page);
  return pixels.filter((colour) => colour !== pixels[0]).length / pixels.length;
}

/** The part of the page that changes from one picture of it to the next. */
async function changed(page: Page): Promise<number> {
  const [one, two] = [await picture(page), await picture(page)];
  return one.pixels.filter((colour, at) => colour !== two.pixels[at]).length / one.pixels.length;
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
  const seen: Record<keyof typeof WAYS, { covered: number; changed: number }[]> = {
    canvas: [],
    html: [],
  };
  // One after the other: a slow moment of the machine is in one value of each.
  for (let pass = 0; pass < PASSES; pass += 1) {
    for (const way of ["canvas", "html"] as const) {
      costs[way].push(await frameCost(page, way));
      seen[way].push({ covered: await covered(page), changed: await changed(page) });
    }
  }
  // The same crowd on both, each time: a fault that leaves out some 30 pictures on one of them is seen.
  for (const [pass, canvas] of seen.canvas.entries()) {
    const html = seen.html[pass];
    expect(canvas.covered, "the part of the page with a picture").toBeGreaterThan(0.5);
    expect(Math.abs(canvas.covered - (html?.covered ?? 0)), "on both").toBeLessThan(0.01);
    expect(Math.min(canvas.changed, html?.changed ?? 0), "the part that moves").toBeGreaterThan(
      0.5,
    );
  }
  const middle = (way: keyof typeof WAYS, of: keyof Cost) =>
    median(costs[way].map((cost) => cost[of]));
  /** Of one run: a slow machine is slow for both. */
  const ratio = {
    ms: middle("canvas", "ms") / middle("html", "ms"),
    work: middle("canvas", "work") / middle("html", "work"),
  };
  process.stdout.write(`FRAME_COSTS ${JSON.stringify({ ratio, costs, seen })}\n`);
  expect(ratio.ms, "the time of a frame, of the one on renderer-html").toBeLessThan(1);
  expect(ratio.work, "the work of a frame, of the one on renderer-html").toBeLessThan(LIMIT);
});

type Profile = Awaited<ReturnType<typeof sample>>;

/** What the page allocates in `FRAMES` frames. It counts what is freed at once too. */
async function sample(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("HeapProfiler.startSampling", {
    samplingInterval: 512,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  });
  await frames(page, FRAMES);
  return (await session.send("HeapProfiler.stopSampling")).profile.head;
}

const sum = ({ selfSize, children }: Profile): number =>
  children.reduce((total, child) => total + sum(child), selfSize);

/** The same, in a new page with `count` pictures. */
async function allocated(page: Page, count: number, views = 1): Promise<Profile> {
  await page.goto(`http://127.0.0.1:${WAYS.canvas}/?count=${count}&still&views=${views}`);
  // The browser compiles the loop once it is warm: a loop that is not compiled allocates.
  await frames(page, 1200);
  await expectAlone(page, "canvas");
  // The pictures are there, or nothing would be measured.
  const part = await covered(page);
  if (count === 0) expect(part).toBe(0);
  else expect(part).toBeGreaterThan(0.5);
  expect(await page.locator("body").getAttribute("data-views")).toBe(`${views}`);
  return sample(page);
}

/** The bytes of one frame. */
const frameBytes = async (page: Page, count: number, views = 1): Promise<number> =>
  sum(await allocated(page, count, views)) / FRAMES;

/** The functions that allocate the most, with the start of their code: the build shortens their names. */
async function allocators(page: Page, profile: Profile): Promise<string> {
  const nodes = (node: Profile): Profile[] => [node, ...node.children.flatMap(nodes)];
  const found = new Map<string, { at: Profile["callFrame"]; size: number }>();
  for (const { callFrame: at, selfSize } of nodes(profile)) {
    const key = `${at.functionName} ${at.url}:${at.lineNumber}:${at.columnNumber}`;
    found.set(key, { at, size: (found.get(key)?.size ?? 0) + selfSize });
  }
  const most = [...found.values()].sort((a, b) => b.size - a.size).slice(0, 5);
  const lines = most.map(async ({ at, size }) => {
    const code = at.url.startsWith("http")
      ? (await (await page.request.get(at.url)).text()).split("\n")[at.lineNumber]
      : undefined;
    const start = code?.slice(at.columnNumber, at.columnNumber + 160) ?? "no code";
    return `${(size / FRAMES / COUNT).toFixed(2)} ${at.functionName || "(no name)"} | ${start}`;
  });
  return (await Promise.all(lines)).join("\n");
}

/**
 * What a red test tells, in bytes for each picture and each frame: the functions that allocate, then the same page
 * measured once more. Less the second time: the browser was still compiling the loop. As much: the loop allocates, or
 * the browser compiled it in a way that does.
 */
const tell = async (page: Page, profile: Profile): Promise<string> =>
  `What allocates:\n${await allocators(page, profile)}\nThe same page, once more:\n${await allocators(page, await sample(page))}\n`;

test("the draw loop allocates nothing for a picture", async ({ page }) => {
  const none = await frameBytes(page, 0);
  const profile = await allocated(page, COUNT);
  const all = sum(profile) / FRAMES;
  process.stdout.write(`FRAME_BYTES ${JSON.stringify({ none, all })}\n`);
  const bytes = (all - none) / COUNT;
  // One number in the heap is 12 bytes or more, for each picture and each frame.
  expect(bytes, bytes < 1 ? undefined : await tell(page, profile)).toBeLessThan(1);
});

test("the draw loop makes no rectangle for a viewport with no camera", async ({ page }) => {
  const [one, many] = [await frameBytes(page, 0), await frameBytes(page, 0, 41)];
  process.stdout.write(`VIEWPORT_BYTES ${JSON.stringify({ one, many })}\n`);
  // Each viewport costs 49 to 55 bytes. With a rectangle for each one too: 128 or more.
  expect((many - one) / 40).toBeLessThan(90);
});

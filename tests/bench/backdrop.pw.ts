/**
 * What a map of 100 by 40 tiles costs in each frame: with no map and with it in turn, 20 times, on one page. One pair
 * says little, as the machine moves by more than the map costs. The middle of 20 is over the limit by luck in less than
 * 1 run of 100 (renderer-canvas#56).
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { BLOCK, add, block, call, start } from "../e2e/backdrop-game.js";

const PAIRS = 20;
/** Milliseconds of a measure: some 120 frames. */
const TIME = 2000;
/** What the map may add to the work of a frame, in ms. Six machines of the CI gave 0.33 to 0.75. */
const LIMIT = 1;

test.use({
  baseURL: "http://127.0.0.1:4198",
  viewport: { width: 1920, height: 1080 },
  // At the pace of the screen: the limit is for a game at 60 frames a second.
  launchOptions: { args: [] },
});

interface Cost {
  /** What all the processes of the browser worked for one frame, in ms, as in `crowd.pw.ts`. */
  readonly work: number;
  /** Frames in a second. */
  readonly pace: number;
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const [low = Number.NaN, high = low] = sorted.slice(
    (sorted.length - 1) / 2,
    sorted.length / 2 + 1,
  );
  return (low + high) / 2;
};

/** Costs of the same page, one after the other. The camera moves in each frame: no frame is the one before. */
async function costs(page: Page): Promise<() => Promise<Cost>> {
  await page.evaluate(() => {
    window.frameStarts = [];
    const step = (now: number): void => {
      const frame = window.frameStarts.push(now);
      window.backdropLab?.look?.([(frame * 1.3) % 200, 3.3, 1]);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const session = await page.context().browser()?.newBrowserCDPSession();
  if (!session) throw new Error("no browser");
  const read = async () => {
    const { processInfo } = await session.send("SystemInfo.getProcessInfo");
    const starts = await page.evaluate(() => window.frameStarts);
    const work = processInfo.reduce((sum, { cpuTime }) => sum + cpuTime * 1000, 0);
    return { work, frame: starts.length, at: starts.at(-1) ?? Number.NaN };
  };
  return async () => {
    await call(page, "drawn");
    await page.waitForTimeout(500);
    const from = await read();
    await page.waitForTimeout(TIME);
    const to = await read();
    const count = to.frame - from.frame;
    return { work: (to.work - from.work) / count, pace: (count * 1000) / (to.at - from.at) };
  };
}

test("a map of 100 x 40 tiles adds less than 1 ms of work to a frame, at 60 frames a second", async ({
  page,
}) => {
  const map = { maps: [{ ...BLOCK, grid: block(100, 40), at: [-800, -320] }] } as const;
  await start(page);
  // Its picture and the code are there before the first pair.
  await call(page, "remove", await add(page, map));
  const cost = await costs(page);
  const pairs: { readonly empty: Cost; readonly full: Cost }[] = [];
  for (let pair = 0; pair < PAIRS; pair += 1) {
    const empty = await cost();
    const id = await call(page, "add", map);
    pairs.push({ empty, full: await cost() });
    await call(page, "remove", id);
  }
  const more = median(pairs.map(({ empty, full }) => full.work - empty.work));
  process.stdout.write(`BACKDROP_COSTS ${JSON.stringify({ more, pairs })}\n`);
  // First: a frame that is skipped is not work, and a slow map would look cheap.
  const pace = median(pairs.map(({ full }) => full.pace));
  expect(pace, "the machine skipped frames: the time is not valid").toBeGreaterThan(59);
  expect(more, "ms of work that the map adds to a frame").toBeLessThan(LIMIT);
});

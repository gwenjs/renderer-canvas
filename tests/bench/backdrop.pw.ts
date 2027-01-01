/** What a map of 100 by 40 tiles costs in each frame, over the same game with no map, in one run. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { BLOCK, block, call, start } from "../e2e/backdrop-game.js";

const PASSES = 5;
/** Milliseconds of a pass: some 120 frames. */
const TIME = 2000;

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

/** The camera moves in each frame, by less than a pixel or by more: no frame is the one before. */
async function frameCost(page: Page, map: boolean): Promise<Cost> {
  await start(page);
  if (map)
    await call(page, "add", { maps: [{ ...BLOCK, grid: block(100, 40), at: [-800, -320] }] });
  await page.evaluate(() => {
    window.frameStarts = [];
    const step = (now: number): void => {
      const frame = window.frameStarts.push(now);
      window.backdropLab?.look?.([(frame * 1.3) % 200, 3.3, 1]);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  await call(page, "drawn");
  const session = await page.context().browser()?.newBrowserCDPSession();
  if (!session) throw new Error("no browser");
  const read = async () => {
    const { processInfo } = await session.send("SystemInfo.getProcessInfo");
    const starts = await page.evaluate(() => window.frameStarts);
    const work = processInfo.reduce((sum, { cpuTime }) => sum + cpuTime * 1000, 0);
    return { work, frame: starts.length, at: starts.at(-1) ?? Number.NaN };
  };
  await page.waitForTimeout(500);
  const from = await read();
  await page.waitForTimeout(TIME);
  const to = await read();
  await session.detach();
  const count = to.frame - from.frame;
  return { work: (to.work - from.work) / count, pace: (count * 1000) / (to.at - from.at) };
}

const median = (values: readonly number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? Number.NaN;

// No limit yet: the one of 1 ms (renderer-canvas#39) is set once five runs of the CI have given their numbers.
test("a game with a map of 100 x 40 tiles tells what the map adds to a frame", async ({ page }) => {
  const [empty, map]: [Cost[], Cost[]] = [[], []];
  // One after the other: a slow moment of the machine is in one value of each.
  for (let pass = 0; pass < PASSES; pass += 1) {
    empty.push(await frameCost(page, false));
    map.push(await frameCost(page, true));
  }
  const middle = (costs: readonly Cost[]) => median(costs.map(({ work }) => work));
  const more = middle(map) - middle(empty);
  process.stdout.write(`BACKDROP_COSTS ${JSON.stringify({ more, empty, map })}\n`);
  expect(Number.isFinite(more), "both games were drawn and measured").toBe(true);
});

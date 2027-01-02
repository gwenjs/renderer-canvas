/** What the map adds to a frame, 20 times on one machine: with no map and with it in turn, on one page. */
import { expect, test } from "@playwright/test";
import { BLOCK, block, call, start } from "../tests/e2e/backdrop-game.js";

const PAIRS = 20;
const TIME = 2000;

test.use({
  baseURL: "http://127.0.0.1:4198",
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: [] },
});

test("the cost of the map, pair by pair", async ({ page }) => {
  test.setTimeout(600_000);
  await start(page);
  const map = { maps: [{ ...BLOCK, grid: block(100, 40), at: [-800, -320] as const }] };
  // The picture and the code are warm before the first pair.
  await call(page, "remove", await call(page, "add", map));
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
    const frame = await page.evaluate(() => window.frameStarts.length);
    return { frame, at: performance.now(), processInfo };
  };
  /** Milliseconds of work for one frame, by kind of process. */
  const cost = async () => {
    await call(page, "drawn");
    await page.waitForTimeout(500);
    const from = await read();
    await page.waitForTimeout(TIME);
    const to = await read();
    const count = to.frame - from.frame;
    const kinds: Record<string, number> = {};
    for (const { id, type, cpuTime } of to.processInfo) {
      const before = from.processInfo.find((one) => one.id === id)?.cpuTime ?? 0;
      kinds[type] = (kinds[type] ?? 0) + ((cpuTime - before) * 1000) / count;
    }
    const all = Object.values(kinds).reduce((sum, one) => sum + one, 0);
    return { all, kinds, pace: (count * 1000) / (to.at - from.at) };
  };
  for (let pair = 0; pair < PAIRS; pair += 1) {
    const empty = await cost();
    const id = await call(page, "add", map);
    const full = await cost();
    await call(page, "remove", id);
    process.stdout.write(`STUDY_PAIR ${JSON.stringify({ pair, empty, full })}\n`);
  }
  expect(true).toBe(true);
});

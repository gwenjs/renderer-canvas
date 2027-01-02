/** What the map adds to a frame, 20 times on one machine: with no map and with it in turn, on one page. */
import { expect, test } from "@playwright/test";
import { BLOCK, block, call, start } from "../tests/e2e/backdrop-game.js";

declare global {
  interface Window {
    studyRaw?: boolean;
  }
}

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
  // Half of its columns, so half of its pixels.
  const half = { maps: [{ ...BLOCK, grid: block(50, 40), at: [-400, -320] as const }] };
  // The picture and the code are warm before the first pair.
  await call(page, "remove", await call(page, "add", map));
  await page.evaluate(() => {
    window.frameStarts = [];
    const context = document.querySelector("canvas")?.getContext("2d");
    const picture = new OffscreenCanvas(1600, 640);
    const paint = picture.getContext("2d");
    if (paint) paint.fillStyle = "red";
    paint?.fillRect(0, 0, 1600, 640);
    const step = (now: number): void => {
      const frame = window.frameStarts.push(now);
      const x = (frame * 1.3) % 200;
      window.backdropLab?.look?.([x, 3.3, 1]);
      if (window.studyRaw && context) {
        // The same pixels as the map, in one call and with no gwen.
        context.setTransform(1, 0, 0, 1, 160 - x, 216.7);
        context.imageSmoothingEnabled = false;
        context.drawImage(picture, 0, 0);
      }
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
    const halved = await call(page, "add", half);
    const halfMap = await cost();
    await call(page, "remove", halved);
    await page.evaluate(() => void (window.studyRaw = true));
    const raw = await cost();
    await page.evaluate(() => void (window.studyRaw = false));
    process.stdout.write(`STUDY_PAIR ${JSON.stringify({ pair, empty, full, halfMap, raw })}\n`);
  }
  expect(true).toBe(true);
});

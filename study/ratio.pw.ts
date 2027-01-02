/** What the map costs, and the same surface with no gwen: in one picture, and in the pieces of the painter. */
import { expect, test } from "@playwright/test";
import { BLOCK, add, block, call, pixelsAt, start } from "../tests/e2e/backdrop-game.js";

const PAIRS = 20;
const TIME = 2000;

interface Cost {
  readonly all: number;
  readonly kinds: Record<string, number>;
  readonly pace: number;
}

test.use({
  baseURL: "http://127.0.0.1:4198",
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: [] },
});

declare global {
  interface Window {
    /** What is drawn with no gwen after each clear of the game. */
    studyDraw?: "picture" | "pieces" | undefined;
  }
}

/** Each thing is drawn this many times in a frame: the work of the machine moves by more than one costs. */
const MANY = 6;

test("the map, one picture of its size and its pieces with no gwen, in turn", async ({ page }) => {
  test.setTimeout(600_000);
  await start(page);
  const one = { ...BLOCK, grid: block(100, 40), at: [-800, -320] as const };
  const maps = { maps: Array.from({ length: MANY }, () => one) };
  await call(page, "remove", await add(page, maps));
  await page.evaluate((many) => {
    const context = document.querySelector("canvas")?.getContext("2d");
    if (!context) throw new Error("no canvas");
    const sheet = (width: number, height: number): HTMLCanvasElement => {
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [width, height];
      const paint = canvas.getContext("2d");
      if (!paint) throw new Error("no context");
      paint.fillStyle = "red";
      paint.fillRect(0, 0, width, height);
      return canvas;
    };
    const picture = [{ source: sheet(1600, 640), x: 0, y: 0 }];
    const pieces: typeof picture = [];
    // As the painter cuts it: 16 tiles on a side.
    for (let y = 0; y < 640; y += 256)
      for (let x = 0; x < 1600; x += 256)
        pieces.push({ source: sheet(Math.min(256, 1600 - x), Math.min(256, 640 - y)), x, y });
    let camera = 0;
    const clear = context.clearRect.bind(context);
    context.clearRect = (...rect) => {
      clear(...rect);
      if (!window.studyDraw) return;
      const drawn = window.studyDraw === "picture" ? picture : pieces;
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.imageSmoothingEnabled = false;
      const [left, top] = [Math.round(160 - camera), 217];
      for (let time = 0; time < many; time += 1)
        for (const { source, x, y } of drawn)
          context.drawImage(source, left + x, top + y, source.width, source.height);
      context.restore();
    };
    window.frameStarts = [];
    const step = (now: number): void => {
      camera = (window.frameStarts.push(now) * 1.3) % 200;
      window.backdropLab?.look?.([camera, 3.3, 1]);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, MANY);
  const session = await page.context().browser()?.newBrowserCDPSession();
  if (!session) throw new Error("no browser");
  const read = async () => {
    const { processInfo } = await session.send("SystemInfo.getProcessInfo");
    const frame = await page.evaluate(() => window.frameStarts.length);
    return { frame, at: performance.now(), processInfo };
  };
  /** Milliseconds of work for one frame, by kind of process. */
  const cost = async (): Promise<Cost> => {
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
  const set = (change: { studyTimes?: number; studyDraw?: string | undefined }) =>
    page.evaluate((given) => void Object.assign(window, given), change);
  const shown = async (): Promise<string | undefined> => (await pixelsAt(page, [[960, 540]]))[0];
  for (let pair = 0; pair < PAIRS; pair += 1) {
    const empty = await cost();
    const id = await call(page, "add", maps);
    const map = await cost();
    const seen = [await shown()];
    await set({ studyTimes: 2 });
    const twice = await cost();
    await set({ studyTimes: 1 });
    await call(page, "remove", id);
    await set({ studyDraw: "picture" });
    const picture = await cost();
    seen.push(await shown());
    await set({ studyDraw: "pieces" });
    const pieces = await cost();
    seen.push(await shown());
    await set({ studyDraw: undefined });
    await call(page, "drawn");
    seen.push(await shown());
    process.stdout.write(
      `STUDY_RATIO ${JSON.stringify({ pair, seen, empty, map, twice, picture, pieces })}\n`,
    );
  }
  expect(true).toBe(true);
});

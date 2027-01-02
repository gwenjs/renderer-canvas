/**
 * What a map of 100 by 40 tiles costs in each frame, next to the same surface drawn with no gwen. A limit in
 * milliseconds would judge the machine: one map takes 0.19 to 0.96 ms from one machine of the CI to another
 * (renderer-canvas#56).
 *
 * The surface is in the 21 pieces that the painter of gwen makes today. They are fixed here, so that a painter that
 * makes more of them costs more than the test. What the test does not see: that 21 pieces cost more than one picture,
 * and a map that is a little slower. On the 22 machines, the least it can see is 9 to 77 % of the cost of a map.
 */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { BLOCK, add, block, call, pixelsAt, start } from "../e2e/backdrop-game.js";

/** Each one is drawn this many times in a frame: the work of the machine moves by more than one costs. */
const MANY = 6;
const ROUNDS = 20;
/** Milliseconds of a measure: some 120 frames. */
const TIME = 2000;
/**
 * The work of a frame with the maps, over the one with the pieces. On 22 machines: 1.02 to 1.25 for the map as it is,
 * 1.38 to 1.81 for a map that is drawn twice. By luck, less than 1 run of 1000 is over it.
 */
const LIMIT = 1.3;

test.use({
  baseURL: "http://127.0.0.1:4198",
  viewport: { width: 1920, height: 1080 },
  // At the pace of the screen: the limit is for a game at 60 frames a second.
  launchOptions: { args: [] },
});

declare global {
  interface Window {
    /** The pieces are drawn after each clear of the game. */
    drawsPieces?: boolean;
  }
}

interface Cost {
  /** What all the processes of the browser worked for one frame, in ms, as in `crowd.pw.ts`. */
  readonly work: number;
  /** Frames in a second. */
  readonly pace: number;
}

/** The camera moves in each frame: no frame is the one before. The pieces go where the map goes. */
const play = (page: Page): Promise<void> =>
  page.evaluate((many) => {
    const context = document.querySelector("canvas")?.getContext("2d");
    if (!context) throw new Error("no canvas");
    const pieces: { source: HTMLCanvasElement; x: number; y: number }[] = [];
    for (let y = 0; y < 640; y += 256) {
      for (let x = 0; x < 1600; x += 256) {
        const source = document.createElement("canvas");
        [source.width, source.height] = [Math.min(256, 1600 - x), Math.min(256, 640 - y)];
        const paint = source.getContext("2d");
        if (!paint) throw new Error("no context");
        paint.fillStyle = "red";
        paint.fillRect(0, 0, 256, 256);
        pieces.push({ source, x, y });
      }
    }
    let camera = 0;
    const clear = context.clearRect.bind(context);
    context.clearRect = (...rect) => {
      clear(...rect);
      if (!window.drawsPieces) return;
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.imageSmoothingEnabled = false;
      const left = Math.round(160 - camera);
      for (let time = 0; time < many; time += 1)
        for (const { source, x, y } of pieces)
          context.drawImage(source, left + x, 217 + y, source.width, source.height);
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

/** What measures the frames of now. */
async function clock(page: Page): Promise<() => Promise<Cost>> {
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

/** The mean with no fifth at each end: a slow moment of the machine is not in it. */
function middle(values: readonly number[]): number {
  const cut = Math.floor(values.length / 5);
  const kept = [...values].sort((a, b) => a - b).slice(cut, values.length - cut);
  return kept.reduce((sum, value) => sum + value, 0) / kept.length;
}

test("a map costs less than 1.3 times its pieces drawn with no gwen, at 60 frames a second", async ({
  page,
}) => {
  const one = { ...BLOCK, grid: block(100, 40), at: [-800, -320] } as const;
  const maps = { maps: Array.from({ length: MANY }, () => one) };
  const shown = () => pixelsAt(page, [[960, 540]]);
  await start(page);
  // Their picture and the code are there before the first round.
  await call(page, "remove", await add(page, maps));
  await play(page);
  const cost = await clock(page);
  const [empty, map, pieces]: [Cost[], Cost[], Cost[]] = [[], [], []];
  for (let round = 0; round < ROUNDS; round += 1) {
    // Only for the milliseconds, which are printed and not judged.
    if (round % 4 === 0) {
      empty.push(await cost());
      expect(await shown(), "no map").toEqual(["0,0,0,0"]);
    }
    const id = await call(page, "add", maps);
    map.push(await cost());
    expect(await shown(), "the maps").toEqual(["255,0,0,255"]);
    await call(page, "remove", id);
    await page.evaluate(() => void (window.drawsPieces = true));
    pieces.push(await cost());
    expect(await shown(), "the pieces").toEqual(["255,0,0,255"]);
    await page.evaluate(() => void (window.drawsPieces = false));
  }
  const [none, ours, theirs] = [empty, map, pieces].map((all) => middle(all.map((c) => c.work)));
  if (none === undefined || ours === undefined || theirs === undefined) throw new Error("no cost");
  const ratio = ours / theirs;
  const milliseconds = { map: (ours - none) / MANY, pieces: (theirs - none) / MANY };
  process.stdout.write(
    `BACKDROP_COSTS ${JSON.stringify({ ratio, milliseconds, empty, map, pieces })}\n`,
  );
  // First: a frame that is skipped is not work, and a slow map would look cheap.
  const pace = middle(map.map((each) => each.pace));
  expect(pace, "the machine skipped frames: the time is not valid").toBeGreaterThan(59);
  expect(ratio, "the work of a frame: the maps over their pieces").toBeLessThan(LIMIT);
});

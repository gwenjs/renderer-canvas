/** `useBox` of `@gwenjs/renderer-canvas/visual`, read on the pixels of a built game in Chromium. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { BACK, add, call } from "./board.js";
import { colours } from "./screen.js";

const [RED, GREEN, BLUE] = ["#ff0000", "#00ff00", "#0000ff"] as const;

let problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto("http://127.0.0.1:4191/");
  await page.waitForFunction(() => window.boardLab?.back !== undefined);
});
test.afterEach(() => expect(problems).toEqual([]));

test("a box has its size, centred on its actor, and #rgb is the colour CSS gives it", async ({
  page,
}) => {
  await add(page, { at: [100, 50], looks: [{ w: 40, h: 20, color: "#c5a" }] });
  const inside = [
    [100, 50],
    [81, 41],
    [118, 58],
  ] as const;
  const outside = [
    [78, 50],
    [121, 50],
    [100, 38],
    [100, 61],
  ] as const;
  expect(await colours(page, inside)).toEqual(["#cc55aa", "#cc55aa", "#cc55aa"]);
  expect(await colours(page, outside)).toEqual([BACK, BACK, BACK, BACK]);
});

test("the anchor is the point of the box put on the actor", async ({ page }) => {
  await add(page, { looks: [{ w: 40, h: 20, color: GREEN, anchor: [0.5, 1] }] });
  await add(page, { at: [100, 0], looks: [{ w: 40, h: 20, color: BLUE, anchor: [0, 0] }] });
  const at = [
    [0, -18],
    [0, 2],
    [102, 2],
    [138, 18],
    [98, 2],
    [102, -2],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, BACK, BLUE, BLUE, BACK, BACK]);
});

test("a box turns and scales with its actor, about the anchor", async ({ page }) => {
  await add(page, { turn: Math.PI / 2, looks: [{ w: 60, h: 10, color: GREEN, anchor: [0, 0.5] }] });
  await add(page, {
    at: [100, 0],
    scale: [-2, 3],
    looks: [{ w: 20, h: 10, color: BLUE, anchor: [0, 0.5] }],
  });
  // A quarter turn goes from x to y, which is down. The mirrored box goes to the left, twice as wide.
  const at = [
    [0, 55],
    [0, -5],
    [20, 0],
    [65, 0],
    [80, 13],
    [105, 0],
    [80, 18],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, BACK, BACK, BLUE, BLUE, BACK, BACK]);
});

test("a higher order is in front, and 0.5 goes between 0 and 1", async ({ page }) => {
  await add(page, { looks: [{ w: 20, h: 20, color: RED, order: 1 }] });
  await add(page, { looks: [{ w: 60, h: 60, color: GREEN }] });
  await add(page, { looks: [{ w: 40, h: 40, color: BLUE, order: 0.5 }] });
  await add(page, { looks: [{ w: 80, h: 80, color: "#fff", order: -1 }] });
  const at = [
    [0, 0],
    [15, 0],
    [25, 0],
    [35, 0],
  ] as const;
  expect(await colours(page, at)).toEqual([RED, BLUE, GREEN, "#ffffff"]);
});

test("for equal orders the box made last is in front, not the one whose order was set last", async ({
  page,
}) => {
  const first = await add(page, { looks: [{ w: 40, h: 40, color: RED, order: 3 }] });
  await add(page, { looks: [{ w: 20, h: 20, color: GREEN }] });
  expect(await colours(page, [[0, 0]])).toEqual([RED]);
  await call(page, "change", first, 0, { order: 0 });
  expect(
    await colours(page, [
      [0, 0],
      [15, 0],
    ]),
  ).toEqual([GREEN, RED]);
});

test("opacity mixes with what is behind, as CSS does", async ({ page }) => {
  await add(page, {
    looks: [
      { w: 40, h: 40, color: RED },
      { w: 40, h: 40, color: "#000", opacity: 0.5 },
    ],
  });
  const [mixed = ""] = await colours(page, [[0, 0]]);
  expect(["#7f0000", "#800000"]).toContain(mixed);
});

test("set changes the fields it is given and keeps the others", async ({ page }) => {
  const id = await add(page, { looks: [{ w: 40, h: 20, color: RED, anchor: [0, 0] }] });
  const at = [
    [2, 2],
    [38, 18],
    [2, 38],
  ] as const;
  await call(page, "change", id, 0, { h: 40, color: BLUE });
  expect(await colours(page, at)).toEqual([BLUE, BLUE, BLUE]);
  await call(page, "change", id, 0, { visible: false });
  expect(await colours(page, at)).toEqual([BACK, BACK, BACK]);
  await call(page, "change", id, 0, { visible: true });
  expect(await colours(page, at)).toEqual([BLUE, BLUE, BLUE]);
});

test("the box of an actor with no transform is at (0, 0), straight, at scale 1", async ({
  page,
}) => {
  await add(page, {
    at: [200, 100],
    turn: 1,
    scale: [2, 2],
    looks: [{ w: 10, h: 10, color: RED }],
  });
  await add(page, { at: null, looks: [{ w: 40, h: 20, color: GREEN }] });
  const at = [
    [0, 0],
    [18, 8],
    [-18, -8],
    [0, 12],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, GREEN, GREEN, BACK]);
});

test("round draws the ellipse of the box", async ({ page }) => {
  await add(page, { looks: [{ w: 80, h: 40, color: GREEN, round: true }] });
  const at = [
    [0, 0],
    [37, 0],
    [0, 17],
    [36, 16],
    [-36, -16],
    [30, 15],
  ] as const;
  const ellipse = [GREEN, GREEN, GREEN, BACK, BACK, BACK];
  expect(await colours(page, at)).toEqual(ellipse);
  // A side under zero mirrors the box about its anchor.
  await add(page, { at: [0, 100], looks: [{ w: -80, h: 40, color: GREEN, round: true }] });
  expect(
    await colours(
      page,
      at.map(([x, y]) => [x, y + 100] as const),
    ),
  ).toEqual(ellipse);
});

test("nothing is drawn while the scene of the actor sleeps, and it comes back", async ({
  page,
}) => {
  await add(page, { looks: [{ w: 40, h: 40, color: GREEN }] });
  await call(page, "push", "cave");
  expect(await colours(page, [[0, 0]])).toEqual([BACK]);
  await call(page, "back");
  expect(await colours(page, [[0, 0]])).toEqual([GREEN]);
});

test("nothing is drawn while an actor with no transform waits in its pool, and it comes back", async ({
  page,
}) => {
  const props = { at: null, looks: [{ w: 40, h: 40, color: GREEN }] } as const;
  const id = await call(page, "take", props);
  expect(await colours(page, [[0, 0]])).toEqual([GREEN]);
  await call(page, "release", id);
  expect(await colours(page, [[0, 0]])).toEqual([BACK]);
  await call(page, "take", props);
  expect(await colours(page, [[0, 0]])).toEqual([GREEN]);
});

test("an actor given back to its pool under a modal is not drawn, and is drawn again when it is taken", async ({
  page,
}) => {
  const props = { at: null, looks: [{ w: 40, h: 40, color: GREEN }] } as const;
  const id = await call(page, "take", props);
  await add(page, { at: [100, 0], looks: [{ w: 40, h: 40, color: BLUE }] });
  await call(page, "push", "menu");
  expect(
    await colours(page, [
      [0, 0],
      [100, 0],
    ]),
  ).toEqual([GREEN, BLUE]);
  await call(page, "release", id);
  expect(
    await colours(page, [
      [0, 0],
      [100, 0],
    ]),
  ).toEqual([BACK, BLUE]);
  await call(page, "retake", props);
  expect(await colours(page, [[0, 0]])).toEqual([GREEN]);
});

/** A paused actor, and one that goes on beside it. */
const PAIR = [
  [0, 0],
  [100, 0],
] as const;
async function pair(page: Page): Promise<number> {
  const id = await add(page, { looks: [{ w: 40, h: 40, color: GREEN }] });
  await add(page, { at: [100, 0], looks: [{ w: 40, h: 40, color: BLUE }] });
  expect(await colours(page, PAIR)).toEqual([GREEN, BLUE]);
  return id;
}

test("a paused actor stays hidden under a menu, and is drawn once it goes on, before the menu closes", async ({
  page,
}) => {
  const id = await pair(page);
  await call(page, "pause", id);
  expect(await colours(page, PAIR), "paused").toEqual([BACK, BLUE]);
  await call(page, "push", "menu");
  expect(await colours(page, PAIR), "paused, under the menu").toEqual([BACK, BLUE]);
  await call(page, "resume", id);
  expect(await colours(page, PAIR), "under the menu").toEqual([GREEN, BLUE]);
  await call(page, "back");
  expect(await colours(page, PAIR), "the menu is closed").toEqual([GREEN, BLUE]);
});

test("an actor paused before a menu or under it is not drawn when the menu closes", async ({
  page,
}) => {
  const id = await pair(page);
  await call(page, "pause", id);
  await call(page, "push", "menu");
  await call(page, "back");
  expect(await colours(page, PAIR), "paused before").toEqual([BACK, BLUE]);
  await call(page, "resume", id);
  expect(await colours(page, PAIR), "it goes on").toEqual([GREEN, BLUE]);
  await call(page, "push", "menu");
  await call(page, "pause", id);
  expect(await colours(page, PAIR), "paused under the menu").toEqual([BACK, BLUE]);
  await call(page, "back");
  expect(await colours(page, PAIR), "then the menu is closed").toEqual([BACK, BLUE]);
  await call(page, "resume", id);
  expect(await colours(page, PAIR), "it goes on again").toEqual([GREEN, BLUE]);
});

test("the boxes of an actor leave with it", async ({ page }) => {
  const looks = [
    { w: 40, h: 40, color: GREEN },
    { w: 20, h: 20, color: RED, order: 1 },
  ] as const;
  const at = [
    [0, 0],
    [100, 0],
    [115, 0],
  ] as const;
  const first = await add(page, { looks });
  await add(page, { at: [100, 0], looks });
  expect(await colours(page, at)).toEqual([RED, RED, GREEN]);
  await call(page, "remove", first);
  expect(await colours(page, at)).toEqual([BACK, RED, GREEN]);
});

test("an opacity outside of 0 to 1 is 0 or 1, NaN is 1, and never that of the look before", async ({
  page,
}) => {
  await add(page, {
    looks: [
      { w: 40, h: 40, color: GREEN, opacity: 1.5 },
      { w: 20, h: 20, color: RED, opacity: -1 },
    ],
  });
  await add(page, { at: [100, 0], looks: [{ w: 20, h: 20, color: BLUE, opacity: 0.5 }] });
  await add(page, { at: [100, 0], looks: [{ w: 20, h: 20, color: BLUE, opacity: 2 }] });
  await add(page, { at: [200, 0], looks: [{ w: 20, h: 20, color: BLUE, opacity: 0.5 }] });
  await add(page, { at: [200, 0], looks: [{ w: 20, h: 20, color: RED, opacity: Number.NaN }] });
  expect(
    await colours(page, [
      [0, 0],
      [100, 0],
      [200, 0],
    ]),
  ).toEqual([GREEN, BLUE, RED]);
});

test("an actor whose place, turn or scale is NaN is not drawn, and never at the place of the actor before", async ({
  page,
}) => {
  await add(page, { at: [100, 0], looks: [{ w: 20, h: 20, color: GREEN }] });
  const looks = [{ w: 20, h: 20, color: RED }] as const;
  await add(page, { at: [Number.NaN, 0], looks });
  await add(page, { turn: Number.NaN, looks });
  await add(page, { scale: [Number.NaN, 1], looks });
  await add(page, { scale: [1, Number.NaN], looks });
  expect(
    await colours(page, [
      [100, 0],
      [0, 0],
    ]),
  ).toEqual([GREEN, BACK]);
});

test("a camera whose place, zoom or turn is NaN shows nothing, not a box in the corner, and the next one shows the game", async ({
  page,
}) => {
  await add(page, { looks: [{ w: 40, h: 40, color: RED }] });
  const at = [
    [-635, -355],
    [0, 0],
  ] as const;
  for (const [x, zoom, turn] of [
    [Number.NaN, 1, 0],
    [0, Number.NaN, 0],
    [0, 1, Number.NaN],
  ] as const) {
    await call(page, "look", x, zoom, turn);
    expect(await colours(page, at), `${[x, zoom, turn]}`).toEqual([BACK, BACK]);
  }
  await call(page, "look", 0);
  expect(await colours(page, at)).toEqual([BACK, RED]);
});

test("a new actor is never drawn before it has a place", async ({ page }) => {
  // A picture of the page comes too late: read the middle of the canvas at the end of each frame.
  const seen = page.evaluate(async () => {
    const context = document.querySelector("canvas")?.getContext("2d");
    const alphas: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      await new Promise((done) => requestAnimationFrame(done));
      alphas.push(context?.getImageData(640, 360, 1, 1).data[3] ?? -1);
    }
    return alphas;
  });
  await page.evaluate(async () => {
    for (let i = 0; i < 5; i += 1)
      await window.boardLab?.add?.({ at: [200, 0], looks: [{ w: 20, h: 20, color: "#0f0" }] });
  });
  expect(new Set(await seen)).toEqual(new Set([0]));
  expect(await colours(page, [[200, 0]])).toEqual([GREEN]);
});

test("a perspective camera is not one for the boxes: (0, 0) stays in the middle at zoom 1", async ({
  page,
}) => {
  await call(page, "deep");
  await add(page, { at: [0, 50], looks: [{ w: 40, h: 20, color: GREEN }] });
  const at = [
    [0, 50],
    [19, 59],
    [22, 50],
    [0, -50],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, GREEN, BACK, BACK]);
});

test("with no camera, (0, 0) is the middle of the screen at zoom 1, and a camera of the game takes over", async ({
  page,
}) => {
  await add(page, { at: [100, 50], looks: [{ w: 40, h: 20, color: GREEN }] });
  const at = [
    [100, 50],
    [119, 59],
    [100, 62],
    [0, 100],
    [38, 118],
    [0, 122],
    [-100, 0],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, GREEN, BACK, BACK, BACK, BACK, BACK]);
  await call(page, "look", 100, 2);
  expect(await colours(page, at)).toEqual([BACK, BACK, BACK, GREEN, GREEN, BACK, BACK]);
  // A quarter turn of the camera, from x to y: the world turns the other way.
  await call(page, "look", 100, 2, Math.PI / 2);
  expect(await colours(page, [[100, 0], [100, 38], [82, 0], [78, 0], ...at.slice(3, 4)])).toEqual([
    GREEN,
    GREEN,
    GREEN,
    BACK,
    BACK,
  ]);
  await call(page, "look", null);
  expect(await colours(page, at)).toEqual([GREEN, GREEN, BACK, BACK, BACK, BACK, BACK]);
});

test("each viewport is drawn with its camera, or from (0, 0), and never over the other one", async ({
  page,
}) => {
  await call(page, "split");
  await add(page, { looks: [{ w: 40, h: 20, color: GREEN }] });
  await add(page, { at: [320, 0], looks: [{ w: 100, h: 20, color: BLUE, order: 1 }] });
  // The blue box is cut by the middle of the screen, which is the side of the two viewports.
  const at = [
    [-320, 0],
    [-10, 0],
    [10, 0],
    [320, 0],
    [338, 8],
    [320, 12],
  ] as const;
  expect(await colours(page, at)).toEqual([GREEN, BLUE, BACK, GREEN, GREEN, BACK]);
  // A camera for the left one, 320 to the right: the right one still has none.
  await call(page, "look", 320);
  expect(await colours(page, at)).toEqual([BLUE, BACK, BACK, GREEN, GREEN, BACK]);
});

test.describe("at density 2", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 401, height: 301 } });

  test("a box has the same size in CSS pixels, and a sharp side", async ({ page }) => {
    await add(page, { at: [0.5, 0.5], looks: [{ w: 21, h: 11, color: GREEN, anchor: [0, 0] }] });
    // 401 is 802 pixels: the middle is on a pixel, and half a unit is one pixel.
    const at = [
      [0.25, 5],
      [0.75, 5],
      [21.25, 5],
      [21.75, 5],
      [5, 0.25],
      [5, 0.75],
      [5, 11.25],
      [5, 11.75],
    ] as const;
    expect(await colours(page, at)).toEqual([BACK, GREEN, GREEN, BACK, BACK, GREEN, GREEN, BACK]);
  });

  test("a camera and two viewports keep that size", async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 300 });
    await call(page, "split");
    await call(page, "look", 50, 2);
    await add(page, { at: [50, 0], looks: [{ w: 21, h: 11, color: GREEN, anchor: [0, 0] }] });
    // The left one has a camera at (50, 0) and zoom 2, the right one has none.
    const at = [
      [-100.25, 5],
      [-99.75, 0.25],
      [-58.25, 21.75],
      [-57.75, 5],
      [-90, 22.25],
      [149.75, 5],
      [150.25, 0.25],
      [170.75, 10.75],
      [171.25, 5],
    ] as const;
    const expected = [BACK, GREEN, GREEN, BACK, BACK, BACK, GREEN, GREEN, BACK];
    expect(await colours(page, at)).toEqual(expected);
  });
});

test.describe("at density 1.5", () => {
  test.use({ deviceScaleFactor: 1.5, viewport: { width: 1000, height: 300 } });

  test("three viewports side by side paint each pixel once", async ({ page }) => {
    await call(page, "split", 3);
    await add(page, { looks: [{ w: 2000, h: 100, color: GREEN, opacity: 0.5 }] });
    const row = Array.from({ length: 1500 }, (_, i) => [(i + 0.5) / 1.5 - 500, 0] as const);
    expect(new Set(await colours(page, row))).toEqual(new Set(["#109010"]));
  });
});

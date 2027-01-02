/** A camera that turns, and the pictures of `useScenery`, in a built game. */
import { expect, test } from "../support/browsers.js";
import {
  BLOCK,
  COLOURS,
  COVERS,
  DATA,
  SIDE,
  add,
  art,
  call,
  count,
  extent,
  pixelsAt,
  start,
  sweep,
} from "./backdrop-game.js";
import { tellState } from "./backdrop-state.js";

test.use({ baseURL: "http://127.0.0.1:4198", viewport: { width: 400, height: 300 } });
test.afterEach(tellState);

for (const [name, angle, density] of [
  ["hard", 0.02, 1],
  ["hard", 0.5, 2],
  ["hard", -2, 1.5],
  ["smooth", Math.PI / 4, 1],
  ["smooth", 0.5, 1.5],
  ["hills", Math.PI / 4, 2],
  ["dots", -2, 1],
] as const) {
  test.describe(`turned by ${angle.toFixed(2)}, at density ${density}`, () => {
    test.use({ deviceScaleFactor: density });
    test(`${name} tiles or pictures show no background and no neighbour tile of the picture`, async ({
      page,
    }) => {
      await start(page);
      await add(page, COVERS[name]);
      expect(await sweep(page, false, angle)).toEqual([]);
    });
  });
}

test("half clear tiles that are turned have no darker line where two chunks meet", async ({
  page,
}) => {
  await start(page);
  await add(page, COVERS.glass);
  expect(await sweep(page, true, 0.5)).toEqual([]);
});

for (const density of [1, 1.5, 2]) {
  test.describe(`at density ${density}`, () => {
    test.use({ deviceScaleFactor: density });
    for (const name of ["hills", "dots"] as const) {
      test(`scenery that repeats, ${name}, has no gap between its copies`, async ({ page }) => {
        await start(page);
        await add(page, COVERS[name]);
        expect(await sweep(page, false)).toEqual([]);
      });
    }
  });
}

for (const [turn, zoom, size, density] of [
  [0.4, 1, [400, 300], 1],
  [-2.5, 1.5, [400, 300], 2],
  // The screen where the canvas of a camera that turns is the largest: 4406 pixels for its two sides.
  [Math.PI / 4, 3, [1920, 1080], 2],
] as const) {
  test.describe(`turned by ${turn.toFixed(2)}, ${size.join(" by ")} at density ${density}`, () => {
    test.use({ deviceScaleFactor: density, viewport: { width: size[0], height: size[1] } });
    test("each tile of the map is at the place where the camera sees it", async ({ page }) => {
      await count(page);
      await start(page);
      await add(page, { maps: [{ ...BLOCK, grid: DATA, at: [-320, -240] }] });
      const [x, y] = [30, -20];
      await call(page, "look", [x, y, zoom, turn]);
      const [cos, sin] = [Math.cos(-turn) * zoom, Math.sin(-turn) * zoom];
      const cells = Array.from(DATA.tiles, (tile, at) => {
        const across = (at % 40) * SIDE + SIDE / 2 - 320 - x;
        const down = Math.floor(at / 40) * SIDE + SIDE / 2 - 240 - y;
        const place = [
          (size[0] / 2 + across * cos - down * sin) * density,
          (size[1] / 2 + across * sin + down * cos) * density,
        ] as const;
        return { place, colour: (COLOURS[tile - 1] ?? [0, 0, 0, 0]).join() };
      }).filter(
        ({ place: [left, top] }) =>
          left > 0 && left < size[0] * density && top > 0 && top < size[1] * density,
      );
      expect(cells.length).toBeGreaterThan(50);
      const places = cells.map(({ place }) => place);
      expect(await pixelsAt(page, places)).toEqual(cells.map(({ colour }) => colour));
      // Safari on iOS refused a canvas of more pixels, and said nothing.
      const sides = await page.evaluate(() =>
        (window.backdropChunks ?? []).map(({ width, height }) => width * height),
      );
      expect(Math.max(...sides)).toBeLessThanOrEqual(4096 * 4096);
      if (size[0] === 1920) expect(Math.max(...sides)).toBe(4096 * 4096);
    });
  });
}

test("scenery repeats on its axis alone, on both sides, and with no `repeat` it is one picture", async ({
  page,
}) => {
  await start(page);
  const look = { image: art("halves.png"), pixelated: true, at: [-10, -20] } as const;
  const [green, blue, none] = ["0,255,0,255", "0,0,255,255", "0,0,0,0"];
  const points = [30, 80, 130, 180, 200, 250, 300, 350].map((x) => [x, 150] as const);
  const one = await add(page, { scenery: [look] });
  // The picture goes from 190 to 290.
  expect(await pixelsAt(page, points)).toEqual([none, none, none, none, green, blue, none, none]);
  await call(page, "remove", one);
  const across = await add(page, { scenery: [{ ...look, repeat: "x" }] });
  const copies = points.map(([x]) => ((x - 190 + 1000) % 100 < 50 ? green : blue));
  expect(await pixelsAt(page, points)).toEqual(copies);
  expect(await extent(page)).toEqual([0, 130, 400, 40]);
  await call(page, "remove", across);
  await add(page, { scenery: [{ ...look, repeat: "y" }] });
  expect(await extent(page)).toEqual([190, 0, 100, 300]);
});

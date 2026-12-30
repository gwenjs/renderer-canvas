/** The pixels of a viewport are those that gwen gives, with a camera and without one. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { add, call } from "./board.js";

test.use({ baseURL: "http://127.0.0.1:4191" });

/** The opacity and the colour of each pixel of a line of the canvas, from its first side to its last one. */
const lineOf = (page: Page, down: boolean): Promise<string[]> =>
  page.locator("canvas").evaluate((canvas: HTMLCanvasElement, asked) => {
    const { width, height } = canvas;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("no context");
    const { data } = asked
      ? context.getImageData(width >> 3, 0, 1, height)
      : context.getImageData(0, height >> 3, width, 1);
    return Array.from({ length: data.length / 4 }, (_, i) =>
      data.slice(i * 4, i * 4 + 4).join(" "),
    );
  }, down);

/** The pixels where no viewport draws, and those where two do: the boxes let half of the light through. */
const wrongIn = (line: readonly string[]): string[] =>
  line.flatMap((pixel, i) => {
    const opacity = Number(pixel.split(" ")[3]);
    // One box gives 128, two give 191. At the middle of a viewport, two boxes share a pixel: 112 or more.
    if (opacity < 100) return [`${i} of ${line.length} is empty`];
    return opacity > 150 ? [`${i} of ${line.length} is drawn twice`] : [];
  });

for (const density of [1, 1.25, 1.5, 2]) {
  test.describe(`at density ${density}`, () => {
    test.use({ deviceScaleFactor: density });

    for (const down of [false, true]) {
      test(`two viewports, one ${down ? "over" : "beside"} the other, paint each pixel once, the same ones with a camera and without`, async ({
        page,
      }) => {
        await page.goto("/");
        await page.waitForFunction(() => window.boardLab?.stop !== undefined);
        // Two boxes that meet at (0, 0): each viewport shows its middle, so its two sides are known.
        const look = { w: 4000, h: 4000, opacity: 0.5 };
        const side = 2000;
        await add(page, {
          at: down ? [0, -side] : [-side, 0],
          looks: [{ ...look, color: "#00ff00" }],
        });
        await add(page, {
          at: down ? [0, side] : [side, 0],
          looks: [{ ...look, color: "#0000ff" }],
        });
        const seen: string[] = [];
        for (const size of [401, 402, 403, 1004]) {
          await page.setViewportSize(
            down ? { width: 300, height: size } : { width: size, height: 300 },
          );
          for (const at of [0.5, 0.8, 0.3]) {
            await call(page, "look", null);
            await call(page, "cut", at, down);
            const alone = await lineOf(page, down);
            await call(page, "film");
            const filmed = await lineOf(page, down);
            const name = `${size} cut at ${at}`;
            seen.push(...wrongIn(alone).map((one) => `${name}: ${one}`));
            seen.push(...wrongIn(filmed).map((one) => `${name}, with a camera: ${one}`));
            const other = alone.filter((pixel, i) => pixel !== filmed[i]).length;
            if (other > 0) seen.push(`${name}: ${other} pixels are not the ones of a camera`);
          }
        }
        expect(seen).toEqual([]);
      });
    }
  });
}

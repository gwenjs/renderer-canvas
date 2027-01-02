/** What `#gwen/backdrop` brings to a built game: a level for the physics too, and nothing when it is not used. */
import { expect, test } from "../support/browsers.js";
import type { Page } from "@playwright/test";
import { FILES } from "./backdrop-game.js";

test.use({ viewport: { width: 400, height: 300 } });

declare global {
  interface Window {
    /** `app-level`: a box of the physics is at this point of the world. */
    isSolid?: (x: number, y: number) => boolean;
  }
}

test("the boxes that the physics makes of a level cover its drawn tiles, and nothing else", async ({
  page,
}) => {
  await page.route("**/art/plain.png", (route) =>
    route.fulfill({ contentType: "image/png", body: FILES["plain.png"] ?? "" }),
  );
  await page.goto("http://127.0.0.1:4199/");
  const canvas = page.locator("canvas");
  /** The pixels drawn, those in a box, and those in one of the two alone. */
  const compare = () =>
    canvas.evaluate(({ width, height }: HTMLCanvasElement) => {
      const shown = document.querySelector("canvas");
      const copy = new OffscreenCanvas(width, height).getContext("2d");
      if (!copy || !shown || !window.isSolid) return undefined;
      copy.drawImage(shown, 0, 0);
      const { data } = copy.getImageData(0, 0, width, height);
      const seen = { drawn: 0, solid: 0, alone: 0 };
      for (let at = 0; at < width * height; at += 1) {
        const drawn = data[at * 4 + 3] === 255;
        // With no camera, (0, 0) is the middle of the screen.
        const [x, y] = [(at % width) + 0.5 - width / 2, Math.floor(at / width) + 0.5 - height / 2];
        const solid = window.isSolid(x, y);
        seen.drawn += Number(drawn);
        seen.solid += Number(solid);
        seen.alone += Number(drawn !== solid);
      }
      return seen;
    });
  // 345 tiles of 16 by 16: one of five is a hole.
  await expect.poll(compare).toEqual({ drawn: 88_320, solid: 88_320, alone: 0 });
});

/** The scripts of a page, once its game is there. */
async function scriptsOf(page: Page, port: number): Promise<string> {
  const scripts: Promise<string>[] = [];
  page.on("response", (response) => {
    if (response.request().resourceType() === "script") scripts.push(response.text());
  });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.locator("canvas").waitFor();
  return (await Promise.all(scripts)).join("\n");
}

test("a game that draws no backdrop has nothing of the code that draws them", async ({
  browser,
}) => {
  /** What only the painter holds. */
  const words = ["chunksOf", "copiesOf", "The browser gives no canvas for"];
  const found = async (port: number) => {
    const page = await browser.newPage();
    const code = await scriptsOf(page, port);
    await page.close();
    return words.filter((word) => code.includes(word));
  };
  expect(await found(4198), "the game of the maps").toEqual(words);
  expect(await found(4191), "the board of boxes and pictures").toEqual([]);
});

/** What Chromium shows of `useHudText`, in a built game that covers its screen with a picture. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { frames, picture } from "./screen.js";

const VIEWPORT = { width: 800, height: 600 };
const SKY = 0x224466;

const box = async (page: Page, name: string) => {
  const found = await page.locator(`[data-gwen-hud="${name}"]`).boundingBox();
  if (found === null) throw new Error(`${name} has no box`);
  return found;
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(VIEWPORT);
  await page.goto("http://127.0.0.1:4195/");
  await expect(page.locator("[data-gwen-hud]"), "the texts of the game").toHaveCount(6);
});

test("the texts are in the corners, the first on top, and an empty one takes no place", async ({
  page,
}) => {
  const [score, lives, time] = [
    await box(page, "score"),
    await box(page, "lives"),
    await box(page, "time"),
  ];
  expect([score.x, score.y]).toEqual([16, 12]);
  expect([lives.x, lives.y]).toEqual([16, score.y + score.height]);
  expect([time.x + time.width, time.y]).toEqual([VIEWPORT.width - 16, 12]);
});

test("a text shows as it is written: its spaces, its lines, and no other line", async ({
  page,
}) => {
  const [score, lives] = [await box(page, "score"), await box(page, "lives")];
  expect(lives.height).toBe(2 * score.height);
  const wide = (name: string) =>
    page.locator(`[data-gwen-hud="${name}"]`).evaluate((text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      return range.getBoundingClientRect().width;
    });
  // Letters of one width: `SCORE   12` has 10 of them, `<b>x</b>` has 8.
  expect((await wide("score")) / (await wide("lives"))).toBeCloseTo(10 / 8, 2);
  await page.setViewportSize({ width: 60, height: 400 });
  expect((await box(page, "score")).height).toBe(score.height);
});

test("the letters are 22px, of one width, white with a black edge, and end at the right in a right corner", async ({
  page,
}) => {
  const letters = await page.locator("[data-gwen-hud]").evaluateAll((texts) =>
    texts
      .filter((text) => text.textContent !== "")
      .map((text) => {
        const { fontFamily, fontSize, color, textShadow } = getComputedStyle(text);
        const range = document.createRange();
        range.selectNodeContents(text);
        const { left, right } = range.getBoundingClientRect();
        const side = text.matches('[data-gwen-hud="time"], [data-gwen-hud="lap"]') ? right : left;
        return [side, fontFamily, fontSize, color, textShadow];
      }),
  );
  const edge = ["1px 1px 0px", "-1px -1px 0px", "1px -1px 0px", "-1px 1px 0px", "0px 0px 3px"];
  const black = edge.map((at) => `rgb(0, 0, 0) ${at}`).join(", ");
  const style = ["monospace", "22px", "rgb(255, 255, 255)", black];
  const end = VIEWPORT.width - 16;
  expect(letters).toEqual([16, 16, end, end].map((side) => [side, ...style]));
});

test("the texts are in front of the pictures: light letters with a dark edge", async ({ page }) => {
  await frames(page);
  const { x, y, width, height } = await box(page, "score");
  const seen = await picture(page);
  let [light, dark, sky] = [0, 0, 0];
  for (let down = Math.ceil(y); down < y + height; down += 1) {
    // The box of a text is as wide as its corner: the letters are at its left.
    for (let across = Math.ceil(x); across < x + Math.min(width, 130); across += 1) {
      const colour = seen.pixels[down * seen.width + across] ?? 0;
      const sum = (colour >> 16) + ((colour >> 8) & 255) + (colour & 255);
      if (sum > 3 * 200) light += 1;
      if (sum < 3 * 30) dark += 1;
      if (colour === SKY) sky += 1;
    }
  }
  expect(sky).toBeGreaterThan(0);
  expect(light).toBeGreaterThan(100);
  expect(dark).toBeGreaterThan(100);
});

test("a screen reader finds the texts that show, in their order, and no other", async ({
  page,
}) => {
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send("Accessibility.getFullAXTree");
  const read = nodes
    .filter(({ ignored, role }) => !ignored && role?.value === "StaticText")
    .map(({ name }) => String(name?.value).replace(/\s+/g, " ").trim());
  expect(read).toEqual(["SCORE 12", "LIVES 3 <b>x</b>", "TIME 99", "2/3"]);
});

test("one simple rule of the game wins, before or after the style of the package", async ({
  page,
}) => {
  const colour = (where: "first" | "last") =>
    page.evaluate((place) => {
      const sheet = document.createElement("style");
      sheet.textContent = '[data-gwen-hud="score"] { color: red }';
      if (place === "first") document.head.prepend(sheet);
      else document.documentElement.append(sheet);
      const colours = ["score", "lives"].map((name) => {
        const text = document.querySelector(`[data-gwen-hud="${name}"]`);
        return text && getComputedStyle(text).color;
      });
      sheet.remove();
      return colours;
    }, where);
  const expected = ["rgb(255, 0, 0)", "rgb(255, 255, 255)"];
  expect([await colour("first"), await colour("last")]).toEqual([expected, expected]);
});

test("a click on a text reaches the canvas under it", async ({ page }) => {
  await page.locator("canvas").evaluate((canvas) => {
    canvas.addEventListener("click", () => (document.title = "clicked"));
  });
  const { x, y, height } = await box(page, "score");
  await page.mouse.click(x + 20, y + height / 2);
  expect(await page.title()).toBe("clicked");
});

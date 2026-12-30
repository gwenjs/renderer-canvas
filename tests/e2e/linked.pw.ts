/** A game on the development server of Vite, with gwen(): the package is installed, not linked. */
import { expect, test } from "@playwright/test";
import { colours } from "./screen.js";

test("in development, the look and the plugin are of one copy of the package: a box is drawn", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.goto("http://127.0.0.1:4194/");
  const at = [
    [100, 50],
    [119, 59],
    [122, 50],
  ] as const;
  await expect.poll(() => colours(page, at)).toEqual(["#cc55aa", "#cc55aa", "#202020"]);
  await expect(page.locator("canvas")).toHaveCount(1);
  expect(problems).toEqual([]);
});

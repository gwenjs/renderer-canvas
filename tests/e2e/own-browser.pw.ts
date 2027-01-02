/** The browser of a test, as `tests/support/browsers.ts` gives it. */
import { expect, test } from "../support/browsers.js";

test("in WebKit, each page has a browser of its own, which ends with the page", async ({
  browser,
  browserName,
  page,
}) => {
  test.skip(browserName !== "webkit", "the other browsers keep one for all their pages");
  const other = await browser.newPage();
  const [first, second] = [page.context().browser(), other.context().browser()];
  expect(second).not.toBe(first);
  const ended = new Promise<void>((done) => second?.once("disconnected", () => done()));
  await other.close();
  await ended;
  expect(second?.isConnected()).toBe(false);
  // The one of this test still draws.
  expect(await page.evaluate(() => 1 + 1)).toBe(2);
});

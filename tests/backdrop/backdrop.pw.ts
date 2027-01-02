import { expect, test } from "../support/browsers.js";
import { checkBackdrop, DRAWING_VIEWPORT } from "@gwenjs/plugin-conformance/backdrop";

for (const density of [1, 2]) {
  test.describe(`density ${density}`, () => {
    test.use({ viewport: DRAWING_VIEWPORT, deviceScaleFactor: density });

    test("the renderer draws the map, its gaps and a camera that turns", async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto("/");
      // The suite asks for it.
      await page.addStyleTag({ content: "html { background: #000 }" });
      expect(await checkBackdrop(page, { density })).toEqual([]);
    });
  });
}

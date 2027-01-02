/** The `test` of the suites that play in WebKit. */
import { test as base } from "@playwright/test";
import type { Browser, BrowserContextOptions } from "@playwright/test";

export { expect } from "@playwright/test";

/**
 * In WebKit, each page has a browser of its own. On the machines of the CI, the graphics card is a virtual one, and it
 * hangs in nearly each browser that opens a page after it closed another. At times macOS then refuses each drawing of
 * that browser until it ends: a plain canvas with no gwen stays empty too, and no event tells it. Three pages in one
 * browser: 1212 hangs and 15 red runs of 120. One page: 1 hang, and no red run of 120 (renderer-canvas#56).
 */
export const test = base.extend<object, { browser: Browser }>({
  browser: [
    async ({ browser, browserName }, use) => {
      if (browserName !== "webkit" || process.env.ONE_FOR_ALL) return use(browser);
      const own = new Set<Browser>();
      const { newContext: shared } = browser;
      // `newPage` and the `page` of a test call it too.
      const newContext = async (options?: BrowserContextOptions) => {
        const one = await browser.browserType().launch();
        own.add(one);
        const context = await one.newContext(options);
        context.once("close", () => void one.close());
        return context;
      };
      await use(Object.assign(browser, { newContext }));
      Object.assign(browser, { newContext: shared });
      await Promise.all(Array.from(own, (one) => one.close()));
    },
    { scope: "worker" },
  ],
});

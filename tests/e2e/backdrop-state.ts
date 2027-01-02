/** The study: `study/page.js` looks at the page from its start, and this prints what it saw. */
import path from "node:path";
import type { Page, TestInfo } from "@playwright/test";

const script = path.resolve(import.meta.dirname, "../../study/page.js");

/** Looks at the page from its start. */
export async function watch(page: Page): Promise<void> {
  if (process.env.NO_WEBGL) await page.addInitScript("window.studyNoWebgl = true");
  await page.addInitScript({ path: script });
}

/** The state at the first wrong picture, or after a green test. */
export async function tell(page: Page, deep: boolean): Promise<void> {
  const state = await page.evaluate<unknown>(`studyTell(${deep})`);
  process.stdout.write(`STUDY_STATE ${deep ? "RED" : "green"} ${JSON.stringify(state)}\n`);
}

/** For `test.afterEach`. */
export async function tellState({ page }: { page: Page }, info: TestInfo): Promise<void> {
  if (info.status === info.expectedStatus) await tell(page, false);
}

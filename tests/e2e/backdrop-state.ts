/**
 * What a red test of the backdrops leaves in the log: the canvases that are kept, the errors of the game, and what the
 * browser says of its graphics process. A map was empty once on the CI, with no message (gwenjs/gwen#2499).
 */
import type { Page, TestInfo } from "@playwright/test";

declare global {
  interface Window {
    /** The canvases that the page made, and when the browser lost or gave back what they held. */
    backdropState?: { readonly kept: HTMLCanvasElement[]; readonly said: string[] };
  }
}

/** Looks at the page from its start. */
export async function watch(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const { createElement } = Document.prototype;
    const [kept, said]: [HTMLCanvasElement[], string[]] = [[], []];
    window.backdropState = { kept, said };
    const listen = (canvas: HTMLCanvasElement, names: readonly string[]): void => {
      for (const name of names)
        canvas.addEventListener(name, (event) => {
          // Without it, a WebGL canvas is never given back. With it, a 2D canvas is not.
          if (name.startsWith("webgl")) event.preventDefault();
          said.push(`${name} at ${Math.round(performance.now())} ms`);
        });
    };
    // WebKit says nothing on a 2D canvas: this one tells. Not by `createElement`: the tests count what it makes.
    const witness = document.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
    if (witness instanceof HTMLCanvasElement) {
      witness.width = witness.height = 1;
      listen(witness, ["webglcontextlost", "webglcontextrestored"]);
      if (!witness.getContext("webgl")) said.push("no WebGL");
    }
    Object.assign(Document.prototype, {
      createElement(this: Document, ...given: Parameters<typeof createElement>) {
        const element = createElement.apply(this, given);
        if (element instanceof HTMLCanvasElement) {
          if (kept.length === 0) listen(element, ["contextlost", "contextrestored"]);
          kept.push(element);
        }
        return element;
      },
    });
  });
}

/** For `test.afterEach`: nothing when the test is green. */
export async function tellState({ page }: { page: Page }, info: TestInfo): Promise<void> {
  if (info.status === info.expectedStatus) return;
  const state = await page.evaluate(() => {
    const { kept, said } = window.backdropState ?? { kept: [], said: [] };
    // The first is the one of the game.
    const canvases = kept.slice(0, 12).map((canvas) => {
      const { width, height } = canvas;
      if (width === 0) return "given back";
      const copy = new OffscreenCanvas(width, height).getContext("2d");
      if (copy === null) return "no context";
      copy.drawImage(canvas, 0, 0);
      const { data } = copy.getImageData(0, 0, width, height);
      const clear = data.filter((value, at) => at % 4 === 3 && value === 0).length;
      return `${width}x${height}, ${clear} clear pixels`;
    });
    const [errors, now] = [window.backdropLab?.errors?.(), Math.round(performance.now())];
    return { now, said, errors, made: kept.length, canvases, page: document.visibilityState };
  });
  process.stdout.write(`BACKDROP_STATE ${info.title}: ${JSON.stringify(state)}\n`);
}

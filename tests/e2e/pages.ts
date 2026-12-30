/** Opens the games that a page of the developer holds. */
import path from "node:path";
import type { Page } from "@playwright/test";
import { frames } from "./screen.js";

declare global {
  interface Window {
    /** Each picture that the browser showed since the last look: see `watchPictures`. */
    shownPictures?: string[];
  }
}

/**
 * Notes each picture of the page since the game drew a box: the pixels of the canvas, then the opacity of the
 * middle one. A slow computer shows the canvas before the scene has an actor: such a picture is not noted.
 * The note is a task that starts in a frame: it runs after the browser has drawn that frame. An error of the
 * window is noted too: the browser tells one when a `ResizeObserver` cannot finish. For a game of one box.
 */
export async function watchPictures(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const note = (text: string) => (window.shownPictures ??= []).push(text);
    addEventListener("error", ({ message }) => note(message));
    let [drew, boxes] = [false, 0];
    const { fillRect } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillRect = function noted(...rect) {
      drew = true;
      boxes += 1;
      fillRect.apply(this, rect);
    };
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", () => {
      const canvas = document.querySelector("canvas");
      if (canvas === null || !drew) return;
      const { width, height } = canvas;
      const middle = canvas.getContext("2d")?.getImageData(width >> 1, height >> 1, 1, 1);
      // Drawn again after its frame, an actor that moves is at another place.
      note(`${width}x${height} ${middle?.data[3]}${boxes > 1 ? ` drawn ${boxes} times` : ""}`);
      boxes = 0;
    });
    port1.start();
    const next = (): void => {
      port2.postMessage(0);
      requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  });
  return () =>
    page.evaluate(() => {
      const shown = window.shownPictures ?? [];
      window.shownPictures = [];
      return shown;
    });
}

/** Open the game of fixtures/app-empty, or the one of another port, in a page with this CSS, and no other rule. */
export async function openWith(page: Page, css: string, port = 4190): Promise<void> {
  const url = `http://127.0.0.1:${port}/`;
  await page.route(url, async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({
      response,
      body: html.replace(/<style>[^]*<\/style>/, `<style>${css}</style>`),
    });
  });
  await page.goto(url);
  await page.locator("canvas").waitFor({ state: "attached" });
  await frames(page);
}

/** Open the game of fixtures/app-embedded, in the element `#game` of its page. `search`: the end of its address. */
export async function openEmbedded(page: Page, search = ""): Promise<void> {
  // A page that starts its own engine serves the WASM: here, the one of the package.
  const wasm = path.resolve(import.meta.dirname, "../../node_modules/@gwenjs/core/wasm/light");
  await page.route("**/wasm/light/*", (route) =>
    route.fulfill({ path: path.join(wasm, path.basename(route.request().url())) }),
  );
  await page.goto(`http://127.0.0.1:4196/${search}`);
  await page.locator("#game canvas").waitFor({ state: "attached" });
  await frames(page);
}

import { createEngine } from "@gwenjs/core";
import { CanvasRendererPlugin } from "@gwenjs/renderer-canvas";
import {
  BrowserSizeProvider,
  RenderHostPlugin,
  ScreenPlugin,
  StaticSizeProvider,
  useScreen,
} from "@gwenjs/renderer-core";
import { defineScene, onEnter } from "#gwen/scene";

/** Start a second game in `#game`, as a page that puts a game in one of its elements does. */
export const Level = defineScene("level", () => {
  onEnter(async () => {
    const container = document.getElementById("game");
    if (container === null) throw new Error("no #game in the page");
    const engine = await createEngine({ variant: "light", maxEntities: 16 });
    await engine.use(RenderHostPlugin({ container }));
    // `?deep`: the game takes the size of an element of its own, deeper than the canvas.
    const deep = document.createElement("div");
    if (location.search === "?deep") {
      container.innerHTML = '<div style="height: 100%"></div>';
      deep.style.height = "100%";
      container.firstElementChild?.append(deep);
    }
    // `?640x360`: the game has its own size, whatever its element has.
    const [, width, height] = /^\?(\d+)x(\d+)$/.exec(location.search) ?? [];
    const own = { width: Number(width), height: Number(height), dpr: devicePixelRatio };
    const sizeProvider = deep.isConnected ? BrowserSizeProvider(deep) : StaticSizeProvider(own);
    await engine.use(ScreenPlugin(deep.isConnected || width ? { sizeProvider } : {}));
    await engine.use(CanvasRendererPlugin());
    await engine.start();
    // The size that gwen gives to this game, in CSS pixels, for the tests.
    const { pixels } = engine.run(() => useScreen("main"));
    Object.assign(window, { gameSize: () => [pixels.width, pixels.height] });
    window.addEventListener("game:stop", () => void engine.stop(), { once: true });
  });
});

import { createEngine } from "@gwenjs/core";
import { CanvasRendererPlugin } from "@gwenjs/renderer-canvas";
import { RenderHostPlugin, ScreenPlugin, useScreen } from "@gwenjs/renderer-core";
import { defineScene, onEnter } from "#gwen/scene";

/** Start a second game in `#game`, as a page that puts a game in one of its elements does. */
export const Level = defineScene("level", () => {
  onEnter(async () => {
    const container = document.getElementById("game");
    if (container === null) throw new Error("no #game in the page");
    const engine = await createEngine({ variant: "light", maxEntities: 16 });
    await engine.use(RenderHostPlugin({ container }));
    await engine.use(ScreenPlugin());
    await engine.use(CanvasRendererPlugin());
    await engine.start();
    // The size that gwen gives to this game, in CSS pixels, for the tests.
    const { pixels } = engine.run(() => useScreen("main"));
    Object.assign(window, { gameSize: () => [pixels.width, pixels.height] });
    window.addEventListener("game:stop", () => void engine.stop(), { once: true });
  });
});

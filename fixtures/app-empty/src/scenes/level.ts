import { useScreen } from "@gwenjs/renderer-core";
import { defineScene } from "#gwen/scene";

/** Nothing to draw. `gameSize` is the size that gwen gives, in CSS pixels, for the tests. */
export const Level = defineScene("level", () => {
  const { pixels } = useScreen("main");
  Object.assign(window, { gameSize: () => [pixels.width, pixels.height] });
});

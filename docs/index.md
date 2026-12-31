# @gwenjs/renderer-canvas

Draw a 2D game of [GWEN](https://github.com/gwenjs/gwen) on one canvas, with no other library.

Work in progress: nothing is on npm yet. The plan is in [gwenjs/gwen#2056](https://github.com/gwenjs/gwen/issues/2056).

## Install the renderer

List the module in `gwen.config.ts`:

```ts
import { defineConfig } from "@gwenjs/app";
import rendererCanvas from "@gwenjs/renderer-canvas/module";

export default defineConfig({
  mainScene: "level",
  modules: [rendererCanvas({ order: 0 })],
});
```

`order` is the place of the canvas among the layers of the page: a whole number, 0 by default, up to 2147483646. A higher one is in front. Two renderers cannot have the same `order`.

## Draw a box

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { useBox } from "#gwen/visual";

export const Hero = defineActor("Hero", () => {
  const transform = useTransform();
  const body = useBox({ w: 16, h: 24, color: "#c5a", anchor: [0.5, 1] });
  return { transform, hit: () => body.set({ color: "#f00" }) };
});
```

The box follows the actor: its place, its rotation and its scale. y goes down, one unit is one CSS pixel at zoom 1, and `anchor` is the point of the box put on the actor. A higher `order` is in front; for equal orders, the box made last is. With no camera, or with a perspective one, (0, 0) is the middle of the screen. The build links `#gwen/visual` to this package. If another renderer of the game has it too, choose with `contracts: { visual: "@gwenjs/renderer-canvas" }` in the config.

## Draw a picture

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { useImage } from "#gwen/visual";

export const Knight = defineActor("Knight", () => {
  useTransform();
  const image = { kind: "image", key: "hero", url: "/hero.png" } as const;
  const body = useImage({ image, frame: [0, 0, 16, 16], w: 32, pixelated: true });
  return { step: () => body.set({ frame: [16, 0, 16, 16] }) };
});
```

Nothing is drawn before the file is there: `preloadImage` in `onPreload` waits for it. The other fields, and the memory that a `tint` takes, are in [useBox() and useImage()](./api/visual.md).

## Show a text

`useHudText` of `#gwen/hud` fixes a score or a timer in a corner of the screen. Its rules are in [useHudText()](./api/hud.md).

## How fast it is

What the processor works for one frame of a game with 1,000 moving pictures of 32 by 32, in a window of 1280 by 720. Each game has one renderer. Measured with Chromium on an Apple M4 Max, on 30 December 2026:

| | This package | `@gwenjs/renderer-html` |
|---|---|---|
| The processor draws | 2.4 ms | 7.3 ms |
| The graphics card draws | 2.8 ms | 5.6 ms |

It is the work of all the threads of the browser: script, styles, layout, paint and drawing. The frame itself is shorter, because threads work side by side. It does not count the work of the graphics card, and it does not say how many frames a second a real game has. Another machine gives other times and another ratio: the CI measures both renderers again for each change, in one run. One more picture allocates nothing in the memory of JavaScript.

Take this package for a game with many pictures that move. Keep `@gwenjs/renderer-html` for a game with few of them, or when you want to style or inspect each picture as an element of the page.

## The canvas

- The canvas fills the container of the game. It has one pixel for each pixel of the screen, so it is sharp on a dense screen, and it follows a resize. To size or place the game, style its container: a style on `canvas` does not. In a page that you write, an empty `body` needs no CSS: the canvas takes the height that GWEN gives. Another container needs a height: with none, a game that takes the size of its container is not seen.
- A `body` with a text or a padding, and no height, gives its small height to the canvas, so the picture is squashed: write `html, body { height: 100%; margin: 0 }`, or put the game in an element of its own.
- A game with its own size, from a `screenSizeProvider`, is stretched to its container. Give this container a width and a height in the ratio of the game: without them, the picture is distorted. `@gwenjs/input` gives the pointer in pixels of the page, so in a stretched game it is not at the same place as in the picture. A container that closes to a height of 0 lets such a game out: write `overflow: hidden` on it.
- On a screen whose density is not a whole number, such as 1.25 or 1.5, the canvas is sharp in Chromium at any place in the page. Just after the game changes its place or its size, one picture can be slightly blurred: a game that moves in its page at each picture can stay so while it moves. Firefox and Safari are not measured there: Safari does not tell a page how many pixels a box covers, so the picture can be slightly blurred.
- It is clear where nothing is drawn: the page behind it is seen. Give the page a `background` in CSS.
- It leaves the page with the engine. What can go wrong is in [Errors](./api/errors.md).

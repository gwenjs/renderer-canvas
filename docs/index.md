# @gwenjs/renderer-canvas

Draw a 2D game of [GWEN](https://github.com/gwenjs/gwen) on one canvas, with no other library.

Work in progress: nothing is on npm yet, and the measure of its speed is not made: [gwenjs/gwen#2056](https://github.com/gwenjs/gwen/issues/2056).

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

Nothing is drawn before the file is there: `preloadImage` in `onPreload` waits for it. A `tint`, a `frame` that repeats and a `frame` with no `pixelated` each hold a copy of their part in memory. The looks with the same part and the same tint share it, and it is freed with the last of them.

## Show a text

`useHudText` of `#gwen/hud` fixes a score or a timer in a corner of the screen. Its rules are in [useHudText()](./api/hud.md).

## The canvas

- The canvas fills the container of the game. It has one pixel for each pixel of the screen, so it is sharp on a dense screen, and it follows a resize. In a page that you write, give `html` and `body` a `height` of `100%` and a `margin` of `0`: with a margin, the canvas is scaled, and not sharp.
- It is clear where nothing is drawn: the page behind it is seen. Give the page a `background` in CSS.
- It leaves the page with the engine. What can go wrong is in [Errors](./api/errors.md).

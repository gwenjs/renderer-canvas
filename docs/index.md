# @gwenjs/renderer-canvas

Draw a 2D game of [GWEN](https://github.com/gwenjs/gwen) on one canvas, with no other library.

Work in progress: nothing is on npm yet, and the package draws an empty picture. The boxes, the pictures and the texts come next: [gwenjs/gwen#2056](https://github.com/gwenjs/gwen/issues/2056).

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

`order` is the place of the canvas among the layers of the page: a whole number, 0 by default. A higher one is in front. Two renderers cannot have the same `order`.

## The canvas

- The canvas fills the container of the game. It has one pixel for each pixel of the screen, so it is sharp on a dense screen, and it follows a resize. In a page that you write, give `html` and `body` a `height` of `100%` and a `margin` of `0`: with a margin, the canvas is scaled, and not sharp.
- It is clear where nothing is drawn: the page behind it is seen. Give the page a `background` in CSS.
- It leaves the page with the engine. What can go wrong is in [Errors](./api/errors.md).

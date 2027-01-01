# useTiles() and useScenery()

What is around the actors: a map of tiles, and pictures such as a sky or a line of hills. Import both from `#gwen/backdrop`, and call them in the factory of a scene, a system or an actor.

```ts
import { defineScene, onPreload } from "@gwenjs/core/scene";
import { useScenery, useTiles } from "#gwen/backdrop";
import { preloadImage } from "#gwen/visual";

const sheet = { kind: "image", key: "sheet", url: "/sheet.png" } as const;
const hills = { kind: "image", key: "hills", url: "/hills.png" } as const;
const grid = { tiles: [0, 0, 0, 2, 1, 1, 1, 1], mapWidthTiles: 4, mapHeightTiles: 2, tileSizePx: 16 };

export const Level = defineScene("Level", () => {
  onPreload(async () => {
    await Promise.all([preloadImage(sheet), preloadImage(hills)]);
  });
  useScenery({ image: hills, repeat: "x", parallax: [0.5, 1], order: -1 });
  const ground = useTiles({ grid, image: sheet, pixelated: true, at: [0, 100] });
  ground.set({ opacity: 0.8 });
});
```

Both return an object whose `set` changes the fields you give, and keeps the others. The fields, their defaults and the rules are those of [`#gwen/backdrop`](https://gwenjs.github.io/gwen/api/backdrop), the same with every renderer. This page says what is special here.

## Collisions

The object given to `buildTilemapPhysicsChunks` of `@gwenjs/physics2d` can be the `grid` of `useTiles`. With the same place for `origin` and `at`, the boxes cover the drawn tiles.

## On the canvas

- The backdrops are on the canvas of the game. They are drawn before the looks of `#gwen/visual`, or after them with `front: true`.
- Each edge of a tile takes a whole pixel of the screen: there is no gap between two tiles. So two tiles of the same size can differ by one pixel when the zoom is not a whole number.
- A camera that turns: the backdrops are drawn straight on a second canvas, and this one is turned. Its side is the diagonal of the view, and 4096 pixels at most. In a larger view, they are a little blurred while the camera turns.
- A map, and small scenery that repeats, are held in the pixels of the file. So an SVG is soft there when it is enlarged, by the zoom or by a dense screen. Scenery is drawn from the file itself, and an SVG stays sharp, from 256 pixels on the axis of `"x"` or `"y"`, and above 512 pixels on both axes with `"both"`: give the SVG file a larger `width` and `height`.
- A picture that the browser refuses to draw gives [`RENDERER_CANVAS:LOOK_NOT_DRAWN`](./errors.md#renderer-canvas-look-not-drawn), once for each cause. The others are drawn.

## Memory

- A map is drawn in chunks of 16 by 16 tiles, or smaller ones when a tile is wider than 64 pixels. A chunk is made when it is first seen.
- All the maps of a game keep 64 MB of chunks. Above it, the chunk seen the longest ago is given back first.
- A chunk that is seen is never given back. A map seen whole is drawn, even above 64 MB: 1,000 by 1,000 tiles of 16 pixels take 256 MB. For such a view, draw a small picture of the map with `useScenery`.
- A small picture with `repeat: "both"` keeps about 4 MB. With `"x"` or `"y"`, it keeps one line of copies, about 256 pixels long.
- The canvas of a camera that turns takes at most 67 MB. It is given back when the camera turns no more.
- All of it is given back when its owner ends.

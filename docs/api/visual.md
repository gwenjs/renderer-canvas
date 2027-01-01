# useBox(), useImage() and preloadImage()

What an actor looks like: a box of one colour, or a picture. Import them from `#gwen/visual`, and call `useBox` and `useImage` in the factory of the actor. An actor can have several looks.

```ts
import { defineActor, useTransform } from "@gwenjs/core/actor";
import { defineScene, onPreload } from "@gwenjs/core/scene";
import { preloadImage, useBox, useImage } from "#gwen/visual";

const sheet = { kind: "image", key: "hero", url: "/hero.png" } as const;

export const Hero = defineActor("Hero", () => {
  useTransform();
  useBox({ w: 20, h: 6, color: "#000", round: true, opacity: 0.3 });
  const body = useImage({ image: sheet, frame: [0, 0, 16, 24], h: 48, anchor: [0.5, 1], pixelated: true });
  return { turn: (left: boolean) => body.set({ flipX: left }) };
});

export const Level = defineScene("Level", () => {
  onPreload(() => preloadImage(sheet));
});
```

Both return an object whose `set` changes the fields you give, and keeps the others. Here the shadow is at the feet: the point of the actor is the middle of the bottom of the picture.

## The fields of both

| Field | Default | Meaning |
|---|---|---|
| `w`, `h` | see below | The size in world units: one unit is one CSS pixel at zoom 1 |
| `anchor` | `[0.5, 0.5]` | The point of the look put on the actor: `[0, 0]` is its top left corner, `[1, 1]` its bottom right one. It can be outside of the look |
| `order` | `0` | A higher one is in front, and 0.5 goes between 0 and 1. For equal orders, the look made last is |
| `opacity` | `1` | From 0 to 1 |
| `visible` | `true` | `false` hides the look |

## The fields of useBox()

`w`, `h` and `color` are required. `color` is `#rgb` or `#rrggbb`. `round: true` draws the ellipse of the box.

## The fields of useImage()

Only `image` is required.

| Field | Default | Meaning |
|---|---|---|
| `image` | | The file, at its `url`. `key` is a name for the game: it changes nothing here |
| `frame` | the file | `[x, y, w, h]`: the part to draw, in pixels of the file |
| `repeat` | none | `[w, h]` in world units: fills the look with copies of this size, from its top left corner. A flip mirrors them all together |
| `flipX`, `flipY` | `false` | Mirrors the picture. Its box does not move |
| `tint` | none | `#rgb` or `#rrggbb`: multiplies the colours. `undefined` takes it off |
| `pixelated` | `false` | Keeps hard pixels. A `set` of it does nothing |

With no `w` and no `h`, the size is that of the `frame`, or of the file: one unit for one pixel. With one of them, the other keeps the ratio. With `repeat`, a size that you do not give is that of one copy. A `set` of `w`, `h`, `frame`, `repeat` or `image` computes again a size that you never gave. A size of 0 or less draws nothing.

## Rules

- A look follows its actor: its place, its rotation and its scale. An actor with no 2D transform is at (0, 0).
- A look is hidden while its actor waits in its pool, while the game pauses it, and while its scene sleeps. Under a modal scene, it is still drawn. A look goes away with its actor.
- Each viewport shows the game with its own camera. In a viewport with no camera, or with a perspective one, (0, 0) is the middle of the viewport.
- Nothing is drawn before the file is there. `preloadImage` gives a promise that ends when it is, or that rejects with `RENDERER:IMAGE_LOAD_FAILED`.
- Return it from `onPreload`, and the first frame of the scene has its pictures. If a file is not there, the scene does not open: the game stays on the current one, with `CORE:SCENE_PRELOAD_FAILED`. For the first scene, the game does not start. With no preload, the scene opens, that look is not drawn, and the error is on `engine.errors`.
- A file of another origin needs the header `Access-Control-Allow-Origin`.
- A `tint`, a `frame` that repeats, a `frame` with no `pixelated` and any `frame` of an SVG each hold a copy of their part in memory. The looks with the same part and the same tint share it, and it is freed with the last of them. A `pixelated` part of a PNG, drawn from the file, can show one line of what is beside it in Safari, when its edge is exactly in the middle of a pixel of the screen: leave an empty pixel between the parts of the file.
- In Safari, a `pixelated` picture that repeats holds its copies on one canvas, in the pixels of the file, shared in the same way: Safari would smooth them. It takes at most 4 million pixels, which is 16 MB, and 32,768 on a side. For a larger ground, the copies are drawn without it, and their pixels have soft sides in Safari: cut the ground into several pictures. A ground of 1,280 by 720 takes 8 MB with copies of 16 or of 64 pixels.
- An SVG that repeats is as sharp as the file drawn alone: one copy is drawn on a canvas in the pixels of the screen, and the pattern is made from it. There is one canvas for each power of two that the zoom goes through: a picture of 40 by 20 in copies of its size takes 3 KB at a density of 1, and 13 KB at 2. They are kept until the last look with the same part is gone. A canvas takes at most 16 MB: above, the picture is less sharp. Two cases stay soft when they are enlarged: a `blob:` file, and a file whose address has no extension when the browser gives no `contentType` for it, which Safari never does. An SVG with a `tint` or a `frame` goes through such canvases too, so nothing shows of what is beside a part. A part above 16 MB, or of a file in one of these two cases, is drawn from the file when it is `pixelated`: a line of what is beside it can show. With a `tint`, a canvas is enlarged up to 2 MB only, because each of its pixels is computed: a file of 800 by 600 keeps its size, and is soft when it is enlarged. For a large tinted picture, put the colour in the file.
- In Firefox, an SVG drawn at another ratio than its own goes through a canvas, in memory: Firefox would keep its ratio, and not fill the box. It keeps the ratio of the file and covers the box, so a picture of 40 by 20 drawn at 80 by 80 takes 51 KB at a density of 1. Each canvas takes at most 16 MB: above, the picture is less sharp. There is one for each part of a file, and it does not get smaller when the camera moves back. The looks that draw the same part share it if they are about as large on the screen: each canvas is two times, four times, and so on, the size of the part. A `blob:` file, and a file whose address has no extension when the browser gives no `contentType` for it, are not known as an SVG: give them the ratio of the file, or an address in `.svg`. A Firefox set to resist fingerprinting (`privacy.resistFingerprinting`), and a page whose security policy refuses `data:` pictures, keep the ratio of the file too.
- A browser can lose what its canvases hold, when its graphics process stops and starts again. Each look is then drawn again by itself: you have nothing to write. This is proved in Chrome and in Safari, not in Firefox, nor for a loss while the page is hidden. To hear it, the page keeps one canvas of one pixel, from the first look that holds a copy until the game ends. In Safari, it is a WebGL context: a page that opens too many of them can lose it: it is asked again once, when a new copy is made.
- In development, a colour that is not `#rgb` or `#rrggbb` throws `RENDERER:COLOR_INVALID`. Other errors are in [Errors](./errors.md).

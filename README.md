# @gwenjs/renderer-canvas

A small 2D canvas renderer for the [GWEN](https://github.com/gwenjs/gwen) game framework.

Work in progress: nothing is published yet. The plan is in [gwenjs/gwen#2056](https://github.com/gwenjs/gwen/issues/2056).

| Entry | Names |
|---|---|
| `@gwenjs/renderer-canvas` | `CanvasRendererPlugin`, `GwenRendererCanvasError`, `RendererCanvasErrorCodes`; types `CanvasRendererOptions`, `CanvasRendererService`, `RendererCanvasErrorCode` |
| `@gwenjs/renderer-canvas/module` | `default`, the module to list in `gwen.config.ts`; type `CanvasRendererOptions` |
| `@gwenjs/renderer-canvas/backdrop` | `useTiles`, `useScenery`; types `BackdropHandle`, `BackdropStyle`, `SceneryLook`, `TileGrid`, `TilesHandle`, `TilesLook` |
| `@gwenjs/renderer-canvas/hud` | `useHudText`; type `HudEntry` |
| `@gwenjs/renderer-canvas/visual` | `useBox`, `useImage`, `preloadImage`; types `AssetRef`, `BoxLook`, `HexColor`, `ImageLook`, `VisualHandle`, `VisualStyle` |

## Work on the package

The framework is not on npm: install it from a green run of gwenjs/gwen, as [the README of @gwenjs/sprite](https://github.com/gwenjs/sprite/blob/integration/hooks/README.md#work-on-the-package) says.
Then `pnpm build`, `pnpm lint`, `pnpm format:check` and `pnpm test`: the tests read `dist`, so build first.
`pnpm test:e2e` reads the pixels of a built game in Chromium, and `svg-size.pw.ts`, `svg-stretch.pw.ts`, `svg-repeat.pw.ts`, `repeat.pw.ts` and `backdrop*.pw.ts` in Firefox and WebKit too. WebKit smooths a pattern on a Mac only: on Linux, the tests of `repeat.pw.ts` do not see it. `pnpm bench` needs `@gwenjs/renderer-html`, which is not a dependency: add it first, as the CI does. It measures a frame of 1,000 moving pictures on both, and what the draw loop allocates. `pnpm test:family` needs it too: it puts a box of each renderer at one place, in pages of different heights. `pnpm docs:dev` shows the docs.

`pnpm test:drawing` runs the [drawing suite](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/kit/plugin-conformance.md#drawing-suite-drawing) that all the renderers of GWEN share, in Chromium, and at density 1 in Firefox and WebKit, `pnpm test:backdrop` the [backdrop suite](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/kit/plugin-conformance.md#backdrop), for `useTiles` and `useScenery`, in the three browsers, `pnpm test:hud` the [HUD suite](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/kit/plugin-conformance.md#hud-suite-hud), for `useHudText`, and `pnpm test:clock` the [clock suite](https://github.com/gwenjs/gwen/blob/v1-alpha/docs/kit/plugin-conformance.md#clock-suite-clock), for a sprite of `@gwenjs/sprite`. They need the latest stack, `@gwenjs/cli` and `@gwenjs/sprite`, which are not in `package.json`. Take `scripts/stack` of gwenjs/gwen and the `stack-tarballs` of its latest green run, then work in a copy of this repository: `package.json` and `pnpm-lock.yaml` change there, and those changes are not to be committed.

```sh
node <gwen>/scripts/stack/registry.mjs run --out <stack-tarballs> --satellite <copy> \
  --publish https://github.com/gwenjs/cli --publish https://github.com/gwenjs/sprite \
  --cmd "pnpm build" --cmd "pnpm add -D @gwenjs/cli @gwenjs/sprite" \
  --cmd "pnpm test:drawing" --cmd "pnpm test:backdrop" --cmd "pnpm test:hud" --cmd "pnpm test:clock"
```

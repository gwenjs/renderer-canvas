# @gwenjs/renderer-canvas

A small 2D canvas renderer for the [GWEN](https://github.com/gwenjs/gwen) game framework.

Work in progress: nothing is published yet. The plan is in [gwenjs/gwen#2056](https://github.com/gwenjs/gwen/issues/2056).

| Entry | Names |
|---|---|
| `@gwenjs/renderer-canvas` | `CanvasRendererPlugin`, `GwenRendererCanvasError`, `RendererCanvasErrorCodes`; types `CanvasRendererOptions`, `CanvasRendererService`, `RendererCanvasErrorCode` |
| `@gwenjs/renderer-canvas/module` | `default`, the module to list in `gwen.config.ts`; type `CanvasRendererOptions` |
| `@gwenjs/renderer-canvas/hud` | `useHudText`; type `HudEntry` |
| `@gwenjs/renderer-canvas/visual` | `useBox`, `useImage`, `preloadImage`; types `AssetRef`, `BoxLook`, `HexColor`, `ImageLook`, `VisualHandle`, `VisualStyle` |

## Work on the package

The framework is not on npm: install it from a green run of gwenjs/gwen, as [the README of @gwenjs/sprite](https://github.com/gwenjs/sprite/blob/integration/hooks/README.md#work-on-the-package) says.
Then `pnpm build`, `pnpm lint`, `pnpm format:check` and `pnpm test`: the tests read `dist`, so build first.
`pnpm test:e2e` reads the pixels of a built game in Chromium. `pnpm test:drawing` runs the drawing suite that all the renderers of GWEN share. `pnpm bench` needs `@gwenjs/renderer-html`, which is not a dependency: add it first, as the CI does. It measures a frame of 1,000 moving pictures on both, and what the draw loop allocates. `pnpm docs:dev` shows the docs.

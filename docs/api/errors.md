# Errors

An error of the package is a `GwenRendererCanvasError`. Its `code` starts with `RENDERER_CANVAS:`, and `docsUrl` is the address of its paragraph here. The codes are in `RendererCanvasErrorCodes`.

### RENDERER_CANVAS:CONTEXT_UNAVAILABLE {#renderer-canvas-context-unavailable}

The browser gives no 2D context, so the game cannot be drawn. The error is on `engine.errors`: the engine goes on, with no canvas.

Run in a browser that draws in 2D on a canvas, and close the pages that hold many canvases.

### RENDERER_CANVAS:LOOK_NOT_DRAWN {#renderer-canvas-look-not-drawn}

The browser refuses to draw a look, a map or scenery: its file is broken since it was loaded, a part of it is too big for a canvas, or Safari cannot repeat it. The error is on `engine.errors`, with its `cause`: once for a look, for each file and each cause. The other looks are drawn. A `set` tries again: give the look another picture, or a smaller part. To repeat an SVG file in Safari, write its `width` and its `height`, in pixels, in the file.

### RENDERER_CANVAS:NOT_MOUNTED {#renderer-canvas-not-mounted}

`getLayerElement` of the service `renderer:canvas` was called while the canvas is not in the page: before the start of the engine, after its end, after the plugin was removed, or after a mount that failed.

Read the canvas while the engine runs with the plugin. If it does, the mount failed: look at `engine.errors`.

### RENDERER_CANVAS:TWO_COPIES {#renderer-canvas-two-copies}

The game has two copies of the package: the plugin comes from one, the look or the text from the other. It would not show. A test that gives its own service `renderer:canvas` also gets this error.

Run `npm ls @gwenjs/renderer-canvas` (or `pnpm why`, `yarn why`), and give the same version to all who ask for it.

## Other errors that you can meet

- `CORE:OUTSIDE_ACTOR_CONTEXT`: `useBox` or `useImage` was called outside of the factory of an actor.
- `CORE:OUTSIDE_CLEANUP_CONTEXT`: `useHudText`, `useTiles` or `useScenery` was called outside of the factory of an actor, a system or a scene.
- `CORE:OUTSIDE_ENGINE_CONTEXT`: `preloadImage` was called where there is no engine. Call it in the callback of `onPreload` itself.
- `VITE:CONTRACT_ENTRY_MISSING` at the build: the module is not in `gwen.config.ts`.
- `CORE:PLUGIN_NOT_FOUND` in a test: the engine has no renderer. Install `CanvasRendererPlugin()` with `engine.use()`.
- `APP:CONFIG_INVALID` at the build, `CORE:PLUGIN_OPTIONS_INVALID` from `engine.use()`: `order` is not a whole number from -2147483648 to 2147483646.
- `RENDERER:IMAGE_LOAD_FAILED`: a file is not there. It comes on `engine.errors`, once for a request, and `preloadImage` rejects with it.
- `RENDERER:TILES_INVALID`: the grid of `useTiles` is wrong. In development, the call throws it, or it comes on `engine.errors` once the picture is loaded.
- `RENDERER:CANVAS_UNAVAILABLE`: the `cause` of `RENDERER_CANVAS:LOOK_NOT_DRAWN` when the browser gives no canvas for a map or for scenery. Use fewer canvases, or smaller ones.
- `RENDERER:LAYER_ORDER_CONFLICT`: another renderer has the same `order`.

import type { GwenKit } from "@gwenjs/schema";
import { expect, it } from "vitest";
import rendererCanvas from "../src/module.js";

/** What `setup` asked of the framework, as `<method> <argument>` lines. */
async function calls(options: { order?: number }): Promise<unknown[][]> {
  const seen: unknown[][] = [];
  const record =
    (method: string) =>
    (...args: unknown[]): void => {
      seen.push([method, ...args]);
    };
  const kit: GwenKit = {
    addPlugin: record("addPlugin"),
    addAutoImports: record("addAutoImports"),
    addVitePlugin: record("addVitePlugin"),
    addSourceTransform: record("addSourceTransform"),
    extendViteConfig: record("extendViteConfig"),
    hook: record("hook"),
    useFeature: record("useFeature"),
    options: {},
  };
  await rendererCanvas.setup(options, kit);
  return seen;
}

it("installs the plugin of the package, with the options of the game", async () => {
  expect(rendererCanvas.meta).toMatchObject({
    name: "@gwenjs/renderer-canvas",
    configKey: "rendererCanvas",
  });
  expect(await calls({ order: 2 })).toEqual([
    [
      "addPlugin",
      {
        src: "@gwenjs/renderer-canvas",
        export: "CanvasRendererPlugin",
        name: "@gwenjs/renderer-canvas",
        provides: ["renderer:canvas"],
        options: { order: 2 },
      },
    ],
  ]);
});

it("is what #gwen/backdrop, #gwen/hud and #gwen/visual lead to", () => {
  expect(rendererCanvas.implements).toEqual({
    backdrop: "@gwenjs/renderer-canvas/backdrop",
    hud: "@gwenjs/renderer-canvas/hud",
    visual: "@gwenjs/renderer-canvas/visual",
  });
});

it("a wrong option is found at the build", () => {
  expect(rendererCanvas.validate?.({ order: 0.5 })).toEqual([
    {
      path: "order",
      expected: "a whole number from -2147483648 to 2147483646",
      received: "0.5",
      owner: "@gwenjs/renderer-canvas",
    },
  ]);
  expect(rendererCanvas.validate?.({ order: -1 })).toEqual([]);
});

import { describePluginConformance } from "@gwenjs/plugin-conformance/vitest";
import { RenderHostPlugin, ScreenPlugin } from "@gwenjs/renderer-core";
import { MockSizeProvider } from "@gwenjs/renderer-core/testing";

describePluginConformance({
  packageName: "@gwenjs/renderer-canvas",
  factories: [{ export: "CanvasRendererPlugin" }],
  frameworkProviders: [
    () => RenderHostPlugin(),
    () => ScreenPlugin({ sizeProvider: MockSizeProvider({ width: 800, height: 600, dpr: 1 }) }),
  ],
});

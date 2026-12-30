import { describePluginConformance } from "@gwenjs/plugin-conformance/vitest";
import { RenderHostPlugin } from "@gwenjs/renderer-core";

describePluginConformance({
  packageName: "@gwenjs/renderer-canvas",
  factories: [{ export: "CanvasRendererPlugin" }],
  frameworkProviders: [() => RenderHostPlugin()],
});

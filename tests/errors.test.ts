// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { GwenRendererCanvasError, RendererCanvasErrorCodes } from "../src/errors.js";
import { CanvasRendererPlugin } from "../src/plugin.js";
import { closeHosts, openHost } from "./support/host.js";
import { readText } from "./support/repo.js";

afterEach(closeHosts);

it("a browser with no 2D context: the error is on engine.errors, and no canvas is left", async () => {
  // happy-dom has none.
  expect(document.createElement("canvas").getContext("2d")).toBeNull();
  const { engine, container, errors, frame } = await openHost();
  await engine.use(CanvasRendererPlugin());
  await frame();
  expect(errors.map(({ code }) => code)).toEqual(["RENDERER_CANVAS:CONTEXT_UNAVAILABLE"]);
  expect(errors[0]?.error).toBeInstanceOf(GwenRendererCanvasError);
  expect(container.querySelectorAll("canvas")).toHaveLength(0);
  expect(engine.inject("layerManager").has("renderer:canvas")).toBe(false);
});

it("getLayerElement says that the canvas is not there yet, or that the layer is unknown", async () => {
  const { engine } = await openHost();
  await engine.use(CanvasRendererPlugin());
  const service = engine.inject("renderer:canvas");
  expect(() => service.getLayerElement("world")).toThrowError(
    expect.objectContaining({ code: "RENDERER_CANVAS:NOT_MOUNTED" }),
  );
  expect(() => service.getLayerElement("hud")).toThrowError(
    expect.objectContaining({ code: "RENDERER:UNKNOWN_LAYER" }),
  );
});

it.each(["docs/api/errors.md", "docs/fr/api/errors.md"])(
  "%s has each code, at the address that the error gives",
  (page) => {
    const text = readText(page);
    for (const code of Object.values(RendererCanvasErrorCodes)) {
      const [address, anchor] =
        new GwenRendererCanvasError(code, "a", "b").docsUrl?.split("#") ?? [];
      expect(address).toBe("https://gwenjs.github.io/renderer-canvas/api/errors");
      expect(text).toContain(`### ${code} {#${anchor}}`);
    }
  },
);

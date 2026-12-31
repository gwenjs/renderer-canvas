import { type CanvasBox, createCanvasBox, UnknownLayerError } from "@gwenjs/renderer-core";
import { RENDERER_CONTRACT_VERSION } from "@gwenjs/schema";
import { GwenRendererCanvasError, RendererCanvasErrorCodes } from "./errors.js";
import { createLooks, type LookSource } from "./looks.js";
import { createTexts } from "./texts.js";
import type { CanvasRendererService } from "./types.js";

/** Build the service of one engine. All its state is in this closure. */
export function createCanvasService(order: number, engine: LookSource): CanvasRendererService {
  /** The canvas is in the page while this is set. */
  let context: CanvasRenderingContext2D | undefined;
  let box: CanvasBox | undefined;

  const service: CanvasRendererService = {
    name: "renderer:canvas",
    contractVersion: RENDERER_CONTRACT_VERSION,
    kind: "surface",
    layers: { world: { order, coordinate: "world" } },
    mount(container) {
      const canvas = container.ownerDocument.createElement("canvas");
      const found = canvas.getContext("2d");
      if (found === null) {
        throw new GwenRendererCanvasError(
          RendererCanvasErrorCodes.CONTEXT_UNAVAILABLE,
          "The browser gives no 2D context, so the game cannot be drawn.",
          "CanvasRendererPlugin",
        );
      }
      // The box is the one of the element: a common style of a page on `canvas` moves or cuts it.
      canvas.style.cssText = "margin: 0; max-width: none; max-height: none; transform: none";
      container.appendChild(canvas);
      context = found;
      texts.mount(container);
      box = createCanvasBox(canvas);
    },
    unmount() {
      box?.stop();
      context?.canvas.remove();
      context = box = undefined;
      // The host never mounts it again: it leaves, or the engine stops.
      looks.end();
      texts.end();
    },
    // The host says the size again after each `mount`.
    resize: (width, height, density) => box?.resize(width, height, density),
    getLayerElement(name) {
      if (name !== "world") throw new UnknownLayerError(name, "renderer:canvas");
      if (context === undefined) {
        throw new GwenRendererCanvasError(
          RendererCanvasErrorCodes.NOT_MOUNTED,
          "The canvas is not in the page: the renderer is not mounted.",
          "CanvasRendererService.getLayerElement",
        );
      }
      return context.canvas;
    },
    renderViews(views) {
      if (context === undefined || box === undefined) return;
      const { canvas } = context;
      box.beginPicture();
      context.clearRect(0, 0, canvas.width, canvas.height);
      looks.draw(context, views, box);
    },
  };
  const looks = createLooks(service, engine);
  const texts = createTexts(service, order);
  return service;
}

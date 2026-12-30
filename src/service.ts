import { UnknownLayerError } from "@gwenjs/renderer-core";
import { RENDERER_CONTRACT_VERSION } from "@gwenjs/schema";
import { GwenRendererCanvasError, RendererCanvasErrorCodes } from "./errors.js";
import { createLooks, type LookSource, type PixelSize } from "./looks.js";
import { createTexts } from "./texts.js";
import type { CanvasRendererService } from "./types.js";

const PIXELS = { box: "device-pixel-content-box" } as const;

/**
 * Tells how many pixels of the screen the box of `canvas` takes. At a density like 1.25, the browser puts each
 * side of the box on a pixel: a box of 482.5 pixels takes 482 or 483 of them, by its place in the page.
 * With another number, the picture is scaled, so it is blurred. Safari does not tell it.
 */
function pixelCounter(tell: (width: number, height: number) => void): ResizeObserver | undefined {
  if (!("devicePixelContentBoxSize" in (globalThis.ResizeObserverEntry?.prototype ?? {}))) return;
  return new ResizeObserver(([entry]) => {
    const size = entry?.devicePixelContentBoxSize[0];
    if (size) tell(size.inlineSize, size.blockSize);
  });
}

/** Build the service of one engine. All its state is in this closure. */
export function createCanvasService(order: number, engine: LookSource): CanvasRendererService {
  /** The canvas is in the page while this is set. */
  let context: CanvasRenderingContext2D | undefined;
  let pixels: ResizeObserver | undefined;
  /** The size that gwen said last, in pixels of the screen. */
  let rounded: PixelSize = [0, 0];
  /** What the browser counted since the last picture. */
  let counted: PixelSize | undefined;
  /** The box changed: ask the browser to count. */
  let asks = false;

  /** Give the canvas its pixels. A write takes the picture away, so the same size is not written again. */
  const write = (canvas: HTMLCanvasElement, [width, height]: PixelSize): void => {
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
  };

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
      // The box is the one that gwen gives: a common style of a page on `canvas` moves or cuts it.
      canvas.style.cssText = "margin: 0; max-width: none; max-height: none; transform: none";
      container.appendChild(canvas);
      context = found;
      texts.mount(container);
      pixels = pixelCounter((width, height) => {
        // More than one pixel away, it is not the density of the page: the tools of Chrome imitate a screen so.
        // It is 0 when the page hides the canvas.
        if (Math.abs(width - rounded[0]) > 1 || Math.abs(height - rounded[1]) > 1) return;
        // It comes after the picture of the frame: the next one takes it.
        counted = [width, height];
      });
    },
    unmount() {
      pixels?.disconnect();
      context?.canvas.remove();
      context = counted = undefined;
      // The host never mounts it again: it leaves, or the engine stops.
      looks.end();
      texts.end();
    },
    // The host says the size again after each `mount`.
    resize(cssWidth, cssHeight, density) {
      if (context === undefined) return;
      const { canvas } = context;
      // Not `100%`: a page that you write can give no height to the root of the game.
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      // One pixel of the canvas for each pixel of the screen, or one less or more: see `pixelCounter`.
      rounded = [Math.round(cssWidth * density), Math.round(cssHeight * density)];
      write(canvas, rounded);
      // What was counted is for the box before. Counted again also when the box comes back to the same number.
      counted = undefined;
      pixels?.unobserve(canvas);
      asks = true;
    },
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
      if (context === undefined) return;
      const { canvas } = context;
      // Not in `resize`: gwen can call it in a `ResizeObserver`, and the browser then tells an error of the window.
      if (asks) pixels?.observe(canvas, PIXELS);
      asks = false;
      if (counted) write(canvas, counted);
      counted = undefined;
      context.clearRect(0, 0, canvas.width, canvas.height);
      looks.draw(context, views, rounded);
    },
  };
  const looks = createLooks(service, engine);
  const texts = createTexts(service, order);
  return service;
}

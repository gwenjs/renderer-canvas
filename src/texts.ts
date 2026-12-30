import type { HudEntry } from "@gwenjs/schema";

type Corner = Parameters<HudEntry["useHudText"]>[1];

/** The texts of one engine: elements in a layer over the canvas, so that a screen reader has them. */
export interface Texts {
  mount(root: HTMLElement): void;
  /** An empty text under the ones of its corner. */
  add(name: string, corner: Corner): HTMLElement;
  /** The renderer ends. An actor outside of a scene has no end of its own when the engine stops. */
  end(): void;
}

/** `:where` weighs nothing: one simple rule of the game wins, in any sheet. */
const STYLE =
  ":where([data-gwen-hud]){font:22px monospace;white-space:pre;color:#fff;" +
  "text-shadow:1px 1px #000,-1px -1px #000,1px -1px #000,-1px 1px #000,0 0 3px #000}";

const byService = /* @__PURE__ */ new WeakMap<object, Texts>();

/** The texts over the canvas of `service`, for the entry `./hud`. */
export function textsOf(service: object): Texts | undefined {
  return byService.get(service);
}

/** `order`: the one of the canvas. */
export function createTexts(service: object, order: number): Texts {
  let root: HTMLElement | undefined;
  let layer: HTMLElement | undefined;
  const corners = new Map<Corner, HTMLElement>();

  const makeLayer = (): HTMLElement => {
    const el = document.createElement("div");
    // The host reads the `z-index` to place other layers, and takes away what has this name.
    el.dataset.gwenLayer = "renderer:canvas:gwen:hud";
    const place = Math.max(100, order + 1);
    el.style.cssText = `position:absolute;inset:0;z-index:${place};pointer-events:none`;
    const sheet = document.createElement("style");
    sheet.textContent = STYLE;
    el.append(sheet);
    for (const side of ["left", "right"] as const) {
      const corner = document.createElement("div");
      corner.style.cssText = `position:absolute;top:12px;${side}:16px;text-align:${side}`;
      corners.set(`top-${side}`, corner);
      el.append(corner);
    }
    root?.append(el);
    return el;
  };

  const texts: Texts = {
    mount(container) {
      root = container;
      if (layer) root.append(layer);
    },
    add(name, corner) {
      layer ??= makeLayer();
      const text = document.createElement("div");
      text.dataset.gwenHud = name;
      corners.get(corner)?.append(text);
      return text;
    },
    end() {
      layer?.remove();
      root = undefined;
    },
  };
  byService.set(service, texts);
  return texts;
}

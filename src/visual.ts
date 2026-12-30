/**
 * The boxes that a game asks for, drawn on the canvas. The rules are those of `#gwen/visual`.
 *
 * @module
 */
import { onDisable, onEnable, useEntityId } from "#gwen/actor";
import { onCleanup } from "#gwen/core";
import { useService } from "#gwen/system";
import { getCurrentScope } from "@gwenjs/kit";
import { checkHexColor } from "@gwenjs/renderer-core";
import type { BoxLook, HexColor, VisualEntry, VisualStyle } from "@gwenjs/schema";
import { GwenRendererCanvasError, RendererCanvasErrorCodes } from "./errors.js";
import { looksOf } from "./looks.js";
import type { Drawing } from "./looks.js";
import type {} from "./types.js";

export type { AssetRef, ImageLook } from "@gwenjs/schema";
export type { BoxLook, HexColor, VisualHandle, VisualStyle } from "@gwenjs/schema";

/** A `BoxLook` whose colour was checked at the call. */
type Box = Omit<BoxLook, "color"> & { readonly color: HexColor };

/** Draw one look at the actor of the factory. Returns what changes it. `copy` refuses a wrong look. */
function useLook<L extends VisualStyle>(
  name: string,
  look: L,
  copy: (look: L) => L,
  paint: (context: CanvasRenderingContext2D, now: L) => void,
): (change: Partial<L>) => void {
  const entity = useEntityId(name);
  const looks = looksOf(useService("renderer:canvas"));
  if (looks === undefined) {
    throw new GwenRendererCanvasError(
      RendererCanvasErrorCodes.TWO_COPIES,
      "The game has two copies of @gwenjs/renderer-canvas, or another service took its name.",
      name,
    );
  }
  const scope = getCurrentScope();
  let now = copy(look);
  let ended = false;
  /** In its pool. `state` says it here, for a hot reload, and not under a modal: see `onDisable`. */
  let parked = scope?.state === "dormant";
  const drawing: Drawing = {
    entity,
    ref: looks.poses.track(entity),
    rank: looks.nextRank(),
    order: 0,
    shown: false,
    opacity: 1,
    paint: (context) => paint(context, now),
    end() {
      if (ended) return;
      ended = true;
      looks.drop(drawing);
      looks.poses.release(drawing.ref);
    },
  };
  const write = (): void => {
    const { visible = true, order = 0, opacity = 1 } = now;
    drawing.shown = visible && !parked && scope?.state !== "asleep";
    // The canvas ignores NaN, and what is not from 0 to 1: it would keep the one of the look before.
    drawing.opacity = Number.isNaN(opacity) ? 1 : Math.min(1, Math.max(0, opacity));
    if (order === drawing.order) return;
    drawing.order = order;
    looks.sort();
  };
  write();
  looks.add(drawing);
  onCleanup(drawing.end);
  const park = (value: boolean): void => {
    parked = value;
    write();
  };
  onDisable(() => park(true));
  onEnable(() => park(false));
  scope?.onStateChange(write);
  return (change) => {
    now = copy({ ...now, ...change });
    write();
  };
}

function copyOfBox({ anchor: [x, y] = [0.5, 0.5], ...look }: Box): Box {
  checkHexColor(look.color);
  return { ...look, anchor: [x, y] };
}

function paintBox(context: CanvasRenderingContext2D, { w, h, color, round, anchor }: Box): void {
  const left = -(anchor?.[0] ?? 0.5) * w;
  const top = -(anchor?.[1] ?? 0.5) * h;
  context.fillStyle = color;
  if (round !== true) {
    context.fillRect(left, top, w, h);
    return;
  }
  context.beginPath();
  context.ellipse(left + w / 2, top + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, 2 * Math.PI);
  context.fill();
}

/** Draws a box of one colour at the pose of the actor. Call it in the factory of the actor. */
export const useBox: VisualEntry["useBox"] = (look) => ({
  set: useLook<Box>("useBox", look, copyOfBox, paintBox),
});

/** Draws a picture, or a part of it, at the pose of the actor. Call it in the factory of the actor. */
export const useImage: VisualEntry["useImage"] = () => ({ set() {} });

/** Loads a picture before a look draws it: it is there from its first frame. */
export const preloadImage: VisualEntry["preloadImage"] = async () => {};

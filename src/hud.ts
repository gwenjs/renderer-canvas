/**
 * The texts that a game asks for, over the canvas. The rules are those of `#gwen/hud`.
 *
 * @module
 */
import { onCleanup, useEngine } from "#gwen/core";
import { GwenContextError, GwenContextErrorCodes } from "@gwenjs/kit";
import type { HudEntry } from "@gwenjs/schema";
import { twoCopies } from "./errors.js";
import { followOwner } from "./owner.js";
import { textsOf } from "./texts.js";
import type {} from "./types.js";

export type { HudEntry } from "@gwenjs/schema";

/**
 * Shows a text in a corner of the screen. Call it in the factory of an actor, a system or a scene.
 */
export const useHudText: HudEntry["useHudText"] = (name, corner) => {
  const engine = useEngine("useHudText");
  let drop = (): void => {};
  try {
    onCleanup(() => drop());
  } catch (cause) {
    // The error of `onCleanup` names a function that the game did not call.
    throw new GwenContextError(GwenContextErrorCodes.OUTSIDE_CLEANUP_CONTEXT, "useHudText", {
      hint: "Call it in the factory of an actor, a system or a scene: the text goes away with it.",
      cause,
    });
  }
  const texts = textsOf(engine.inject("renderer:canvas"));
  if (texts === undefined) throw twoCopies("useHudText");
  const el = texts.add(name, corner);
  drop = () => el.remove();
  // `display`: a hidden text keeps no empty line in the corner.
  followOwner(engine, (shown) => void (el.style.display = shown ? "" : "none"));
  let now = "";
  return {
    set(text) {
      // A game sets it in each frame: the page changes only with the text.
      if (text !== now) el.textContent = now = text;
    },
  };
};

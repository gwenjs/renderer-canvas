import { defineActor, useActor } from "#gwen/actor";
import { defineScene, onEnter } from "#gwen/scene";
// The game names no renderer: the build links the entries to the module of the config.
import { useHudText } from "#gwen/hud";
import { useBox } from "#gwen/visual";

/** A picture that covers the screen. */
const Sky = defineActor("Sky", () => void useBox({ w: 4000, h: 4000, color: "#246" }));

export const Level = defineScene("level", () => {
  const sky = useActor(Sky);
  onEnter(() => void sky.spawn());
  useHudText("score", "top-left").set("SCORE   12");
  useHudText("unset", "top-left");
  const emptied = useHudText("emptied", "top-left");
  emptied.set("BONUS");
  emptied.set("");
  useHudText("lives", "top-left").set("LIVES 3\n<b>x</b>");
  useHudText("time", "top-right").set("TIME 99");
  useHudText("lap", "top-right").set("2/3");
});

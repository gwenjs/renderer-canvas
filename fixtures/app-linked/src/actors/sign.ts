import { defineActor, useTransform } from "#gwen/actor";
import { useBox } from "@gwenjs/renderer-canvas/visual";

export const Sign = defineActor("Sign", () => {
  useTransform().setPosition(100, 50);
  useBox({ w: 40, h: 20, color: "#c5a" });
});

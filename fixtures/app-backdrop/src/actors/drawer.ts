import { useTiles } from "#backdrop";
import { defineActor, useTransform } from "#gwen/actor";
import { useBox } from "#gwen/visual";
import type { Drawn } from "../plugins/lab.js";

export const Drawer = defineActor("Drawer", ({ maps = [], box }: Drawn) => {
  useTransform().setPosition(30, 20);
  const handles = maps.map((look) => useTiles(look));
  if (box) useBox(box);
  return { handles };
});

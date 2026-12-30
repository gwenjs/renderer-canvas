import { defineActor, useTransform } from "#gwen/actor";
// The game names no renderer: the build links the entry to the module that is chosen.
import { useBox, useImage } from "#gwen/visual";
import type { BoxLook, ImageLook } from "@gwenjs/schema";

export interface LookProps {
  readonly at: readonly [x: number, y: number];
  readonly turn?: number;
  readonly scale?: readonly [x: number, y: number];
  readonly box?: BoxLook;
  readonly image?: ImageLook;
}

export const Look = defineActor("Look", ({ at, turn = 0, scale, box, image }: LookProps) => {
  const transform = useTransform();
  transform.setPosition(at[0], at[1]);
  transform.rotateTo(turn);
  if (scale) transform.scaleTo(scale[0], scale[1]);
  if (box) useBox(box);
  if (image) useImage(image);
});

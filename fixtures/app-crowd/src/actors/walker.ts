import { defineActor, useTransform } from "#gwen/actor";
import { onUpdate } from "#gwen/system";
import { useImage } from "#gwen/visual";
import type { ImageLook } from "@gwenjs/schema";

export interface WalkerProps {
  readonly at: readonly [x: number, y: number];
  readonly look: ImageLook;
  readonly still: boolean;
}

/** One picture that goes around its place, or stays there. */
export const Walker = defineActor("Walker", ({ at: [x, y], look, still }: WalkerProps) => {
  const transform = useTransform();
  useImage(look);
  // Not whole numbers: the engine of the browser keeps these ones in less memory.
  transform.setPosition(x + 0.3, y + 0.7);
  if (still) return;
  let angle = x + y;
  onUpdate((dt) => {
    angle += dt * 3;
    transform.setPosition(x + Math.cos(angle) * 20, y + Math.sin(angle) * 20);
  });
});

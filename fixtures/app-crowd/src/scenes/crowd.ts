import { useActor } from "#gwen/actor";
import { defineScene, onEnter, onPreload } from "#gwen/scene";
import { preloadImage } from "#gwen/visual";
import { Walker } from "../actors/walker.js";

/** The bench sends the file: 32 by 32. */
const image = { kind: "image", key: "walker", url: "/art/walker.png" } as const;

/** `?count=1000` in the address of the page: how many pictures, in rows of 50. `&still`: none moves. */
const asked = new URLSearchParams(location.search);
const COUNT = Number(asked.get("count"));
const still = asked.has("still");

export const Crowd = defineScene("crowd", () => {
  const walkers = useActor(Walker);
  onPreload(() => preloadImage(image));
  onEnter(() => {
    for (let i = 0; i < COUNT; i += 1)
      walkers.spawn({
        at: [(i % 50) * 24 - 588, Math.floor(i / 50) * 32 - 304],
        look: { image, pixelated: true },
        still,
      });
  });
});

import { useActor } from "#gwen/actor";
import { defineScene, onEnter, onPreload } from "#gwen/scene";
import { useHudText } from "#gwen/hud";
import { preloadImage } from "#gwen/visual";
import { Look } from "../actors/look.js";
import type { LookProps } from "../actors/look.js";

/** The spec sends the files. 40 by 20: red and green over white and blue. 64 by 64: no two alike. */
const image = { kind: "image", key: "sheet", url: "/art/sheet.png" } as const;
const noise = { kind: "image", key: "noise", url: "/art/noise.png" } as const;
const frame = [20, 0, 20, 10] as const;

/** One look for each cell of 100 by 100, in rows of 10. */
const LOOKS: readonly Omit<LookProps, "at">[] = [
  { box: { w: 60, h: 30, color: "#c5a" } },
  { box: { w: 60, h: 30, color: "#c5a", opacity: 0.4 } },
  { box: { w: 60, h: 30, color: "#0af", anchor: [0, 1] } },
  { box: { w: 60, h: 30, color: "#0af", round: true } },
  { box: { w: 60, h: 30, color: "#fc0" }, turn: 0.4 },
  { box: { w: 30, h: 30, color: "#fc0" }, scale: [2, 0.5] },
  { image: { image } },
  { image: { image, w: 80, pixelated: true } },
  { image: { image, w: 80 } },
  { image: { image, frame } },
  { image: { image, frame, w: 80, pixelated: true } },
  { image: { image, frame, w: 80 } },
  { image: { image, flipX: true } },
  { image: { image, flipY: true, anchor: [0, 0] } },
  { image: { image, tint: "#f80" } },
  { image: { image, tint: "#f80", opacity: 0.5 } },
  { image: { image, w: 70, h: 50, repeat: [40, 20] } },
  { image: { image, frame, w: 70, h: 50, repeat: [20, 10] } },
  { image: { image, w: 70, h: 50, repeat: [40, 20], flipX: true } },
  { image: { image, w: 80, pixelated: true }, turn: 0.4 },
  { image: { image, w: 20 } },
  { image: { image, w: 81, repeat: [27, 14] } },
  { image: { image: noise } },
  { image: { image: noise, w: 40 } },
];

export const Gallery = defineScene("gallery", () => {
  const looks = useActor(Look);
  useHudText("score", "top-left").set("SCORE   12\nBEST   340");
  useHudText("time", "top-right").set("TIME 99");
  useHudText("lap", "top-right").set("2/3");
  onPreload(() => Promise.all([preloadImage(image), preloadImage(noise)]));
  onEnter(() => {
    LOOKS.forEach((look, i) =>
      looks.spawn({ ...look, at: [(i % 10) * 100 - 450, Math.floor(i / 10) * 100 - 100] }),
    );
  });
});

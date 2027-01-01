import { getPictureName, pictureOf, RendererErrorCodes, type Picture } from "@gwenjs/renderer-core";
import type { AssetRef, GwenPluginEngine } from "@gwenjs/schema";

/** Tells the game of an error that no call of it can throw. */
export function report(
  engine: GwenPluginEngine,
  code: string,
  message: string,
  error: unknown,
): void {
  engine.errors.emit({ level: "error", code, message, source: "@gwenjs/renderer-canvas", error });
}

/** The pictures whose failure was told: one report for each request, whatever the number of looks. */
const told = /* @__PURE__ */ new WeakSet<Picture>();

/** The picture of `image`. `again` is called when it is there, if it is not yet. */
export function askPicture(
  engine: GwenPluginEngine,
  image: AssetRef<"image">,
  isLive: () => boolean,
  again: () => void,
): Picture {
  const asked = pictureOf(engine, image);
  asked.ready.then(asked.source ? undefined : again, (error: unknown) => {
    if (!isLive() || told.has(asked)) return;
    told.add(asked);
    const message = `The picture "${getPictureName(image)}" is not drawn.`;
    report(engine, RendererErrorCodes.IMAGE_LOAD_FAILED, message, error);
  });
  return asked;
}

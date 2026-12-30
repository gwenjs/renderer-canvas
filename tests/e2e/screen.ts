import type { Page } from "@playwright/test";

/** Wait for `n` pictures of the page. */
export async function frames(page: Page, n = 3): Promise<void> {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i += 1) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  }, n);
}

/** A picture of the page, one value for each pixel of the screen: `0xrrggbb`. */
export async function picture(
  page: Page,
): Promise<{ readonly width: number; readonly height: number; readonly pixels: number[] }> {
  const png = (await page.screenshot({ scale: "device" })).toString("base64");
  return page.evaluate(async (data) => {
    const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const { width, height } = bitmap;
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (context === null) throw new Error("no 2D context");
    context.drawImage(bitmap, 0, 0);
    const bytes = context.getImageData(0, 0, width, height).data;
    const pixels = Array.from({ length: width * height }, (_, i) => {
      const [r = 0, g = 0, b = 0] = bytes.subarray(i * 4, i * 4 + 3);
      return (r << 16) | (g << 8) | b;
    });
    return { width, height, pixels };
  }, png);
}

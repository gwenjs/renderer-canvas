import { inflateSync } from "node:zlib";
import type { Page } from "@playwright/test";

/** Wait for `n` pictures of the page. */
export async function frames(page: Page, n = 3): Promise<void> {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i += 1) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  }, n);
}

/** What a row of a PNG leaves out of a value: it is told by the ones on its left and above it. */
function told(filter: number, left: number, up: number, corner: number): number {
  if (filter === 0) return 0;
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return (left + up) >> 1;
  if (filter !== 4) throw new Error(`a PNG with the filter ${filter}`);
  const [a, b, c] = [
    Math.abs(up - corner),
    Math.abs(left - corner),
    Math.abs(left + up - 2 * corner),
  ];
  if (a <= b && a <= c) return left;
  return b <= c ? up : corner;
}

/**
 * A picture of the page, one value for each pixel of the screen: `0xrrggbb`. The file is read here:
 * to take a million numbers out of the page is ten times slower.
 */
export async function picture(
  page: Page,
): Promise<{ readonly width: number; readonly height: number; readonly pixels: number[] }> {
  const png = await page.screenshot({ scale: "device" });
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  // 8 bits for each value, with or without the opacity, and the rows in their order.
  const size = { 2: 3, 6: 4 }[png.readUInt8(25)];
  if (size === undefined || png.readUInt8(24) !== 8 || png.readUInt8(28) !== 0)
    throw new Error("a kind of PNG that this function does not read");
  const parts: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    if (png.toString("latin1", at + 4, at + 8) === "IDAT")
      parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  }
  const rows = inflateSync(Buffer.concat(parts));
  const line = width * size;
  if (rows.length !== height * (line + 1)) throw new Error("a PNG that is cut");
  let above = new Uint8Array(line);
  const pixels: number[] = [];
  for (let y = 0; y < height; y += 1) {
    const start = y * (line + 1);
    const filter = rows[start] ?? 0;
    const row = new Uint8Array(rows.subarray(start + 1, start + 1 + line));
    for (let i = 0; i < line; i += 1) {
      const left = row[i - size] ?? 0;
      const up = above[i] ?? 0;
      const corner = i < size ? 0 : (above[i - size] ?? 0);
      row[i] = (row[i] ?? 0) + told(filter, left, up, corner);
    }
    for (let i = 0; i < line; i += size)
      pixels.push(((row[i] ?? 0) << 16) | ((row[i + 1] ?? 0) << 8) | (row[i + 2] ?? 0));
    above = row;
  }
  return { width, height, pixels };
}

/** The colour of the page at each world point, as `#rrggbb`: (0, 0) is the middle of the page. */
export async function colours(
  page: Page,
  points: readonly (readonly [x: number, y: number])[],
): Promise<string[]> {
  const { width, height, pixels } = await picture(page);
  const density = await page.evaluate(() => devicePixelRatio);
  return points.map(([x, y]) => {
    const [across, down] = [width / 2 + x * density, height / 2 + y * density];
    const colour = pixels[Math.floor(down) * width + Math.floor(across)] ?? 0;
    return `#${colour.toString(16).padStart(6, "0")}`;
  });
}

/** The rectangle of the page that is not `back`: its left, top, width and height, from the middle. */
export async function extent(page: Page, back: string): Promise<number[]> {
  const { width, height, pixels } = await picture(page);
  const empty = Number.parseInt(back.slice(1), 16);
  let [left, top, right, bottom] = [width, height, 0, 0];
  pixels.forEach((pixel, at) => {
    if (pixel === empty) return;
    const [x, y] = [at % width, Math.floor(at / width)];
    [left, top] = [Math.min(left, x), Math.min(top, y)];
    [right, bottom] = [Math.max(right, x + 1), Math.max(bottom, y + 1)];
  });
  return right === 0 ? [] : [left - width / 2, top - height / 2, right - left, bottom - top];
}

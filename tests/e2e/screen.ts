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

/**
 * How much of a box a scroll bar takes in this browser, in CSS pixels. A test of scroll bars proves nothing
 * where it is 0. This is so on a Mac, which draws them over the page: there, a rule gives them a width.
 */
export async function scrollBar(page: Page): Promise<number> {
  if (process.platform === "darwin") {
    await page.addStyleTag({ content: "::-webkit-scrollbar { width: 15px; height: 15px }" });
  }
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.cssText = "position: fixed; width: 100px; height: 100px; overflow: scroll";
    document.body.append(probe);
    const taken = probe.offsetWidth - probe.clientWidth;
    probe.remove();
    return taken;
  });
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
 * `shot`: the file, when Playwright does not give one pixel for each pixel of the screen.
 */
export async function picture(
  page: Page,
  shot: Promise<Buffer> = page.screenshot({ scale: "device" }),
): Promise<{ readonly width: number; readonly height: number; readonly pixels: number[] }> {
  const png = await shot;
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

/**
 * Draw a chessboard on the canvas at `where`, one pixel of the canvas for each square, over `count`
 * pictures.
 */
export async function chessboard(page: Page, count: number, where = "canvas"): Promise<void> {
  await page.evaluate(
    ([times, selector]) => {
      let left = times;
      // Asked after the frame of the engine: it comes after it in each picture.
      const paint = (): void => {
        const context = document.querySelector<HTMLCanvasElement>(selector)?.getContext("2d");
        if (!context) throw new Error("no canvas");
        const { width, height } = context.canvas;
        const board = context.createImageData(width, height);
        for (let i = 0; i < width * height; i += 1) {
          const white = (i + Math.floor(i / width) * ((width + 1) % 2)) % 2 === 0;
          board.data.fill(white ? 255 : 0, i * 4, i * 4 + 3);
          board.data[i * 4 + 3] = 255;
        }
        context.putImageData(board, 0, 0);
        if ((left -= 1) > 0) requestAnimationFrame(paint);
      };
      requestAnimationFrame(paint);
    },
    [count, where] as const,
  );
  await frames(page);
}

/**
 * How many pixels of the screen are not the square of the chessboard that is there, in the part of
 * the screen from `left`, `top` to `right`, `bottom`: the whole screen by default.
 */
export async function wrongPixels(
  page: Page,
  { left = 0, top = 0, right = Infinity, bottom = Infinity } = {},
) {
  const { width, height, pixels } = await picture(page);
  const wrong = pixels.filter((colour, i) => {
    const [x, y] = [(i % width) - left, Math.floor(i / width) - top];
    if (x < 0 || y < 0 || x >= right - left || y >= bottom - top) return false;
    return colour !== ((x + y) % 2 === 0 ? 0xffffff : 0);
  });
  return { width, height, wrong: wrong.length };
}

/**
 * How many copies of a hard picture to hold on one canvas. Safari smooths a pattern that it enlarges, whatever
 * `imageSmoothingEnabled` says, and never a canvas.
 */
export type Copies = readonly [across: number, down: number];

/** The most pixels of a canvas of copies: 16 MB. */
const MOST = 4_194_304;
/** Its longest side. */
const LONGEST = 32_768;

/** The answer of the browser, for the page. */
let smooths: boolean | undefined;

/** This browser smooths a pattern that it enlarges. Two colours, four times as large, say it. */
export function smoothsPatterns(page: Document): boolean {
  if (smooths !== undefined) return smooths;
  smooths = false;
  const [file, screen] = [page.createElement("canvas"), page.createElement("canvas")];
  try {
    [file.width, file.height, screen.width, screen.height] = [2, 1, 8, 1];
    file.getContext("2d")?.fillRect(0, 0, 1, 1);
    const context = screen.getContext("2d");
    const pattern = context?.createPattern(file, "repeat");
    if (!context || !pattern) return smooths;
    pattern.setTransform({ a: 4 });
    context.imageSmoothingEnabled = false;
    context.fillStyle = pattern;
    context.fillRect(0, 0, 8, 1);
    // Far from clear and from black: a browser that hides its canvas changes the values a little.
    const { data } = context.getImageData(0, 0, 8, 1);
    smooths = data.some((value, i) => i % 4 === 3 && value > 63 && value < 192);
  } catch {
    // It keeps the pattern.
  } finally {
    file.width = screen.width = 0;
  }
  return smooths;
}

/**
 * The copies to hold for a look that needs `needed` of them, each of `w` by `h` pixels. Not less than `held`, and a
 * power of two: a look that changes its size at each frame keeps its canvas. Too many: `needed`, or nothing.
 */
export function copiesOf(w: number, h: number, needed: Copies, held: Copies): Copies | undefined {
  const round = (count: number): number => 2 ** Math.ceil(Math.log2(count));
  const rounded = [round(needed[0]), round(needed[1])] as const;
  const kept = [Math.max(held[0], rounded[0]), Math.max(held[1], rounded[1])] as const;
  return [kept, rounded, needed].find(
    ([across, down]) => w * across * h * down <= MOST && Math.max(w * across, h * down) <= LONGEST,
  );
}

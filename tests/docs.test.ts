import { expect, it } from "vitest";
import { readText } from "./support/repo.js";

it.each(["index.md", "api/errors.md", "api/hud.md"])(
  "%s shows the same code in the two languages",
  (page) => {
    const code = (file: string) => readText(file).match(/^```\w+\n.*?^```/gms) ?? [];
    const anchors = (file: string) => readText(file).match(/\{#.*?\}/g) ?? [];
    const [en, fr] = [`docs/${page}`, `docs/fr/${page}`];
    expect(code(en).length + anchors(en).length).toBeGreaterThan(0);
    expect(code(fr)).toEqual(code(en));
    expect(anchors(fr)).toEqual(anchors(en));
  },
);

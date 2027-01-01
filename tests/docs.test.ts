import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import site from "../docs/.vitepress/config.js";
import { readText } from "./support/repo.js";

it.each(["index.md", "api/backdrop.md", "api/errors.md", "api/hud.md", "api/visual.md"])(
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

it.each([
  ["root", "docs/", "/"],
  ["fr", "docs/fr/", "/fr/"],
])("the menu of the site has every page of the language %s once", (locale, folder, base) => {
  const sidebar = site.locales?.[locale]?.themeConfig?.sidebar;
  const links: string[] = (Array.isArray(sidebar) ? sidebar : [])
    .flatMap((group) => group.items ?? [])
    .map((item) => String(item.link));
  const pages = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".md") && !/^(?:fr|\.vitepress)\//.test(name))
    .map((name) => base + name.replace(/(?:index)?\.md$/, ""));
  expect(pages).toContain(`${base}api/visual`);
  expect(links.sort()).toEqual(pages.sort());
});

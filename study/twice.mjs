// The test of the cost of a map, as it is, then with each map drawn twice by a change of the source.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const play = (name) => {
  const { status } = spawnSync("pnpm", ["exec", "playwright", "test", "-c", "study/cost.config.ts"], { stdio: "inherit" });
  console.log(`STUDY end: ${name}: ${status === 0 ? "green" : "red"}`);
};
play("as it is");
const file = "src/backdrops.ts";
const line = "      painter.draw(context, view, side);";
const text = readFileSync(file, "utf8");
if (!text.includes(line)) throw new Error("no such line");
writeFileSync(file, text.replace(line, `${line}\n${line}`));
if (spawnSync("pnpm", ["build"], { stdio: "inherit" }).status !== 0) throw new Error("no build");
play("drawn twice");

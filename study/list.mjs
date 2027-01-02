// The three WebKit suites of the CI, to their end even when one is red, and what the graphics card did in each.
import { spawnSync } from "node:child_process";

console.log(`STUDY way: ${process.env.ONE_FOR_ALL ? "one browser for all" : "one browser for each page"}`);
const play = (...args) => {
  const from = new Date();
  const { status } = spawnSync("pnpm", args, { stdio: "inherit" });
  const seconds = Math.round((Date.now() - from) / 1000);
  const what = 'eventMessage CONTAINS "GPU hang" OR eventMessage CONTAINS "Execution of the command buffer"';
  const log = spawnSync("log", ["show", "--last", `${seconds + 1}s`, "--style", "compact", "--predicate", what], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  }).stdout;
  const count = (word) => log?.split(word).length - 1;
  console.log(`STUDY list ${args.join(" ")}: ${status} in ${seconds} s, hangs ${count("GPU hang:")}, refused ${count("Ignored (")}`);
};
play("run", "test:e2e", "--project=webkit");
play("add", "-D", "@gwenjs/cli");
play("run", "test:drawing", "--project=webkit");
play("run", "test:backdrop", "--project=webkit");

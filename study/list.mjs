// The three WebKit suites of the CI, to their end even when one is red.
import { spawnSync } from "node:child_process";

const play = (...args) => {
  const from = Date.now();
  const { status } = spawnSync("pnpm", args, { stdio: "inherit" });
  console.log(
    `STUDY list ${args.join(" ")}: ${status} in ${Math.round((Date.now() - from) / 1000)} s`,
  );
};
play("run", "test:e2e", "--project=webkit");
play("add", "-D", "@gwenjs/cli");
play("run", "test:drawing", "--project=webkit");
play("run", "test:backdrop", "--project=webkit");

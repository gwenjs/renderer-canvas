// node study/run.mjs <browsers>: that many new WebKits. Each plays the three tests that a browser of the CI plays first.
// The first one is started by the suite itself, as on the CI: the machine has played nothing before.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";

const count = Number(process.argv[2]);
const out = "study-out";
mkdirSync(out, { recursive: true });
const NAMES = "cover its drawn tiles|draws no backdrop has nothing|turned by 0.02";
const play = (config, n) => {
  const from = new Date();
  const run = spawnSync(
    "node_modules/.bin/playwright",
    [
      "test",
      "-c",
      config,
      "--project=webkit",
      "backdrop-entry",
      "backdrop-turn",
      "-g",
      NAMES,
      "--output",
      `${out}/results-${n}`,
    ],
    {
      encoding: "utf8",
      maxBuffer: 1 << 28,
      env: { ...process.env, DEBUG: "pw:browser" },
      timeout: 240_000,
      killSignal: "SIGTERM",
    },
  );
  const text = `${run.stdout}\n${run.stderr}`;
  const red = run.status !== 0;
  const times = [...run.stdout.matchAll(/\((\d[\d.]*m?s)\)/g)].map(([, time]) => time).join(" ");
  const line = `STUDY browser ${n}: ${red ? "RED" : "green"} (${run.status}) in ${Math.round((Date.now() - from) / 1000)} s, tests ${times}`;
  console.log(line);
  for (const [state] of run.stdout.matchAll(/STUDY_STATE .*/g))
    console.log(red ? state : state.slice(0, 700));
  appendFileSync(
    `${out}/browsers.log`,
    `==== ${line}\n${red ? text : (run.stdout.match(/STUDY_STATE .*/g) ?? []).join("\n")}\n`,
  );
  if (red && process.platform === "darwin") {
    const seconds = Math.ceil((Date.now() - from) / 1000) + 2;
    const log = spawnSync(
      "log",
      [
        "show",
        "--last",
        `${seconds}s`,
        "--style",
        "compact",
        "--info",
        "--predicate",
        'process CONTAINS "WebKit" OR process CONTAINS "Playwright" OR eventMessage CONTAINS "WebKit.GPU" OR (process == "kernel" AND (eventMessage CONTAINS "memorystatus" OR eventMessage CONTAINS "AGX" OR eventMessage CONTAINS "GPU"))',
      ],
      { encoding: "utf8", maxBuffer: 1 << 28 },
    );
    writeFileSync(`${out}/macos-${n}.log`, `${log.stdout}\n${log.stderr}`);
    writeFileSync(
      `${out}/processes-${n}.txt`,
      execFileSync("ps", ["-axo", "pid,lstart,%cpu,rss,command"]),
    );
  }
  return red;
};

const reds = [];
if (play("tests/e2e/playwright.config.ts", 1)) reds.push(1);
const games = [
  ["app-empty", 4190],
  ["app-board", 4191],
  ["app-hud", 4195],
  ["app-embedded", 4196],
  ["app-linked", 4194, "dev"],
  ["app-backdrop", 4198],
  ["app-level", 4199],
].map(([name, port, ...rest]) => {
  const game = spawn("node", ["scripts/e2e-game.mjs", name, String(port), ...rest], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const ready = new Promise((done, failed) => {
    game.stdout.on("data", (text) => String(text).includes("The game is ready") && done());
    game.on("exit", (code) => failed(new Error(`${name} stopped: ${code}`)));
  });
  return { game, ready };
});
await Promise.all(games.map(({ ready }) => ready));
const until = Date.now() + 14 * 60_000;
let n = 1;
while (n < count && Date.now() < until)
  if (play("study/playwright.config.ts", (n += 1))) reds.push(n);
console.log(`STUDY end: ${n} browsers, ${reds.length} red: ${reds.join(" ")}`);
for (const { game } of games) {
  game.removeAllListeners("exit");
  game.kill("SIGTERM");
}
process.exit(0);

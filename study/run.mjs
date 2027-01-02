// node study/run.mjs <browsers>: that many new WebKits. Each plays the three tests that a browser of the CI plays first.
// The first one is started by the suite itself, as on the CI: the machine has played nothing before.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";

const count = Number(process.argv[2]);
const out = "study-out";
mkdirSync(out, { recursive: true });
// What the browser of the CI does, or the same with one thing less: three machines for each.
const WAYS = ["as on the CI", "no trace", "the last test alone", "no WebGL"];
const way = WAYS[Math.floor((Number(process.env.PART ?? 1) - 1) / 3)];
console.log(`STUDY way: ${way}`);
const NAMES =
  way === WAYS[2]
    ? "turned by 0.02"
    : "cover its drawn tiles|draws no backdrop has nothing|turned by 0.02";

/** What macOS wrote since a moment, in its own time. */
const macos = (from, predicate, ...more) => {
  const local = new Date(from.getTime() - from.getTimezoneOffset() * 60_000).toISOString();
  const start = local.slice(0, 19).replace("T", " ");
  const args = ["show", "--start", start, "--style", "compact", ...more, "--predicate", predicate];
  return spawnSync("log", args, { encoding: "utf8", maxBuffer: 1 << 28 }).stdout;
};

const play = (config, n) => {
  const from = new Date();
  const args = [
    "test",
    "-c",
    config,
    "--project=webkit",
    "backdrop-entry",
    "backdrop-turn",
    "-g",
    NAMES,
  ];
  args.push("--output", `${out}/results-${n}`);
  if (way === WAYS[1]) args.push("--trace", "off");
  const run = spawnSync("node_modules/.bin/playwright", args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    env: { ...process.env, DEBUG: "pw:browser", NO_WEBGL: way === WAYS[3] ? "1" : "" },
    timeout: 240_000,
    killSignal: "SIGTERM",
  });
  const red = run.status !== 0;
  const times = [...run.stdout.matchAll(/\((\d[\d.]*m?s)\)/g)].map(([, time]) => time).join(" ");
  const line = `STUDY browser ${n}: ${red ? "RED" : "green"} (${run.status}) in ${Math.round((Date.now() - from) / 1000)} s, tests ${times}`;
  console.log(line);
  const states = run.stdout.match(/STUDY_STATE .*/g) ?? [];
  if (red) console.log(states.join("\n"));
  const text = red ? `${run.stdout}\n${run.stderr}` : states.join("\n");
  appendFileSync(`${out}/browsers.log`, `==== ${line}\n${text}\n`);
  if (process.platform !== "darwin") return red;
  if (red) {
    const all = 'process CONTAINS "WebKit" OR process CONTAINS "Playwright" OR process == "kernel"';
    writeFileSync(`${out}/macos-${n}.log`, macos(from, all, "--info"));
  }
  // Also of the green ones: does the graphics card stop there too?
  const card = macos(
    from,
    'eventMessage CONTAINS "GPU hang" OR eventMessage CONTAINS "Execution of the command buffer"',
  ).split("\n");
  const opened = /"opened":"([^"]+)"/.exec(run.stdout)?.[1];
  const zero = opened ? new Date(opened) : from;
  const of = (word) =>
    card
      .filter((one) => one.includes(word))
      .map((one) => new Date(one.slice(0, 23).replace(" ", "T")) - zero);
  const [hangs, caused, ignored] = [of("GPU hang:"), of("Caused GPU"), of("Ignored (")];
  console.log(
    `STUDY card ${n}: ${red ? "RED" : "green"}, hangs ${hangs.length} [${hangs[0]} to ${hangs.at(-1)}], caused ${caused}, ignored ${ignored.length} [${ignored[0]} to ${ignored.at(-1)}], ms after the last page opened, ${zero - from} ms after the start`,
  );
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

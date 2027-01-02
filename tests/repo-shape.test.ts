import { spawnSync } from "node:child_process";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import e2e from "./e2e/playwright.config.js";
import { isRecord, readJson, readText, sources } from "./support/repo.js";

const STACK_PIN = /^1\.0\.0-integration\.\d{14}\.g[0-9a-f]{7}$/;

/** Every module a file names: static, side-effect and dynamic imports, exports and import types. */
function specifiers(file: string): string[] {
  return ts.preProcessFile(readText(file)).importedFiles.map((entry) => entry.fileName);
}

describe("repository shape", () => {
  it("package.json names @gwenjs/renderer-canvas, a plugin under MPL-2.0 that ships dist and LICENSE only", () => {
    const manifest = readJson("package.json");
    expect(manifest).toMatchObject({
      name: "@gwenjs/renderer-canvas",
      license: "MPL-2.0",
      sideEffects: false,
      files: ["dist", "LICENSE"],
      gwen: { type: "plugin" },
    });
    expect(manifest).not.toHaveProperty("private");
  });

  it("the package installs nothing: every @gwenjs package it uses is a peer", () => {
    const manifest = readJson("package.json");
    expect(manifest).toHaveProperty("peerDependencies");
    expect(manifest).not.toHaveProperty("dependencies");
    expect(manifest).not.toHaveProperty("optionalDependencies");
  });

  it("devDependencies pin every @gwenjs package to one stack version", () => {
    const dev = readJson("package.json").devDependencies;
    const pins = Object.entries(isRecord(dev) ? dev : {})
      .filter(([name]) => name.startsWith("@gwenjs/"))
      .map(([, version]) => String(version));
    expect(new Set(pins).size).toBe(1);
    expect(pins[0]).toMatch(STACK_PIN);
  });

  it("src names no kit and no other plugin: only its own files, the framework and the #gwen entries", () => {
    const allowed = /^(?:\.{1,2}\/|@gwenjs\/(?:kit|renderer-core|schema)(?:\/|$)|#gwen\/)/;
    const files = sources("src");
    expect(files).toContain("src/index.ts");
    const foreign = files.flatMap((file) =>
      specifiers(file)
        .filter((name) => !allowed.test(name))
        .map((name) => `${file}: ${name}`),
    );
    expect(foreign).toEqual([]);
  });

  // The next ones read the text of the workflows and of the config. They do not prove a GitHub run.
  it("CI runs on every pull request and calls the conformance job of official plugins", () => {
    const ci = readText(".github/workflows/ci.yml");
    expect(ci).toMatch(/^ {2}pull_request:$/m);
    expect(ci).not.toMatch(/pull_request:\s*\n\s*branches:/);
    expect(ci).toContain("uses: gwenjs/gwen/.github/workflows/plugin-conformance.yml@v1-alpha");
    expect(ci).toContain("needs: [lint, conformance, e2e]");
  });

  /** The jobs of the browser specs: the id, the browser, the machine, and the files when it plays a part. */
  const jobs = () =>
    Array.from(
      readText(".github/workflows/ci.yml").matchAll(
        /^ +- \{ id: ([\w-]+), name: ".+", browser: (\w+), os: (\S+?)(?:, files: "(.+)")? \}$/gm,
      ),
      ([, id = "", browser = "", os = "", files = ""]) => ({ id, browser, os, files }),
    );

  it("CI plays the specs in each browser, with WebKit alone on macOS, in two jobs", () => {
    const ci = readText(".github/workflows/ci.yml");
    expect(jobs().map(({ id, browser, os }) => [id, browser, os])).toEqual([
      ["chromium", "chromium", "ubuntu-latest"],
      ["firefox", "firefox", "ubuntu-latest"],
      ["webkit-maps", "webkit", "macos-latest"],
      ["webkit-pictures", "webkit", "macos-latest"],
    ]);
    const browsers = new Set(jobs().map(({ browser }) => browser));
    expect([...browsers]).toEqual(e2e.projects?.map(({ name }) => name));
    expect(ci).toContain('pnpm run test:e2e --project=${{ matrix.browser }} ${{ matrix.files }}"');
    for (const suite of ["drawing", "backdrop"])
      expect(ci).toContain(`pnpm run test:${suite} --project=\${{ matrix.browser }}`);
    // Two jobs cannot send their results under one name.
    expect(ci).toContain("name: e2e-results-${{ matrix.id }}\n");
  });

  it("the two WebKit jobs play the whole list together, and no test twice", () => {
    const list = (files: string): string[] => {
      const config = ["-c", "tests/e2e/playwright.config.ts", "--project=webkit", "--list"];
      const args = ["test", ...config, ...files.split(" ").filter(Boolean)];
      const { stdout } = spawnSync("node_modules/.bin/playwright", args, { encoding: "utf8" });
      return stdout.split("\n").filter((line) => line.includes("[webkit]"));
    };
    const parts = jobs().filter(({ browser }) => browser === "webkit");
    expect(parts.length).toBe(2);
    const whole = list("");
    expect(whole.length).toBeGreaterThan(90);
    expect(parts.flatMap(({ files }) => list(files)).sort()).toEqual(whole.sort());
  }, 60_000);

  it("CI Status is green when each job is, and never when one failed, was cancelled, was skipped or is not there", () => {
    const ci = readText(".github/workflows/ci.yml");
    const status = ci.slice(ci.indexOf("  ci-status:\n"));
    expect(status).toContain("    if: always()\n");
    const script = status.slice(status.indexOf("run: |\n") + 7);
    const exit = (results: Record<string, string>): number | null =>
      spawnSync("bash", [
        "-ec",
        script.replace(/\$\{\{ needs\.(\w+)\.result \}\}/g, (_, job: string) => results[job] ?? ""),
      ]).status;
    const green = { lint: "success", conformance: "success", e2e: "success" };
    expect(exit(green)).toBe(0);
    for (const job of Object.keys(green))
      for (const result of ["failure", "cancelled", "skipped", ""])
        expect(exit({ ...green, [job]: result }), `${job}: "${result}"`).toBe(1);
  });

  it("the first release is 0.1.0, and release-please then follows the version of package.json", () => {
    const config = readJson("release-please-config.json");
    // Without it, release-please makes the first release 1.0.0.
    expect(config).toHaveProperty("initial-version", "0.1.0");
    expect(config).toHaveProperty(["packages", ".", "package-name"], "@gwenjs/renderer-canvas");
    const { version } = readJson("package.json");
    expect(readJson(".release-please-manifest.json")).toEqual({ ".": version });
  });

  it("only a push on main of this repository starts a release", () => {
    const release = readText(".github/workflows/release.yml").replace(/\s+/g, " ");
    expect(release).toContain("on: workflow_run:");
    expect(release).toContain("branches: [main]");
    // `branches` reads the name of the head: a branch of a fork can be named main too.
    expect(release).toContain(
      "release-please: name: Release Please runs-on: ubuntu-latest if: >- " +
        "github.event.workflow_run.conclusion == 'success' && " +
        "github.event.workflow_run.event == 'push' && " +
        "github.event.workflow_run.head_repository.full_name == github.repository permissions:",
    );
  });

  it("only main puts the site online, and a pull request still builds it", () => {
    const docs = readText(".github/workflows/deploy-docs.yml");
    const main = "if: github.ref == 'refs/heads/main'";
    const [build = "", deploy = ""] = docs.slice(docs.indexOf("  build:\n")).split("  deploy:\n");
    expect(deploy.split("\n")[0]?.trim()).toBe(main);
    const lines = build.split("\n");
    for (const action of ["actions/configure-pages@", "actions/upload-pages-artifact@"]) {
      const at = lines.findIndex((line) => line.includes(action));
      expect(lines[at - 1]?.trim(), action).toBe(main);
    }
    expect(docs).toMatch(/^ {2}pull_request:$/m);
    expect(build).not.toMatch(/^ {4}if:/m);
  });
});

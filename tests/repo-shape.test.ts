import ts from "typescript";
import { describe, expect, it } from "vitest";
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

  // It reads the text of the workflow. It does not prove a GitHub run.
  it("CI runs on every pull request and calls the conformance job of official plugins", () => {
    const ci = readText(".github/workflows/ci.yml");
    expect(ci).toMatch(/^ {2}pull_request:$/m);
    expect(ci).not.toMatch(/pull_request:\s*\n\s*branches:/);
    expect(ci).toContain("uses: gwenjs/gwen/.github/workflows/plugin-conformance.yml@v1-alpha");
    expect(ci).toContain("needs: [lint, conformance, e2e]");
  });
});

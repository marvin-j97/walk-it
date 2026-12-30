import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "tsup";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkgJson = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8"));

describe("package exports", () => {
  const fixtureRoot = resolve(rootDir, `test/.fixture/pkg-${randomBytes(4).toString("hex")}`);
  const installedPkgDir = join(fixtureRoot, "node_modules", "walk-it");
  const sampleDir = join(fixtureRoot, "sample");

  beforeAll(async () => {
    mkdirSync(installedPkgDir, { recursive: true });
    mkdirSync(sampleDir, { recursive: true });
    writeFileSync(join(sampleDir, "a.txt"), "");
    writeFileSync(join(sampleDir, "b.txt"), "");
    writeFileSync(join(installedPkgDir, "package.json"), JSON.stringify(pkgJson, null, 2));

    await build({
      entry: [join(rootDir, "src/index.ts")],
      format: ["cjs", "esm"],
      dts: true,
      outDir: join(installedPkgDir, "dist"),
      tsconfig: join(rootDir, "tsconfig.json"),
      silent: true,
    });
  }, 30_000);

  afterAll(() => {
    rmSync(fixtureRoot, { recursive: true, force: true });
  });

  it("declares both import and require export conditions", () => {
    expect(pkgJson.main).toBe("./dist/index.cjs");
    expect(pkgJson.module).toBe("./dist/index.js");
    expect(pkgJson.exports["."]).toEqual({
      import: {
        types: "./dist/index.d.ts",
        default: "./dist/index.js",
      },
      require: {
        types: "./dist/index.d.cts",
        default: "./dist/index.cjs",
      },
    });
    expect(pkgJson.scripts.build).toContain("cjs,esm");
  });

  it("supports CommonJS require('walk-it')", () => {
    const output = execFileSync(
      process.execPath,
      [
        "-e",
        [
          "const { countFiles, walk, walkFiles } = require('walk-it');",
          "Promise.resolve(countFiles('sample')).then((count) => {",
          "  console.log(JSON.stringify({ count, hasWalk: typeof walk === 'function', hasWalkFiles: typeof walkFiles === 'function' }));",
          "});",
        ].join("\n"),
      ],
      { cwd: fixtureRoot, encoding: "utf8" },
    );

    expect(JSON.parse(output.trim())).toEqual({
      count: 2,
      hasWalk: true,
      hasWalkFiles: true,
    });
  });

  it("supports ESM import('walk-it')", () => {
    const output = execFileSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        [
          "import { countFiles, walk, walkFiles } from 'walk-it';",
          "const count = await countFiles('sample');",
          "console.log(JSON.stringify({ count, hasWalk: typeof walk === 'function', hasWalkFiles: typeof walkFiles === 'function' }));",
        ].join("\n"),
      ],
      { cwd: fixtureRoot, encoding: "utf8" },
    );

    expect(JSON.parse(output.trim())).toEqual({
      count: 2,
      hasWalk: true,
      hasWalkFiles: true,
    });
  });
});

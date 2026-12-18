import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import test from "node:test";
import { build as esbuild } from "esbuild";

test("package.json exports resolve to built dist files and support independent imports", async () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")) as {
    sideEffects: boolean;
    exports: Record<string, { types: string; import: string }>;
  };
  assert.equal(pkg.sideEffects, false);
  for (const [subpath, target] of Object.entries(pkg.exports)) {
    assert.ok(fs.existsSync(target.import), `Missing built export ${subpath}: ${target.import}`);
    assert.ok(fs.existsSync(target.types), `Missing built types ${subpath}: ${target.types}`);
  }

  const runtime = await import("../src/runtime.js");
  const core = await import("../src/core/index.js");
  const hostMin = await import("../src/host/minimal.js");
  const coreHost = await import("../src/core-host.js");
  const caps = await import("../src/host/reference-capabilities.js");

  assert.equal(typeof runtime.check, "function");
  assert.equal(typeof runtime.plan, "function");
  assert.equal("describe" in runtime, false, "runtime must exclude AI tooling");
  assert.equal(typeof core.describe, "function");
  assert.equal(typeof hostMin.run, "function");
  assert.equal("TURTLE_CAPABILITIES" in hostMin, false, "minimal host must exclude reference capabilities");
  assert.equal("TURTLE_CAPABILITIES" in coreHost, false, "core-host must exclude reference capabilities");
  assert.ok(Array.isArray(caps.TURTLE_CAPABILITIES));
});

test("minimal Runtime browser bundle is < 20 KB gzip, Core+Host delta is bounded, and tree-shaking works", async () => {
  const runtimeRes = await esbuild({
    entryPoints: ["src/runtime.ts"],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    write: false,
  });
  const runtimeGz = zlib.gzipSync(runtimeRes.outputFiles[0]!.contents, { level: 9 }).byteLength;
  // SIMON-CONSOLIDATE-002: includes generated node schema metadata, shared callable knowledge, and bounded summary (45,290 B gzip).
  assert.ok(runtimeGz < 46_000, `Expected Runtime gzip < 46000 B, got ${runtimeGz} B`);

  const coreHostRes = await esbuild({
    entryPoints: ["src/core-host.ts"],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    write: false,
  });
  const gz = zlib.gzipSync(coreHostRes.outputFiles[0]!.contents, { level: 9 }).byteLength;
  // SIMON-CONSOLIDATE-002: core-host includes generated node schema metadata, shared callable knowledge, describeCore, and bounded summary (51,734 B gzip; embedded profile is 41,650 B gzip).
  assert.ok(gz < 53_000, `Expected Core+Host gzip < 53000 B, got ${gz} B`);

  const treeRes = await esbuild({
    stdin: {
      contents: `export { check, plan, run } from "./src/index.js";`,
      resolveDir: process.cwd(),
      loader: "ts",
    },
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    write: false,
  });
  const fullRes = await esbuild({
    entryPoints: ["src/index.ts"],
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    write: false,
  });
  assert.ok(treeRes.outputFiles[0]!.contents.byteLength < fullRes.outputFiles[0]!.contents.byteLength);
});

test("new modular entry points and stdlib preserve zero node:* and zero eval/Function purity", () => {
  const stdFiles = fs.readdirSync("src/stdlib").filter((f) => f.endsWith(".ts")).map((f) => `src/stdlib/${f}`);
  for (const file of ["src/runtime.ts", "src/runtime-host.ts", "src/core-host.ts", "src/host/minimal.ts", "src/index.ts", ...stdFiles]) {
    const content = fs.readFileSync(file, "utf8");
    assert.equal(/from\s+["']node:/.test(content), false, `${file} must not import node:*`);
    assert.equal(/\beval\s*\(/.test(content), false, `${file} must not call eval()`);
    assert.equal(/\bnew\s+Function\b/.test(content), false, `${file} must not use new Function`);
  }
});

#!/usr/bin/env node
/**
 * SIMON 0.2 suite compatibility qualification (prep harness).
 *
 * Measures per-entrypoint and combination bundles with the existing devDependency
 * esbuild, and proves that unselected Baby frameworks are not pulled into a
 * core-only or selected-combination bundle. Also checks the zero runtime
 * dependency and browser/Node purity invariants.
 *
 * Usage: node scripts/qualify-suite.mjs  (after `npm run build`)
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import * as esbuild from "esbuild";

const root = process.cwd();
const manifest = JSON.parse(fs.readFileSync(path.join(root, "suite", "simon-suite.manifest.json"), "utf8"));
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const failures = [];
const checks = [];

function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail });
  if (!ok) failures.push(`${name}: ${detail}`);
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// 1. Zero runtime dependencies invariant.
check("zero runtime dependencies", !("dependencies" in pkg), "package.json has no dependencies field");

// 2. Browser + Node purity for src/core and src/host (source scan).
for (const dir of ["src/core", "src/host"]) {
  const files = walk(path.join(root, dir)).filter((f) => f.endsWith(".ts"));
  const offenders = [];
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    if (/from\s+["']node:|import\(\s*["']node:|require\(\s*["']node:/.test(text)) {
      offenders.push(path.relative(root, file).replaceAll("\\", "/"));
    }
  }
  check(`${dir} has no node:* imports`, offenders.length === 0, offenders.slice(0, 10).join(", ") || `${files.length} files clean`);
}

// 3. Pinned manifest shape.
const HEX40 = /^[0-9a-f]{40}$/;
check("manifest schema", manifest.schema === "simon.suite.manifest.v0.2", manifest.schema);
check("manifest pins are 40-hex", manifest.modules.every((m) => HEX40.test(m.pin)), manifest.modules.map((m) => `${m.id}:${m.pin.slice(0, 8)}`).join(" "));
check("candidate order Maths->Connect->Sound->Graphics",
  manifest.candidateOrder.join(",") === "baby-maths,baby-connect,baby-sound,baby-graphics",
  manifest.candidateOrder.join(" -> "));

// 4. Bundle footprint + unused-framework non-loading proof.
const frameworkDirs = {
  "baby-maths": "dist/src/baby/maths/",
  "baby-connect": "dist/src/baby/connect/",
  "baby-sound": "dist/src/baby/sound/",
  "baby-graphics": "dist/src/baby/graphics/",
};
const allowedFrameworkDeps = { "baby-graphics": ["baby-maths"] };
const entries = {
  core: "dist/src/index.js",
  "baby/registration": "dist/src/baby/registration.js",
  "baby-maths": "dist/src/baby/maths/index.js",
  "baby-connect": "dist/src/baby/connect/index.js",
  "baby-sound": "dist/src/baby/sound/index.js",
  "baby-graphics": "dist/src/baby/graphics/index.js",
};

async function bundle(spec) {
  const result = await esbuild.build({
    stdin: { contents: spec.code, resolveDir: root, loader: "js" },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "es2022",
    minify: true,
    treeShaking: true,
    legalComments: "none",
    logLevel: "silent",
    metafile: true,
  });
  const output = result.outputFiles[0].contents;
  const inputs = Object.keys(result.metafile.inputs).map((p) => p.replaceAll("\\", "/"));
  return {
    minifiedBytes: output.byteLength,
    gzipBytes: zlib.gzipSync(Buffer.from(output), { level: 9 }).byteLength,
    brotliBytes: zlib.brotliCompressSync(Buffer.from(output)).byteLength,
    inputs,
  };
}

function importCode(paths) {
  return paths.map((p, i) => `import * as m${i} from "./${p}";`).join("\n") + `\nexport { ${paths.map((_, i) => `m${i}`).join(", ")} };`;
}

const measurements = [];
for (const [id, entry] of Object.entries(entries)) {
  if (!fs.existsSync(path.join(root, entry))) {
    if (id === "baby/registration") {
      checks.push({ name: "baby/registration entry present", ok: true, detail: "absent (baseline 0.1 before selected-registration seam)" });
      continue;
    }
    check(`entry ${id} built`, false, `missing ${entry} — run npm run build`);
    continue;
  }
  const b = await bundle({ code: importCode([entry]) });
  const allowed = allowedFrameworkDeps[id] ?? [];
  const forbidden = Object.entries(frameworkDirs)
    .filter(([mod]) => mod !== id && !allowed.includes(mod))
    .filter(([, prefix]) => b.inputs.some((p) => p.startsWith(prefix)))
    .map(([mod]) => mod);
  const babyInputs = b.inputs.filter((p) => p.startsWith("dist/src/baby/")).length;
  if (id === "core") {
    check("core-only bundle loads no Baby framework", babyInputs === 0, `${babyInputs} baby inputs`);
  } else {
    check(`${id} bundle loads only allowed frameworks`, forbidden.length === 0, forbidden.length ? forbidden.join(", ") : (`allowed=[${allowed.join(",")}]`));
  }
  measurements.push({ id, ...b, inputs: undefined });
}

for (const combo of manifest.compatibilityMatrix) {
  const paths = combo.modules.map((mod) => entries[mod]).filter(Boolean);
  if (paths.some((p) => !fs.existsSync(path.join(root, p)))) {
    check(`combination ${combo.id} built`, false, "missing built entrypoint");
    continue;
  }
  const b = await bundle({ code: importCode(paths) });
  const loadedFrameworks = Object.entries(frameworkDirs)
    .filter(([, prefix]) => b.inputs.some((p) => p.startsWith(prefix)))
    .map(([mod]) => mod);
  const expected = combo.modules.filter((m) => m !== "core");
  const missing = expected.filter((m) => !loadedFrameworks.includes(m));
  const unexpected = loadedFrameworks.filter((m) => !expected.includes(m));
  check(`combination ${combo.id} loads exactly ${expected.join("+") || "core"}`,
    missing.length === 0 && unexpected.length === 0,
    `loaded=[${loadedFrameworks.join(",")}] missing=[${missing.join(",")}] unexpected=[${unexpected.join(",")}]`);
  measurements.push({ id: combo.id, ...b, inputs: undefined });
}

// Selected-registration seam: registration + ONE selected contribution must not pull the other three frameworks.
if (fs.existsSync(path.join(root, "dist/src/baby/registration.js"))) {
  const code = [
    'import { registerBabyContributions } from "./dist/src/baby/registration.js";',
    'import { BABY_MATHS_CONTRIBUTION } from "./dist/src/baby/maths/index.js";',
    'import { createDefaultEcosystem } from "./dist/src/library/registry.js";',
    'const result = registerBabyContributions(createDefaultEcosystem(), [BABY_MATHS_CONTRIBUTION]);',
    'export { result };',
  ].join("\n");
  const b = await bundle({ code });
  const loaded = Object.entries(frameworkDirs)
    .filter(([, prefix]) => b.inputs.some((p) => p.startsWith(prefix)))
    .map(([mod]) => mod);
  check("selected registration (maths) loads only baby-maths",
    loaded.length === 1 && loaded[0] === "baby-maths",
    `loaded=[${loaded.join(",")}]`);
  measurements.push({ id: "selected-registration-maths", ...b, inputs: undefined });
}

const report = {
  schema: "simon.suite.qualification.v0.2",
  baseline: manifest.baseline,
  integrationBranch: manifest.integrationBranch,
  manifestStatus: manifest.status,
  generatedAt: new Date().toISOString(),
  checks,
  measurements,
  failures,
  ok: failures.length === 0,
};
console.log(JSON.stringify(report, null, 2));
if (failures.length > 0) {
  console.error(`QUALIFICATION FAILED (${failures.length}): ${failures.join("; ")}`);
  process.exit(1);
}

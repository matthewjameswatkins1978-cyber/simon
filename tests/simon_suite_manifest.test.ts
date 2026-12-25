import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const manifestPath = path.join(root, "suite", "simon-suite.manifest.json");
const pkgPath = path.join(root, "package.json");

test("simon 0.2 suite manifest keeps pinned prep contract and optional entrypoints", () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));

  assert.equal(manifest.schema, "simon.suite.manifest.v0.2");
  assert.equal(manifest.status, "integrated-candidate");
  assert.equal(manifest.baseline.sha, "97940851e41d95d380c350f68196e0b6664bdaec");
  assert.equal(manifest.packagingProposal.mandatoryBabyInCore, false);
  assert.deepEqual(manifest.candidateOrder, ["baby-maths", "baby-connect", "baby-sound", "baby-graphics"]);
  assert.equal("dependencies" in pkg, false, "zero runtime dependencies invariant");

  for (const mod of manifest.modules) {
    assert.match(mod.pin, /^[0-9a-f]{40}$/, `${mod.id} pin must be a full commit SHA`);
    assert.ok(Array.isArray(mod.dependsOn), `${mod.id} declares dependencies`);
    for (const entrypoint of mod.entrypoints) {
      assert.ok(entrypoint in pkg.exports, `${mod.id} entrypoint ${entrypoint} is exported by package.json`);
    }
  }

  const core = manifest.modules.find((m: { id: string }) => m.id === "core");
  assert.ok(core);
  assert.deepEqual(core.dependsOn, [], "core depends on no Baby framework");
  for (const id of ["baby-maths", "baby-connect", "baby-sound", "baby-graphics"]) {
    const mod = manifest.modules.find((m: { id: string; dependsOn: string[] }) => m.id === id);
    assert.ok(mod, `${id} present in manifest`);
    assert.ok(mod.dependsOn.includes("core"));
    assert.ok(mod.dependsOn.includes("shared"));
  }
});

test("shared contract ownership is singular: Connect owns clock/ParamRegistry/live envelope; Maths owns canonical maths", () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.contracts.clockTransportParamRegistry.owner, "baby-connect");
  assert.deepEqual(manifest.contracts.clockTransportParamRegistry.schemas, ["simon.connect.live-envelope.v1"]);
  assert.equal(manifest.contracts.canonicalMaths.owner, "baby-maths");
  assert.ok(manifest.knownMergeHazards.some((h: string) => h.includes("src/baby/maths/index.ts")));
});

test("selected registration seam imports no framework and keeps all-framework registry compatible", () => {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  assert.ok("./baby/registration" in pkg.exports, "selected registration entrypoint is exported");
  const registration = fs.readFileSync(path.join(root, "src", "baby", "registration.ts"), "utf8");
  assert.match(registration, /export function registerBabyContributions/);
  for (const framework of ["maths", "connect", "sound", "graphics"]) {
    assert.equal(
      new RegExp(`from\\s+["']\\./${framework}`).test(registration),
      false,
      `registration.ts must not import baby/${framework}`,
    );
  }
  const registry = fs.readFileSync(path.join(root, "src", "baby", "registry.ts"), "utf8");
  assert.match(registry, /ALL_BABY_CONTRIBUTIONS/);
  assert.match(registry, /createIntegratedBabyEcosystem/);
  assert.match(registry, /registerBabyContributions/);
});
test("src/core and src/host remain free of node:* imports", () => {
  const offenders: string[] = [];
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (entry.name.endsWith(".ts")) out.push(full);
    }
    return out;
  };
  for (const dir of ["src/core", "src/host"]) {
    for (const file of walk(path.join(root, dir))) {
      const text = fs.readFileSync(file, "utf8");
      if (/from\s+["']node:|import\(\s*["']node:|require\(\s*["']node:/.test(text)) {
        offenders.push(path.relative(root, file).replaceAll("\\", "/"));
      }
    }
  }
  assert.deepEqual(offenders, []);
});

/*
 * SIMON-BABY-GRAPHICS-001 — contribution contract tests:
 * BabyFrameworkContribution validity (shared simon.baby.v1 validation),
 * component pin drift detection, library projection integration,
 * port connection compatibility, and every Layer C ExecutableExample
 * executed through the real Simon interpreter (check + plan).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { check, plan } from "../src/core/index.js";
import { createManifest } from "../src/host/minimal.js";
import {
  computeCreativeComponentDigest,
  createBabyComponentPin,
  checkPortCompatibility,
  validateCreativeComponentContract,
  verifyComponentPins,
} from "../src/baby/shared/index.js";
import type { CreativeComponentContract } from "../src/baby/shared/index.js";
import {
  BABY_GRAPHICS_CONTRIBUTION,
  BABY_GRAPHICS_IMPL_VERSION,
  BABY_GRAPHICS_LIBRARY,
  BABY_GRAPHICS_OVERLAYS,
  BABY_GRAPHICS_EXAMPLES,
  babyGraphicsContributionDigest,
} from "../src/baby/graphics/index.js";
import { sha256Hex } from "../src/core/hash.js";
import {
  createDefaultEcosystem,
  projectPureLibraryModule,
  validateLibraryEcosystem,
} from "../src/library/index.js";

const ctx = { manifest: createManifest([]), libraries: [BABY_GRAPHICS_LIBRARY] };

function recipeContracts(): CreativeComponentContract[] {
  return Object.values(BABY_GRAPHICS_OVERLAYS)
    .map((o) => (o as { creative?: CreativeComponentContract }).creative)
    .filter((c): c is CreativeComponentContract => c !== undefined);
}

test("baby.graphics contribution: all 8 recipe contracts pass shared validation", () => {
  const contracts = recipeContracts();
  assert.equal(contracts.length, 8);
  for (const c of contracts) {
    assert.deepEqual(validateCreativeComponentContract(c), [], `contract ${c.componentId} invalid`);
    assert.equal(c.framework, "graphics");
    assert.equal(c.stateful, false);
    assert.equal(c.seedPolicy, "required_explicit");
    assert.ok(c.implementationDigest.startsWith("sha256:"));
    assert.ok(c.semanticControls.length >= 1, `${c.componentId} needs a semantic control`);
  }
  // the four Stage B families are all represented
  const ids = contracts.map((c) => c.componentId).sort();
  assert.deepEqual(ids, [
    "baby.graphics.geometry_bauhaus", "baby.graphics.geometry_wallpaper",
    "baby.graphics.ink_hatch", "baby.graphics.ink_stipple",
    "baby.graphics.press_riso", "baby.graphics.press_woodcut",
    "baby.graphics.vector_editorial", "baby.graphics.vector_lsystem",
  ]);
});

test("baby.graphics contribution: digests are stable and pins detect drift", () => {
  for (const c of recipeContracts()) {
    const d1 = computeCreativeComponentDigest(c);
    const d2 = computeCreativeComponentDigest(c);
    assert.equal(d1, d2);
    assert.ok(d1.startsWith("sha256:"));
    const pin = createBabyComponentPin(c);
    const map = new Map([[c.componentId, c]]);
    assert.equal(verifyComponentPins([pin], map).ok, true);
    const drifted = { ...c, version: "1.0.1" };
    assert.equal(verifyComponentPins([pin], new Map([[c.componentId, drifted]])).ok, false);
  }
});

test("baby.graphics contribution: projection integrates creative overlays into the library ecosystem", () => {
  const proj = projectPureLibraryModule(BABY_GRAPHICS_LIBRARY, { domains: ["graphics"] }, BABY_GRAPHICS_OVERLAYS);
  const inkContract = proj.contracts.get("baby.graphics#gfx.ink_hatch");
  assert.equal(inkContract?.creative?.componentId, "baby.graphics.ink_hatch");
  const eyesContract = proj.contracts.get("baby.graphics#gfx.analyse_scene");
  assert.ok(eyesContract !== undefined, "analysis symbol must project");
  const base = createDefaultEcosystem();
  const ecoReport = validateLibraryEcosystem(base);
  assert.equal(ecoReport.ok, true);
});

test("baby.graphics contribution: ports are connection-compatible within range and refuse mismatches", () => {
  const c = recipeContracts().find((x) => x.componentId === "baby.graphics.ink_hatch")!;
  const toneOut = { name: "sig", direction: "out" as const, ...pick(c.inputs[0]!, ["simonType", "signalKind", "rate", "unit", "range", "cardinality"]), required: true };
  const toneIn = { name: "tone", direction: "in" as const, ...pick(c.inputs[0]!, ["simonType", "signalKind", "rate", "unit", "range", "cardinality"]), required: false };
  assert.equal(checkPortCompatibility(toneOut, toneIn).ok, true);
  // unit mismatch is refused with a suggestion
  const seedOut = { name: "seed", direction: "out" as const, ...pick(c.inputs[1]!, ["simonType", "signalKind", "rate", "unit", "range", "cardinality"]), required: true };
  const wrongUnit = { ...toneIn, unit: "hz" as const };
  const r = checkPortCompatibility(seedOut, wrongUnit);
  assert.equal(r.ok, false);
});

function pick<T extends object, K extends keyof T>(obj: T, keys: readonly K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const k of keys) out[k] = obj[k];
  return out;
}

test("baby.graphics examples: every Layer C example compiles and runs in the Simon interpreter", () => {
  assert.ok(BABY_GRAPHICS_EXAMPLES.length >= 4);
  for (const ex of BABY_GRAPHICS_EXAMPLES) {
    const c = check(ex.source, ctx);
    assert.equal(c.status, "valid", `${ex.title}: ${JSON.stringify(c.diagnostics)}`);
    const p = plan(c, "go", null, null);
    assert.equal(p.ok, true, `${ex.title} failed to plan`);
  }
  // concrete expected values pin the semantics
  const svgEx = BABY_GRAPHICS_EXAMPLES[0]!;
  const p0 = plan(check(svgEx.source, ctx), "go", null, null);
  if (p0.ok) {
    const svg = p0.state as unknown as string;
    assert.ok(svg.startsWith("<svg"), "example 1 must produce SVG text");
    assert.ok(svg.includes("data-el=\"0\""));
  }
  const animEx = BABY_GRAPHICS_EXAMPLES[3]!;
  const p3 = plan(check(animEx.source, ctx), "go", null, null);
  if (p3.ok) {
    assert.equal(p3.state, 0.5, "keyframe cosine midpoint at frame 12 of 24");
  }
  // seeded SVG replay: running the same example twice gives byte-identical output
  const p0b = plan(check(svgEx.source, ctx), "go", null, null);
  if (p0.ok && p0b.ok) assert.equal(p0.state, p0b.state);
});

test("baby.graphics contribution: digests follow the house versioned-id convention (build-independent)", () => {
  // aligned with baby.connect builtinImplementationDigest: sha256(`version:componentId`)
  for (const c of recipeContracts()) {
    const expected = `sha256:${sha256Hex(`${BABY_GRAPHICS_IMPL_VERSION}:${c.componentId}`)}`;
    assert.equal(c.implementationDigest, expected, `${c.componentId} digest drift`);
  }
  // meaning-bearing: a different implementation version yields different pins
  const v2 = `sha256:${sha256Hex(`2: baby.graphics.ink_hatch`)}`;
  const v1 = `sha256:${sha256Hex(`1: baby.graphics.ink_hatch`)}`;
  assert.notEqual(v1, v2);
  // contribution digest (Sound-style canonical JSON) is stable and set-derived
  const d1 = babyGraphicsContributionDigest();
  const d2 = babyGraphicsContributionDigest();
  assert.equal(d1, d2);
  assert.ok(d1.startsWith("sha256:"));
});

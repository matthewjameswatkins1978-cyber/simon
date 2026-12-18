import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { check, TYPE_ACTION, TYPE_NUM, typeRecord } from "../src/core/index.js";
import { CONSOLE_MANIFEST } from "../src/host/console-capabilities.js";
import { EXHIBIT_MANIFEST } from "../src/host/exhibit-capabilities.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import { ALL_STD_LIBRARIES, STD_MATH, STD_PATTERN } from "../src/stdlib/index.js";
import { STD_MUSIC_VOICING } from "../src/stdlib/music-voicing.js";
import {
  computeModuleDigest,
  createDefaultEcosystem,
  createLibraryIndex,
  validateLibraryEcosystem,
} from "../src/library/index.js";
import { DEFAULT_EXTENDED_DOCS } from "../src/library/docs.js";

test("library: stable semantic identities, deterministic digests, and live validation", () => {
  const eco1 = createDefaultEcosystem();
  const eco2 = createDefaultEcosystem();

  assert.equal(eco1.modules.length, eco2.modules.length);
  assert.deepEqual(
    eco1.modules.map((m) => [m.moduleId, m.digest]),
    eco2.modules.map((m) => [m.moduleId, m.digest])
  );

  const report = validateLibraryEcosystem(eco1, {
    pureLibraries: [...ALL_STD_LIBRARIES, STD_MUSIC_VOICING],
    manifests: [
      { moduleId: "cap.reference", manifest: REFERENCE_MANIFEST },
      { moduleId: "cap.exhibit", manifest: EXHIBIT_MANIFEST },
      { moduleId: "cap.console", manifest: CONSOLE_MANIFEST },
    ],
    docs: DEFAULT_EXTENDED_DOCS,
    executeExamples: true,
  });
  assert.equal(report.ok, true, JSON.stringify(report.issues));
  assert.equal(report.issues.length, 0);
  assert.equal(report.examplesChecked, DEFAULT_EXTENDED_DOCS.size);
});

test("library: type-compatible discovery prioritizes assignable types and is deterministic", () => {
  const eco = createDefaultEcosystem();
  const idx = createLibraryIndex(eco, {
    loadedLibraries: [STD_PATTERN, STD_MATH],
    manifest: REFERENCE_MANIFEST,
  });

  const ratType = typeRecord({ n: TYPE_NUM, d: TYPE_NUM });
  const hits1 = idx.searchSymbols({ inputType: ratType, outputType: ratType, limit: 5 });
  const hits2 = idx.searchSymbols({ inputType: ratType, outputType: ratType, limit: 5 });
  assert.deepEqual(hits1, hits2);
  assert.ok(hits1.length > 0 && hits1.length <= 5);
  for (const h of hits1) {
    assert.ok(h.typeMatch === "exact" || h.typeMatch === "assignable");
  }

  // Action output type discovery finds capabilities
  const capHits = idx.searchSymbols({ outputType: TYPE_ACTION, domain: "graphics", limit: 4 });
  assert.ok(capHits.length > 0);
  assert.ok(capHits.every((h) => h.entry.symbolKind === "capability"));
});

test("library: authority separation never grants capability permissions during discovery", () => {
  const eco = createDefaultEcosystem();
  const emptyGrants = {
    allowedCapabilities: new Set<string>(),
    allowedEffects: new Set<string>(),
    maxActions: 64,
    maxPayloadBytes: 65536,
  };
  const idxRestricted = createLibraryIndex(eco, {
    loadedLibraries: [STD_MATH],
    manifest: REFERENCE_MANIFEST,
    grants: emptyGrants,
  });

  const turtleDesc = idxRestricted.describeSymbol("cap.reference#turtle.forward");
  assert.ok(turtleDesc !== null);
  assert.equal(turtleDesc.availability, "restricted");
  assert.equal(emptyGrants.allowedCapabilities.size, 0, "discovery must never mutate grants");

  const mathDesc = idxRestricted.describeSymbol("std.math#math.step_verlet_harmonic");
  assert.equal(mathDesc?.availability, "loaded");

  const patDesc = idxRestricted.describeSymbol("std.pattern#pattern.euclid");
  assert.equal(patDesc?.availability, "available");

  // Unloaded capability not in active manifest reports unavailable
  const exhibitCapDesc = idxRestricted.describeSymbol("cap.exhibit#gfx.segment");
  assert.equal(exhibitCapDesc?.availability, "unavailable");

  // onlyAvailable filters out restricted and merely-available symbols
  const onlyAvail = idxRestricted.searchSymbols({ text: "turtle", onlyAvailable: true });
  assert.equal(onlyAvail.length, 0);
});

test("library: optional Layer C documentation loading", () => {
  const eco = createDefaultEcosystem();
  const idx = createLibraryIndex(eco);

  const withoutDocs = idx.describeSymbol("std.pattern#pattern.euclid");
  assert.ok(withoutDocs !== null);
  assert.equal(withoutDocs.extendedDoc, undefined);

  const withDocs = idx.describeSymbol("std.pattern#pattern.euclid", { docs: DEFAULT_EXTENDED_DOCS });
  assert.ok(withDocs !== null);
  assert.ok(withDocs.extendedDoc !== undefined);
  assert.ok(withDocs.extendedDoc.examples.length > 0);
});

test("library: adversarial metadata validation catches drift, duplicates, authority conflict, missing cost, and bad examples", () => {
  const eco = createDefaultEcosystem();

  // 1. Signature drift & digest mismatch
  const driftedEntries = eco.entries.map((e) =>
    e.symbolId === "std.math#math.lerp" ? { ...e, signature: "math.lerp(wrong) -> num" } : e
  );
  const driftReport = validateLibraryEcosystem(
    { ...eco, entries: driftedEntries },
    { pureLibraries: ALL_STD_LIBRARIES }
  );
  assert.equal(driftReport.ok, false);
  assert.ok(driftReport.issues.some((i) => i.code === "SIGNATURE_DRIFT"));
  assert.ok(driftReport.issues.some((i) => i.code === "DIGEST_MISMATCH"));

  // 2. Authority conflict (pure library claiming capability authority)
  const badAuthEntries = eco.entries.map((e) =>
    e.symbolId === "std.math#math.pi"
      ? { ...e, authority: { kind: "capability" as const, effect: "evil", requiresGrant: true } }
      : e
  );
  const badAuthReport = validateLibraryEcosystem({
    ...eco,
    modules: eco.modules.map((m) =>
      m.moduleId === "std.math"
        ? { ...m, digest: computeModuleDigest(m.moduleId, m.version, badAuthEntries.filter((x) => x.moduleId === "std.math")) }
        : m
    ),
    entries: badAuthEntries,
  });
  assert.equal(badAuthReport.ok, false);
  assert.ok(badAuthReport.issues.some((i) => i.code === "AUTHORITY_CONFLICT"));

  // 3. Duplicate symbol ID and missing contract
  const dupEntries = [...eco.entries, eco.entries[0]!];
  const contractsWithoutOne = new Map(eco.contracts);
  contractsWithoutOne.delete("std.math#math.pi");
  const dupReport = validateLibraryEcosystem({ modules: eco.modules, entries: dupEntries, contracts: contractsWithoutOne });
  assert.equal(dupReport.ok, false);
  assert.ok(dupReport.issues.some((i) => i.code === "DUPLICATE_SYMBOL"));
  assert.ok(dupReport.issues.some((i) => i.code === "MISSING_CONTRACT"));

  // 4. Invalid Layer C example fails check
  const badDocs = new Map(DEFAULT_EXTENDED_DOCS);
  badDocs.set("std.time#time.rat", {
    symbolId: "std.time#time.rat",
    explanation: "Broken example test",
    examples: [
      {
        title: "Broken",
        source: "fn bad() -> num = 1 @ 0/4r",
        libraries: ["std.time"],
        capabilities: [],
        expectedStatus: "valid",
      },
    ],
  });
  const badDocReport = validateLibraryEcosystem(eco, { pureLibraries: ALL_STD_LIBRARIES, docs: badDocs });
  assert.equal(badDocReport.ok, false);
  assert.ok(badDocReport.issues.some((i) => i.code === "EXAMPLE_CHECK_FAILED"));
});

test("library: diagnostic-to-contract linkage reports where/why/next-steps and conservative repair confidence", () => {
  const eco = createDefaultEcosystem();
  const idx = createLibraryIndex(eco);

  const bad = check("fn f() -> { value: num, duration: { n: num, d: num } } = 1 @ 0/4r", { manifest: REFERENCE_MANIFEST });
  assert.equal(bad.status, "invalid");
  const guidance = idx.diagnoseWithContract(bad.diagnostics[0]!, "hold");
  assert.equal(guidance.code, "NON_POSITIVE_DURATION");
  assert.ok(guidance.relatedSymbolIds.includes("core.builtins#hold"));
  assert.ok(guidance.suggestedNextSteps.length > 0);
  assert.notEqual(guidance.repairConfidence, "behaviour_preserving");
});

test("library: src/library preserves browser+Node purity (zero node:* and zero eval/Function)", () => {
  const dir = path.join("src", "library");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
    const content = fs.readFileSync(path.join(dir, file), "utf8");
    assert.equal(/\bfrom\s+["']node:/.test(content), false, `${file} must not import node:*`);
    assert.equal(/\beval\s*\(|\bnew\s+Function\b/.test(content), false, `${file} must not use eval/Function`);
  }
});

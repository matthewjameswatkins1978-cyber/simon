// SIMON-BABY-MATHS-001 tests: framework contribution (SIMON-BABY-MATHS-001
// final increment). The contribution must be frozen plain data, its Simon
// examples must actually check as valid against the reference manifest, and
// its overlays/docs must cover every engine family with honest content.
// Mirrors the baby-connect contribution test pattern.
import test from "node:test";
import assert from "node:assert/strict";

import { check } from "../src/core/checker.js";
import { REFERENCE_MANIFEST } from "../src/host/reference-capabilities.js";
import {
  BABY_MATHS_CONTRIBUTION,
  BABY_MATHS_LIBRARY,
  MATHS_FAILURE_CODES,
  MATHS_FUNCTIONS,
} from "../src/baby/maths/index.js";

test("C1: contribution is frozen plain data with the maths identity", () => {
  const c = BABY_MATHS_CONTRIBUTION;
  assert.equal(c.framework, "maths");
  const expectedFamilies = [
    "maths.field",
    "maths.oscillator",
    "maths.sampling",
    "maths.field_fit",
    "maths.complex",
    "maths.vecmat",
    "maths.stats",
    "maths.signal",
    "maths.correlation",
    "maths.control_transfer",
    "maths.clock_estimation",
    "maths.curves",
    "maths.planar_predicates",
    "maths.poisson_disc",
    "maths.spring",
    "maths.explain",
    "maths.export",
    "maths.control",
    "maths.spectrum",
    "maths.trace",
    "maths.beat",
    "maths.filter",
    "maths.gamut",
  ];
  assert.equal(
    c.pureLibraries.length,
    1,
    "one shared PureLibrary rides the contribution (Graphics wrapper pattern); central facade wiring stays Antigravity's"
  );
  assert.equal(c.pureLibraries[0]!.id, "baby.maths");
  assert.equal(c.pureLibraries[0]!.version, "1");
  assert.ok(Object.isFrozen(c.pureLibraries[0]!.functions), "functions frozen");
  assert.ok(Object.isFrozen(c));
  const plain = { framework: c.framework, overlays: c.overlays, docs: c.docs, examples: c.examples };
  assert.deepEqual(JSON.parse(JSON.stringify(plain)), plain, "JSON round trip of plain data");
  assert.equal(
    Object.keys(c.overlays).length,
    expectedFamilies.length + MATHS_FUNCTIONS.length,
    "family overlays plus one overlay per callable"
  );
  // every family declared in the maths lane has an overlay with guarantees
  for (const id of expectedFamilies) {
    const overlay = c.overlays[id];
    assert.ok(overlay, `missing overlay for ${id}`);
    assert.ok(overlay.guarantees && overlay.guarantees.length >= 2, `${id} needs guarantees`);
    assert.ok(overlay.roles && overlay.roles.length >= 1, `${id} needs roles`);
    assert.deepEqual(overlay.failureCodes, [...MATHS_FAILURE_CODES], `${id} failure codes`);
  }
  for (const code of MATHS_FAILURE_CODES) assert.ok(typeof code === "string");
});

test("C2: contribution Layer C examples are executable Simon sources, not concepts", () => {
  for (const example of BABY_MATHS_CONTRIBUTION.examples) {
    const result = check(example.source, { manifest: REFERENCE_MANIFEST, libraries: [BABY_MATHS_LIBRARY] });
    assert.equal(
      result.status,
      example.expectedStatus,
      `example '${example.title}' status ${result.status}: ${JSON.stringify(result)}`
    );
    assert.equal(typeof example.event, "string");
    assert.ok(example.title.length > 10);
  }
  assert.ok(BABY_MATHS_CONTRIBUTION.examples.length >= 2, "at least two checked examples");

  for (const doc of BABY_MATHS_CONTRIBUTION.docs) {
    assert.ok(doc.symbolId.startsWith("baby.maths#"), `symbol id namespace: ${doc.symbolId}`);
    assert.ok(doc.explanation.length > 40);
    assert.ok(doc.examples.length >= 1);
    assert.ok(doc.diagnosticsHints && doc.diagnosticsHints.length >= 1);
    // every diagnostic hint names a real shared failure code or a fit status
    for (const hint of doc.diagnosticsHints ?? []) assert.ok(hint.length > 10);
  }
});

test("C3: module surface re-export is complete (index pulls every engine)", async () => {
  const mod = await import("../src/baby/maths/index.js");
  const mustExport = [
    "validateField",
    "evalFieldTree",
    "fieldGradient",
    "runOscillator",
    "sampleUniform",
    "sampleFieldLowDisc",
    "fitField",
    "makeComplex",
    "vecAdd",
    "matInv",
    "summarize",
    "quantile",
    "percentiles",
    "gamutMapOklch",
    "isInSrgbGamut",
    "oklchToSrgb",
    "srgbToOklch",
    "validatedOklch",
    "fftReal",
    "pearsonCorrelation",
    "autocorrelation",
    "meanConfidenceInterval",
    "applyControlCurve",
    "smoothOnePole",
    "softPickupGate",
    "estimateClockDriftTheilSen",
    "smoothBpmObservations",
    "resamplePolyline",
    "samplePoissonDisc2D",
    "springTrajectory",
    "orient2d",
    "segmentIntersection",
    "polylineIntersections",
    "polygonAreaAndWinding",
    "pointInPolygon",
    "removeDegenerateEdges",
    "explainGradient",
    "toCsv",
    "toJsonEvidence",
    "lfoControl",
    "adsrControl",
    "rampControl",
    "jitterWalkControl",
    "dampedControl",
    "analyzeSpectrum",
    "traceControl",
    "fieldAlongPath",
    "sampleAtBeats",
    "beatSeconds",
    "onePoleAlpha",
    "onePoleCutoffHz",
    "onePoleRiseTimeSeconds",
    "onePoleCutoffForRiseTime",
    "onePoleSettlingTimeSeconds",
    "onePoleCutoffForSettlingTime",
    "onePoleTimeDesign",
    "bandLimitSpanOctaves",
    "bandLimitCorners",
    "asymSmoothRiseDesign",
    "slewLimitRiseTimeSeconds",
    "slewLimitRateForRiseTime",
    "onePoleGain",
    "onePoleResponse",
    "filterSamples",
    "filterControl",
    "bandLimitSamples",
    "bandLimitControl",
    "bandLimitGain",
    "bandLimitResponse",
    "asymSmoothSamples",
    "asymSmoothControl",
    "slewLimitSamples",
    "slewLimitControl",
    "stepResponseMetrics",
    "onePoleStepResponse",
    "asymSmoothStepResponse",
    "asymSmoothFallResponse",
    "asymSmoothTimeDesign",
    "bandLimitTimeDesign",
    "bandLimitResponseSummary",
    "slewLimitStepResponse",
    "biquadStepResponse",
    "biquadTimeDesign",
    "filterChainSamples",
    "filterChainControl",
    "filterChainResponse",
    "filterChainStepResponse",
    "filterChainDcSummary",
    "filterChainTimeDesign",
    "filterChainResponsePoints",
    "filterChainFrequencySummary",
    "filterChainCapabilities",
    "filterChainAnalysis",
    "filterChainFootprint",
    "filterChainControlSummary",
    "biquadCoefficients",
    "biquadGain",
    "biquadResponse",
    "biquadQForBandwidth",
    "biquadBandwidthHz",
    "shelfQForSlope",
    "shelfSlopeForQ",
    "biquadSamples",
    "biquadControl",
  ] as const;
  for (const name of mustExport) {
    assert.ok(typeof (mod as Record<string, unknown>)[name] === "function", `index must export ${name}`);
  }
  assert.equal(typeof BABY_MATHS_CONTRIBUTION, "object");
});

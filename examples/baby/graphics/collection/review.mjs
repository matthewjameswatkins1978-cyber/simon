/*
 * SIMON-BABY-GRAPHICS-002 P5 — collection review pass.
 *
 * Aggregates Artificial Eyes measurements across every collection artwork
 * into one review: MEASUREMENTS (machine, from committed analysis records)
 * kept strictly separate from ARTISTIC NOTES (human judgement, authored),
 * per the commission: "Keep subjective artistic judgement distinct from
 * measurements."
 *
 * Deterministic: reads only committed analysis JSON; writes
 * out/collection/COLLECTION-REVIEW.md and collection-review.json.
 * Run after build: node examples/baby/graphics/collection/review.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "..", "out", "collection");

const PIECES = [
  {
    file: "sleeve-analysis.json", name: "Harmonic Engraving sleeve (front)", faces: true,
    notes: "Strong title lockup over deliberate negative space; the p6m lattice bleed is intentional (recorded as informed art direction). Woodcut colophon on the back reads as carved block after tuning.",
  },
  {
    file: "abstraction-01-analysis.json", name: "Constructive Interference No. 1",
    notes: "Deliberate asymmetry with golden-section horizon; weighted symmetry metric correctly avoids the near-symmetric mislabel. Corner-bleed hatch anchors the composition after the look-fix.",
  },
  {
    file: "growth-study-analysis.json", name: "Growth Study (specimen sheet)",
    notes: "Family variation is the subject; airy negative space is intentional for a specimen plate. Two render bugs (blank specimens, soil collision) were found and fixed by looking.",
  },
  {
    file: "quiet-machine-analysis.json", name: "The Quiet Machine (editorial plate)",
    notes: "Technical-diagram hierarchy works; the footer/body collision was caught by eye and later became the textObstructions metric. Densest page in the collection — appropriate for a mechanism feature.",
  },
  {
    file: "velvet-funk-analysis.json", name: "Velvet Funk (printed groove)",
    notes: "The 1/80 house push is visible in the mark clustering — the music's fingerprint preserved as image. Value-driven frames (01/04 identical) are by design.",
  },
  {
    file: "velvet-spiral-analysis.json", name: "Velvet Spiral (three lanes)",
    notes: "Sound+Maths+Graphics on one grid; the spiral draws itself in over beats 0-24; field-verified interop (cartridge gradient probe checked at build).",
  },
  {
    file: "expressive-machine-analysis.json", name: "The Expressive Machine (data score)",
    notes: "The dense machine bed is intentional: velocity, bend and articulation remain visible as separate marks rather than being normalised into a generic visualiser. Its analysis record uses the report envelope.",
  },
  {
    file: "grammar-of-weather-analysis.json", name: "A Grammar of Weather (programmable plate)",
    notes: "Blue-noise weather, three pressure fronts and a Sound-fold staff share one seeded field. The staff is an opaque reading plate, so Artificial Eyes bbox obstruction count includes its own backing and the pressure geometry behind it; the rendered text remains clear. Small-text contrast was darkened after measurement.",
  },
];

function metricsOf(record) {
  const m = {};
  for (const metric of record.metrics) m[metric.name] = metric.value;
  return m;
}

const rows = [];
for (const piece of PIECES) {
  const raw = JSON.parse(fs.readFileSync(path.join(outDir, piece.file), "utf8"));
  // sleeve carries faces; use front for the headline metrics and merge warnings.
  // Later plates may wrap their report or be the analysis record directly.
  const analysis = raw.faces ? raw.faces.front.analysis : (raw.analysis ?? raw.report ?? raw);
  const clipped = raw.faces ? [...raw.faces.front.clipped, ...raw.faces.back.clipped] : (raw.clipped ?? []);
  const m = metricsOf(analysis);
  rows.push({
    name: piece.name,
    metrics: {
      negativeSpace: m.negativeSpace,
      symmetryScore: m.symmetryScore,
      textObstructions: m.textObstructions,
      textOverlapPairs: m.textOverlapPairs,
      contrastMin: m.contrastMin,
      focalQuadrant: m.focalQuadrant,
      weightQ: [m.weightQ1, m.weightQ2, m.weightQ3, m.weightQ4],
      elementCount: m.elementCount,
    },
    clippedElements: clipped.length,
    warnings: analysis.warnings,
    descriptors: analysis.descriptors,
    artisticNotes: piece.notes,
  });
}

const json = {
  note: "P5 collection review: measurements are machine output; artistic notes are human judgement; the two are never merged",
  generatedFrom: "committed analysis records (deterministic)",
  pieces: rows,
};
fs.writeFileSync(path.join(outDir, "collection-review.json"), JSON.stringify(json, null, 2) + "\n", "utf8");

const md = [];
md.push("# Collection Review — eight artworks and the programmable study");
md.push("");
md.push("Measurements below are machine output (Artificial Eyes over committed");
md.push("analysis records). Artistic notes are judgement, kept separate by design.");
md.push("");
md.push("## Measurements");
md.push("");
md.push("| Piece | neg.space | symmetry | textObs | textPairs | contrastMin | focalQ | clipped | warnings |");
md.push("|---|---|---|---|---|---|---|---|---|");
for (const r of rows) {
  md.push(`| ${r.name} | ${r.metrics.negativeSpace} | ${r.metrics.symmetryScore} | ${r.metrics.textObstructions} | ${r.metrics.textOverlapPairs} | ${r.metrics.contrastMin} | ${r.metrics.focalQuadrant} | ${r.clippedElements} | ${r.warnings.length ? r.warnings.join("; ") : "none"} |`);
}
md.push("");
md.push("## Artistic notes (judgement, not measurement)");
md.push("");
for (const r of rows) {
  md.push(`- **${r.name}** — ${r.artisticNotes}`);
}
md.push("");
md.push("## Recommended improvements (from the two sections above)");
md.push("");
md.push("- The quiet-machine's density, the sleeve front's intended bleed and the");
md.push("  Grammar of Weather staff/backing overlap are deliberate and documented.");
md.push("  The programmable plate also ships with a 24-frame spring study, a");
md.push("  nine-frame non-looping showreel and representative editable frame SVGs.");
md.push("- Weight balance (quadrants) is recorded per piece in");
md.push("  collection-review.json for future composition tuning.");
md.push("");
fs.writeFileSync(path.join(outDir, "COLLECTION-REVIEW.md"), md.join("\n"), "utf8");
console.log("wrote COLLECTION-REVIEW.md and collection-review.json for", rows.length, "pieces");

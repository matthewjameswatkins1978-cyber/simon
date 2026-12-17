// Flagship demo: one Kuramoto lattice -> geometry (SDF field), motion (scripted agent),
// music (exact-rational score). Run: node research/mathematics/round4/demo.mjs
// Writes artifacts/frame-{0,300,599}.svg and artifacts/score.json. Deterministic.
import { writeFileSync } from "node:fs";
import * as PW from "./phaseworld.mjs";
import * as F from "../round3/field.mjs";

const run = PW.runWorld({ steps: 600, K: 10, collectFramesAt: [0, 300, 599], inputScript: [[1, 0.4], [1, 0.4], [0.6, 1], [1, 0.2]] });
const N = 44, cell = 10;
for (const fr of run.frames) {
  let rects = "";
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const x = -1.5 + (3 * c) / (N - 1), y = -1.5 + (3 * r) / (N - 1);
    const v = F.evalTree(fr.field, [x, y]);
    if (v < 0) rects += `<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" fill="#274"/>`;
    else if (v < 0.12) rects += `<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" fill="#9c6"/>`;
  }
  const ax = ((fr.agent[0] + 1.5) / 3) * N * cell, ay = ((fr.agent[1] + 1.5) / 3) * N * cell;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${N * cell}" height="${N * cell}"><rect width="100%" height="100%" fill="#111"/><text x="8" y="18" fill="#eee" font-family="monospace" font-size="12">step ${fr.step} R=${fr.R.toFixed(3)}</text>${rects}<circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="6" fill="#fc3"/></svg>`;
  writeFileSync(new URL(`./artifacts/frame-${fr.step}.svg`, import.meta.url), svg);
}
writeFileSync(new URL("./artifacts/score.json", import.meta.url), JSON.stringify({
  stepRational: "1/20", events: run.events.map((e) => ({ onset: `${e.onset[0]}/${e.onset[1]}`, hub: e.hub, midi: e.midi })),
}, null, 1));
console.log(`frames: ${run.frames.map((f) => f.step).join(", ")} | final R=${run.R.toFixed(3)} | events=${run.events.length} | agent dist to goal=${run.distGoal.toFixed(3)} | hash=${PW.worldHash(run.world)}`);
console.log(`first events: ${run.events.slice(0, 5).map((e) => `${e.onset[0]}/${e.onset[1]}:midi${e.midi}`).join(" ")}`);

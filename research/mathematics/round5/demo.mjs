// Interactive-world demo (scripted session; repl.mjs is the live version).
// Run: node research/mathematics/round5/demo.mjs
// A 700-input session: wander, poke an oscillator, then raise coupling into synchrony.
// Writes artifacts/session.log.json, artifacts/frame-final.txt, artifacts/score.json, artifacts/score.wav
import { writeFileSync } from "node:fs";
import * as W2 from "./world2.mjs";
import * as SYN from "./synth.mjs";

const log = Array.from({ length: 700 }, (_, i) =>
  i === 120 ? { poke: 17 } : i === 60 ? { K: 10 } : { move: [1, 0.35] });
const { state, last } = W2.runWorld2(log, { K: 2.2 });
const replay = W2.runWorld2(log, { K: 2.2 });
console.log(`bit-identical replay: ${W2.statesBitwiseEqual(state, replay.state)} (exact hash ${W2.exactStateHash(state)})`);
console.log(`final tick=${last.tick} R=${last.R.toFixed(3)} regime=${last.regime} events=${state.events.length}`);
writeFileSync(new URL("./artifacts/session.log.json", import.meta.url), JSON.stringify(log));
writeFileSync(new URL("./artifacts/frame-final.txt", import.meta.url), W2.renderAscii(state) + `\ntick ${last.tick} R=${last.R.toFixed(3)} regime=${last.regime}\n`);
writeFileSync(new URL("./artifacts/score.json", import.meta.url), JSON.stringify({ stepRational: "1/20", events: state.events }, null, 1));
const wav = SYN.renderScoreWav(state.events, { maxSeconds: 10 });
writeFileSync(new URL("./artifacts/score.wav", import.meta.url), wav);
console.log(`score.wav: ${wav.length} bytes, peak=${SYN.wavPeak(wav).toFixed(3)}`);
console.log(W2.renderAscii(state));

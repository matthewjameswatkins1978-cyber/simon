// Interactive phase-world REPL (research prototype, stdin/stdout only).
// Usage: node research/mathematics/round5/repl.mjs   (type `help`)
// Commands: step [n] | move E|W|N|S|NE|... | poke <cell> | K <value> | render | score | state | quit
// Every session is an input log: the same commands replayed give a bit-identical world.
import { createInterface } from "node:readline";
import * as W2 from "./world2.mjs";

const DIRS = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1], NE: [1, -1], NW: [-1, -1], SE: [1, 1], SW: [-1, 1], ".": [0, 0] };
let state = W2.createWorld2({ K: 2.2 });
const log = [];
console.log("phaseworld repl — 'help' for commands. Deterministic: this session is a replayable input log.");
const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: "pw> " });
rl.prompt();
rl.on("line", (line) => {
  const [cmd, arg] = line.trim().split(/\s+/);
  try {
    if (cmd === "help") console.log("step [n] | move <dir> | poke <cell> | K <value> | render | score | state | quit");
    else if (cmd === "step") { const n = Math.min(1000, Math.max(1, Number(arg ?? 1) | 0)); let last; for (let i = 0; i < n; i++) { log.push({}); last = W2.stepWorld2(state, {}); } console.log(`tick ${last.tick} R=${last.R.toFixed(3)} regime=${last.regime} events=${state.events.length}`); }
    else if (cmd === "move") { const input = { move: DIRS[arg] ?? [0, 0] }; log.push(input); const r = W2.stepWorld2(state, input); console.log(`tick ${r.tick} agent=[${state.agent.map((v) => v.toFixed(2))}] R=${r.R.toFixed(3)}`); }
    else if (cmd === "poke") { const input = { poke: Number(arg) | 0 }; log.push(input); W2.stepWorld2(state, input); console.log(`poked cell ${input.poke}`); }
    else if (cmd === "K") { const input = { K: Number(arg) }; log.push(input); const r = W2.stepWorld2(state, input); console.log(`K=${state.base.K} R=${r.R.toFixed(3)} regime=${r.regime}`); }
    else if (cmd === "render") console.log(W2.renderAscii(state));
    else if (cmd === "score") console.log(state.events.slice(-12).map((e) => `${e.onset[0]}/${e.onset[1]} midi${e.midi} v${e.velocity} ${e.regime}`).join("\n") || "(no events yet)");
    else if (cmd === "state") console.log(`tick=${state.tick} hash=${W2.exactStateHash(state)} events=${state.events.length} log=${log.length} inputs`);
    else if (cmd === "quit") { console.log(`final hash=${W2.exactStateHash(state)} after ${log.length} inputs`); rl.close(); return; }
    else if (cmd) console.log(`unknown: ${cmd}`);
  } catch (e) { console.log(`error: ${e.code ?? e.message}`); }
  rl.prompt();
});

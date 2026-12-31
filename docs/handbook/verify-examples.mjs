// Run from the repository root after npm run build:
// node docs/handbook/verify-examples.mjs
// Only marked examples are executed; no physical devices or browser required.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { runTerminalCommands } from "../../dist/src/repl/terminal.js";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const here = fileURLToPath(new URL(".", import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "simon-handbook-"));
const cli = path.join(repo, "dist/src/cli.js");
const books = ["QUICK-START.md", "MANUAL.md"];
const counts = {};
function run(args, input) {
  const r = spawnSync(process.execPath, args, {
    cwd: repo, encoding: "utf8", input, timeout: 30_000, maxBuffer: 4 * 1024 * 1024,
  });
  if (r.error) throw r.error;
  assert.equal(r.status, 0, r.stderr + "\n" + r.stdout);
  return r.stdout;
}
try {
  for (const book of books) {
    const source = fs.readFileSync(path.join(here, book), "utf8");
    for (const match of source.matchAll(/<!-- verify: (\w+)(?: (\{[^\n]+\}))? -->\r?\n```\w+\r?\n([\s\S]*?)\r?\n```/g)) {
      const [, mode, metadata, code] = match;
      const label = book + ":" + source.slice(0, match.index).split("\n").length;
      try {
        if (mode === "repl" || mode === "console") {
          const results = runTerminalCommands(code.split("\n"), {
            profile: mode === "console" ? "console" : "reference",
          });
          assert.ok(results.length, "No evaluated input");
          for (const result of results) {
            assert.equal(result.response.status, "ok", result.input + "\n" + result.text);
          }
          // Assert selected pedagogical results, not just successful evaluation.
          if (code.includes("console.draw_line")) {
            const expected = book === "QUICK-START.md" ? 12 : 24;
            assert.equal(results.at(-1).response.actions.length, expected);
          }
          if (code.includes("filter(even) |> fold(0, add)")) {
            assert.equal(results.at(-1).response.value, 20);
          }
          if (code.includes("fold(0, total)")) {
            assert.equal(results.at(-1).response.value, 60);
          }
        } else if (mode === "module") {
          const file = path.join(tmp, "plate_rules.simon");
          fs.writeFileSync(file, code);
          run([cli, "check", file]);
        } else if (mode === "program") {
          const spec = JSON.parse(metadata);
          const file = path.join(tmp, "example.simon");
          fs.writeFileSync(file, code);
          const flags = ["--std", ...(spec.moduleDir ? ["--module-dir", tmp] : [])];
          run([cli, "check", file, ...flags]);
          const result = JSON.parse(run([cli, "plan", file, ...flags, "--event", spec.event,
            "--payload", JSON.stringify(spec.payload), "--state", JSON.stringify(spec.state)]));
          assert.equal(result.ok, true);
          assert.equal(result.actions.length, spec.actions);
          if ("next" in spec) assert.deepEqual(result.state, spec.next);
        } else if (mode === "js") {
          run(["--input-type=module"], code);
        } else if (mode === "suite") {
          const file = path.join(tmp, "book-suite.json");
          fs.writeFileSync(file, code);
          run([cli, "test", file]);
        } else {
          throw new Error("Unknown verification mode: " + mode);
        }
      } catch (error) {
        throw new Error(label + " (" + mode + ") failed", { cause: error });
      }
      counts[mode] = (counts[mode] ?? 0) + 1;
      console.log("PASS", label, mode);
    }
  }
  console.log("Handbook verification:", counts, "total", Object.values(counts).reduce((a,b) => a+b, 0));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

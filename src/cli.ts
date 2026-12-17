#!/usr/bin/env node
/**
 * Practical Simon CLI: check, format, inspect, plan (zero host grants), and patch.
 */

import fs from "node:fs";
import { check, format, inspect, patchNode, plan } from "./core/index.js";
import { REFERENCE_MANIFEST } from "./host/reference-capabilities.js";
import { startTerminalRepl } from "./repl/terminal.js";
import { ALL_STD_LIBRARIES } from "./stdlib/index.js";

function flag(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
}

const cmd = process.argv[2];
const filePath = process.argv[3];

if (cmd === "repl") {
  const useStd = process.argv.includes("--std") || !process.argv.includes("--no-std");
  startTerminalRepl({ withStdlib: useStd });
} else {
  if (!cmd || !filePath) {
    console.error("Usage: simon <repl|check|format|inspect|plan|patch> [file.simon] [--std] [--event ev] [--payload json] [--state json] [--holes|--caps|--at N] [--rev sha] [--node id] [--replace expr]");
    process.exit(1);
  }

const source = fs.readFileSync(filePath, "utf8");
const useStd = process.argv.includes("--std");
const checked = check(source, {
  manifest: REFERENCE_MANIFEST,
  libraries: useStd ? ALL_STD_LIBRARIES : [],
});

if (cmd === "check") {
  console.log(JSON.stringify({
    status: checked.status,
    revision: checked.revision,
    diagnostics: checked.diagnostics,
    holes: checked.holes,
  }, null, 2));
  process.exit(checked.status === "valid" ? 0 : 1);
}

if (cmd === "format") {
  if (!checked.ast) {
    console.error(JSON.stringify(checked.diagnostics, null, 2));
    process.exit(1);
  }
  process.stdout.write(format(checked.ast));
  process.exit(0);
}

if (cmd === "inspect") {
  const atRaw = flag("--at");
  const query = process.argv.includes("--holes")
    ? ({ kind: "holes" } as const)
    : process.argv.includes("--caps")
      ? ({ kind: "capabilities" } as const)
      : atRaw !== undefined
        ? ({ kind: "at", offset: Number(atRaw) } as const)
        : ({ kind: "summary" } as const);
  console.log(JSON.stringify(inspect(checked, query), null, 2));
  process.exit(0);
}

if (cmd === "plan") {
  const event = flag("--event");
  if (!event) {
    console.error("Missing --event <name>");
    process.exit(1);
  }
  const payload = flag("--payload") ? JSON.parse(flag("--payload")!) : null;
  const state = flag("--state") ? JSON.parse(flag("--state")!) : null;
  const res = plan(checked, event, payload, state);
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}

if (cmd === "patch") {
  const rev = flag("--rev") ?? checked.revision;
  const nodeId = Number(flag("--node") ?? "0");
  const rep = flag("--replace") ?? "";
  const patched = patchNode(checked, rev, nodeId, rep);
  console.log(JSON.stringify(patched, null, 2));
  process.exit(patched.ok ? 0 : 1);
}

  console.error(`Unknown command '${cmd}'`);
  process.exit(1);
}

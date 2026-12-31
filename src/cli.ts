#!/usr/bin/env node
/**
 * Practical Simon CLI: check, format, inspect, plan (zero host grants), and patch.
 */

import fs from "node:fs";
import path from "node:path";
import { check, DEFAULT_LIMITS, format, inspect, isValidModuleId, ModuleResolver, patchNode, plan } from "./core/index.js";
import { EXHIBIT_MANIFEST } from "./host/exhibit-capabilities.js";
import { REFERENCE_MANIFEST } from "./host/reference-capabilities.js";
import { createDefaultEcosystem, validateLibraryEcosystem } from "./library/index.js";
import { startTerminalRepl } from "./repl/terminal.js";
import { ALL_STD_LIBRARIES } from "./stdlib/index.js";
import { STD_MUSIC_VOICING } from "./stdlib/music-voicing.js";
import { formatTestReportHuman, formatTestReportJson, runTestSuite, TestSuiteSpec } from "./testing/index.js";

function flag(name: string): string | undefined {
  const idx = process.argv.indexOf(name);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
}

function flags(name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < process.argv.length; i++) {
    if (process.argv[i] === name && process.argv[i + 1] !== undefined) {
      out.push(process.argv[i + 1]!);
    }
  }
  return out;
}

function createOfflineCliModuleResolver(dirs: readonly string[], explicitPairs: readonly string[]): ModuleResolver | undefined {
  if (dirs.length === 0 && explicitPairs.length === 0) return undefined;
  const explicit = new Map<string, string>();
  for (const pair of explicitPairs) {
    const eq = pair.indexOf("=");
    if (eq > 0) {
      const id = pair.slice(0, eq);
      const file = pair.slice(eq + 1);
      if (isValidModuleId(id) && file.length > 0) {
        explicit.set(id, path.resolve(file));
      }
    }
  }
  const resolvedDirs = dirs.map((d) => path.resolve(d));
  return {
    resolve(moduleId: string) {
      if (!isValidModuleId(moduleId)) return null;
      const expPath = explicit.get(moduleId);
      if (expPath && fs.existsSync(expPath)) {
        const st = fs.statSync(expPath);
        if (st.isFile()) {
          if (st.size > DEFAULT_LIMITS.maxSourceBytes) {
            return {
              moduleId,
              source: "",
              error: {
                code: "SOURCE_TOO_LARGE",
                message: `Module '${moduleId}' file size (${st.size} bytes) exceeds maxSourceBytes (${DEFAULT_LIMITS.maxSourceBytes})`,
              },
            };
          }
          return { moduleId, source: fs.readFileSync(expPath, "utf8") };
        }
      }
      const relSlash = `${moduleId.split(".").join(path.sep)}.simon`;
      const relUnderscore = `${moduleId.split(".").join("_")}.simon`;
      const relDot = `${moduleId}.simon`;
      for (const dir of resolvedDirs) {
        for (const rel of [relSlash, relUnderscore, relDot]) {
          const candidate = path.resolve(dir, rel);
          if (!candidate.startsWith(dir + path.sep) && candidate !== dir) continue;
          if (fs.existsSync(candidate)) {
            const st = fs.statSync(candidate);
            if (st.isFile()) {
              if (st.size > DEFAULT_LIMITS.maxSourceBytes) {
                return {
                  moduleId,
                  source: "",
                  error: {
                    code: "SOURCE_TOO_LARGE",
                    message: `Module '${moduleId}' file size (${st.size} bytes) exceeds maxSourceBytes (${DEFAULT_LIMITS.maxSourceBytes})`,
                  },
                };
              }
              return { moduleId, source: fs.readFileSync(candidate, "utf8") };
            }
          }
        }
      }
      return null;
    },
  };
}

const cmd = process.argv[2];
const filePath = process.argv[3];
const moduleResolver = createOfflineCliModuleResolver(flags("--module-dir"), flags("--module"));

if (cmd === "render" || cmd === "verify") {
  try {
    const {publish}=await import("./publish.js");
    console.log(JSON.stringify(publish(cmd,process.argv.slice(3))));
  } catch (error) {
    console.error(JSON.stringify({status:"error",message:error instanceof Error?error.message:String(error),diagnostics:(error as {diagnostics?:unknown})?.diagnostics}));
    process.exitCode=1;
  }
} else if (cmd === "doctor") {
  const eco = createDefaultEcosystem();
  const report = validateLibraryEcosystem(eco, {
    pureLibraries: [...ALL_STD_LIBRARIES, STD_MUSIC_VOICING],
    manifests: [{ moduleId: "cap.reference", manifest: REFERENCE_MANIFEST }],
    ...(moduleResolver ? { moduleResolver } : {}),
  });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
} else if (cmd === "test") {
  if (!filePath || !fs.existsSync(filePath)) {
    console.error("Usage: simon test <suite.json> [--json] [--seed N] [--module-dir dir] [--module id=path]");
    process.exit(1);
  }
  const parsedJson = JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
  const rawSuite =
    parsedJson !== null && typeof parsedJson === "object" && !Array.isArray(parsedJson)
      ? (parsedJson as Omit<TestSuiteSpec, "context">)
      : ({} as Omit<TestSuiteSpec, "context">);
  const seedFlag = flag("--seed");
  const parsedSeed = seedFlag !== undefined ? Number(seedFlag) : rawSuite.seed;
  if (seedFlag !== undefined && (!Number.isInteger(parsedSeed) || !Number.isSafeInteger(parsedSeed))) {
    console.error(`Invalid --seed '${seedFlag}'`);
    process.exit(1);
  }
  const suiteInput =
    parsedJson !== null && typeof parsedJson === "object" && !Array.isArray(parsedJson)
      ? {
          ...rawSuite,
          ...(parsedSeed !== undefined ? { seed: parsedSeed } : {}),
          context: {
            manifest: REFERENCE_MANIFEST,
            libraries: ALL_STD_LIBRARIES,
            ...(moduleResolver ? { moduleResolver } : {}),
          },
        }
      : (parsedJson as TestSuiteSpec);
  const report = runTestSuite(suiteInput);
  if (process.argv.includes("--json")) {
    console.log(formatTestReportJson(report));
  } else {
    console.log(formatTestReportHuman(report));
  }
  process.exit(report.status === "passed" ? 0 : 1);
} else if (cmd === "repl") {
  const useStd = process.argv.includes("--std") || !process.argv.includes("--no-std");
  startTerminalRepl({ withStdlib: useStd, ...(moduleResolver ? { moduleResolver } : {}) });
} else {
  if (!cmd || !filePath) {
    console.error("Usage: simon <render|verify|repl|doctor|check|format|inspect|plan|patch> [file.simon] [--std] [--exhibit] [--module-dir dir] [--module id=path] [--event ev] [--payload json] [--state json] [--holes|--caps|--modules|--at N] [--rev sha] [--node id] [--replace expr]");
    process.exit(1);
  }

const rootStat = fs.statSync(filePath);
if (rootStat.size > DEFAULT_LIMITS.maxSourceBytes) {
  console.log(JSON.stringify({
    status: "invalid",
    revision: "sha256:oversized",
    diagnostics: [
      {
        code: "SOURCE_TOO_LARGE",
        severity: "error",
        message: `File '${filePath}' size (${rootStat.size} bytes) exceeds maxSourceBytes (${DEFAULT_LIMITS.maxSourceBytes})`,
        span: { start: 0, end: 0, line: 1, col: 1 },
        suggestions: ["Reduce file size below maxSourceBytes or split into smaller modules"],
      },
    ],
    holes: [],
  }, null, 2));
  process.exit(1);
}
const source = fs.readFileSync(filePath, "utf8");
const useStd = process.argv.includes("--std");
const useExhibit = process.argv.includes("--exhibit");
const profile = (cmd==="check" || cmd==="inspect") && !useExhibit && /^\s*\/\/\s*@print\b/.test(source)
  ? (await import("../exhibit/print.js")).checkPrint(source) : undefined;
const checked = profile?.checked ?? check(source, {
  manifest: useExhibit ? EXHIBIT_MANIFEST : REFERENCE_MANIFEST,
  libraries: useStd ? ALL_STD_LIBRARIES : [],
  ...(moduleResolver ? { moduleResolver } : {}),
});

if (cmd === "check") {
  console.log(JSON.stringify({
    status: checked.status,
    ...(profile?{profile:"print",imports:profile.imports}:{}),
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
      : process.argv.includes("--modules")
        ? ({ kind: "modules" } as const)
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

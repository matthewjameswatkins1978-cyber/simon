// Loads a pinned Simon baseline into an isolated temp directory via git archive.
// Round 5 default: library/semantic-foundations 3fd3898 (actual library baseline).
// Never checks out the pinned revision over this research branch and never modifies the repo.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PINNED_SHA = "3fd3898324d23f05c79106953fde2199e2672be6";

export function findRepoRoot() {
  return fileURLToPath(new URL("../../../..", import.meta.url));
}

function findEsbuild(repoRoot) {
  const candidates = [
    process.env.ESBUILD_BIN,
    process.platform === "win32" ? join(repoRoot, "..", "simon", "node_modules", ".bin", "esbuild.cmd") : null,
    join(repoRoot, "node_modules", ".bin", "esbuild.cmd"),
    join(repoRoot, "..", "simon", "node_modules", "esbuild", "bin", "esbuild"),
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  return null;
}

function extractPinned(repoRoot, sha, dir) {
  const archive = spawnSync("git", ["archive", "--format=tar", sha, "src", "package.json", "tsconfig.json"], {
    cwd: repoRoot,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (archive.status !== 0) throw new Error(`git archive failed for ${sha}: ${archive.stderr?.toString() ?? ""}`);
  mkdirSync(dir, { recursive: true });
  const extract = spawnSync("tar", ["-x", "-C", dir], { input: archive.stdout, maxBuffer: 16 * 1024 * 1024 });
  if (extract.status !== 0) throw new Error(`tar extraction failed: ${extract.stderr?.toString() ?? ""}`);
}

export function ensurePinnedBundle(opts = {}) {
  if (opts.bundlePath || process.env.SIMON_PINNED_BUNDLE) {
    const p = opts.bundlePath || process.env.SIMON_PINNED_BUNDLE;
    if (!existsSync(p)) throw new Error(`pinned bundle not found: ${p}`);
    return { bundlePath: p, built: false, sha: opts.sha ?? PINNED_SHA };
  }
  const repoRoot = opts.repoRoot ?? findRepoRoot();
  const sha = opts.sha ?? PINNED_SHA;
  const cache = join(tmpdir(), `simon-pinned-${sha.slice(0, 12)}-round5`);
  const bundlePath = join(cache, "pinned-index.mjs");
  if (existsSync(bundlePath) && statSync(bundlePath).size > 1000) return { bundlePath, built: false, sha, cache };
  const srcDir = join(cache, "src-tree");
  if (!existsSync(join(srcDir, "src", "index.ts"))) extractPinned(repoRoot, sha, srcDir);
  const esbuild = findEsbuild(repoRoot);
  if (!esbuild) throw new Error("No esbuild binary found. Set ESBUILD_BIN or provide SIMON_PINNED_BUNDLE.");
  const entryPath = join(cache, "entry.mjs");
  mkdirSync(cache, { recursive: true });
  writeFileSync(
    entryPath,
    [
      'export * from "./src-tree/src/index.ts";',
      'export * from "./src-tree/src/stdlib/index.ts";',
      'export * from "./src-tree/src/library/index.ts";',
      'export * from "./src-tree/src/library/docs.ts";',
      "",
    ].join("\n"),
    "utf8"
  );
  const args = [entryPath, "--bundle", "--format=esm", "--platform=node", `--outfile=${bundlePath}`, "--log-level=error"];
  let res;
  if (esbuild.endsWith(".cmd") || esbuild.endsWith(".bat")) res = spawnSync(esbuild, args, { encoding: "utf8", shell: true });
  else res = spawnSync(esbuild, args, { encoding: "utf8" });
  if (res.status !== 0) {
    const retry = spawnSync(esbuild, args, { encoding: "utf8" });
    if (retry.status !== 0) throw new Error(`esbuild failed: ${res.stderr || retry.stderr}`);
  }
  return { bundlePath, built: true, sha, cache, esbuild };
}

export async function loadPinned(opts = {}) {
  const info = ensurePinnedBundle(opts);
  const mod = await import(pathToFileURL(info.bundlePath).href);
  return { mod, ...info };
}

export function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n", "utf8");
}

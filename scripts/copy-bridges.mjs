#!/usr/bin/env node
/**
 * Copy bundled host bridges from src/live-host/bridges into dist/live-host/bridges
 * after tsc, so packaged builds resolve the bridge via its own module URL
 * (import.meta.url) rather than the caller's cwd (release repair F02).
 *
 * Node-only, no deps; idempotent.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(repoRoot, "src", "live-host", "bridges");
const out = join(repoRoot, "dist", "live-host", "bridges");
if (!existsSync(src)) {
  console.error("copy-bridges: missing source directory", src);
  process.exit(1);
}
mkdirSync(out, { recursive: true });
let copied = 0;
for (const name of readdirSync(src)) {
  if (statSync(join(src, name)).isFile()) {
    cpSync(join(src, name), join(out, name));
    copied += 1;
  }
}
console.log(`copy-bridges: ${copied} file(s) -> dist/live-host/bridges`);

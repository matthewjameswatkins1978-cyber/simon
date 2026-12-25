#!/usr/bin/env node
/**
 * Strict Greyhound descriptor gate.
 *
 * Clean `npm test` is self-contained using the tracked, provenance-pinned
 * fixture `tests/fixtures/velvet_funk.exhibit.json`. This opt-in gate proves
 * that the artifact produced by the real canonical build (`npm run build:greyhound`)
 * is byte-identical to that fixture and still passes full admission plus the
 * negative audio bounds checks.
 *
 * Usage: npm run build:greyhound && node scripts/greyhound-descriptor-gate.mjs
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { admitExhibitDescriptor } from "../dist/src/greyhound/index.js";

const trackedPath = "tests/fixtures/velvet_funk.exhibit.json";
const builtPath = "greyhound/dist/exhibits/velvet_funk/velvet_funk.exhibit.json";

if (!fs.existsSync(trackedPath)) throw new Error(`tracked fixture missing: ${trackedPath}`);
if (!fs.existsSync(builtPath)) {
  throw new Error(`built descriptor missing: ${builtPath} — run npm run build:greyhound first`);
}
// Canonicalize Git working-tree line endings (Windows core.autocrlf may check
// text fixtures out as CRLF while the build writes LF). Content drift still fails.
const normalizeLf = (buf) => Buffer.from(buf.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
const trackedBuf = normalizeLf(fs.readFileSync(trackedPath));
const builtBuf = normalizeLf(fs.readFileSync(builtPath));
assert.equal(builtBuf.equals(trackedBuf), true, "canonical built descriptor (LF-normalized) must equal tracked fixture");
const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
assert.equal(sha256(builtBuf), sha256(trackedBuf));

const raw = JSON.parse(trackedBuf.toString("utf8"));
const ok = admitExhibitDescriptor(raw);
assert.equal(ok.ok, true, `admission failed: ${JSON.stringify(ok)}`);
const tooLongAudio = {
  ...raw,
  preparedMedia: raw.preparedMedia.map((m) => (m.kind === "audio" ? { ...m, durationSec: 45 } : m)),
};
assert.equal(admitExhibitDescriptor(tooLongAudio).ok, false, "over-duration audio must be refused");
const tooLargeDecoded = {
  ...raw,
  preparedMedia: raw.preparedMedia.map((m) => (m.kind === "audio" ? { ...m, decodedBytes: 20 * 1024 * 1024 } : m)),
};
assert.equal(admitExhibitDescriptor(tooLargeDecoded).ok, false, "over-decoded-bytes audio must be refused");

console.log(JSON.stringify({
  ok: true,
  gate: "greyhound-descriptor-strict",
  trackedPath,
  builtPath,
  bytes: trackedBuf.byteLength,
  sha256: sha256(trackedBuf),
  admission: ok.ok,
  overDurationRefused: admitExhibitDescriptor(tooLongAudio).ok === false,
  overDecodedRefused: admitExhibitDescriptor(tooLargeDecoded).ok === false,
}, null, 2));

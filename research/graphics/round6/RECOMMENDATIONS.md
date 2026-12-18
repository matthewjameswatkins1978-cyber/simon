# RECOMMENDATIONS — cartridge format + embedding trust boundary
(SIMON-GRAPHICS-006 · to Lucy / Antigravity · for CARTRIDGE-001 / EMBED-001)

## 1. Adopt the two executable contracts

1. **`cartridge.js`** — `simon-cartridge/0.1` JSON: self-contained entries
   (utf8/base64) with per-entry SHA-256 + canonical whole-document digest;
   source/module hashes and versions; state/seed; bounded non-executable
   assets; strict presentation metadata; author/licence; capability REQUESTS;
   bounded resource requirements. Pack and verify are fail-closed with stable
   diagnostic codes (the 17-code hostile table is a ready-made conformance
   suite for the production implementation).
2. **`embed-boundary.js`** — `openForEmbed(verified, hostPolicy)`: verified-
   only admission; **capability intersection (declarations never grant)**;
   resource clamps to `min(requested, hostCap)`; inert frozen plan; strict or
   permissive denial policy chosen by the HOST.

## 2. Format decisions worth freezing early (roadmap asks for these)

- **Authority smuggling is an unknown-key failure.** Any `grants`,
  `permissions`, `trust` or similar key must fail schema validation, not be
  ignored. Keep the top-level key set closed.
- **No executable asset kinds, ever.** `svg | json | png | text` (svg content
  additionally shape-checked). If Toolglass needs richer media, add kinds
  explicitly and non-executable.
- **Version gate + integrity together**: `SUPPORTED_VERSIONS` is a hard gate;
  the canonical digest covers everything except itself; import/export means
  re-verify on the way in AND out (the browser repack test is the pattern).
- **Hashing is injected** so one verifier serves node and browser; require
  agreement across two implementations in acceptance (we measured identical
  SHA-256 via node:crypto and crypto.subtle).
- **Honest overhead**: inline JSON text entries cost +58% on the genuine
  exhibit sample; `encoding` is the extension point (base64/compressed) when
  binary assets arrive.

## 3. Integration notes (production CARTRIDGE-001 / EMBED-001)

- Map `REQUESTABLE_CAPABILITIES` to the real capability manifest (ours is a
  prototype list); keep the REQUEST/GRANT split: the cartridge asks, the host
  manifest decides, the runtime enforces (existing check/plan/run boundary).
- Resource keys should reuse the runtime's own caps (`maxFuel`,
  `maxOutputBytes`, segments/notes/frames) so clamped plans plug into the
  existing metering without translation.
- EMBED-001 exhibits: `openForEmbed` output is exactly the inert data an
  isolated accessible exhibit needs (source + granted caps + clamped
  resources + presentation) — feed it to the round-5 `live-set` /
  `session-engine` stack for interactive exhibits.
- Compatibility policy beyond the version gate (migration, deprecation,
  format evolution) is still open design — recommend explicit RFC before
  production schema freeze.

## 4. Do not do

- Do not accept unverified bytes at any boundary (even when a digest is
  "expected"); do not let presentation or metadata fields carry executable
  content; do not widen the asset-kind list casually; do not claim production
  acceptance of this format until CARTRIDGE-001 implements and tests it.

## Human checks (not machine-verifiable here)

- Open the sample cartridge in Toolglass/Glass '78 once those hosts exist;
  accessibility of embedded exhibits (keyboard/labels) is host work.
- Legal review of the `license` field semantics (metadata claim vs legal
  grant) before distribution.

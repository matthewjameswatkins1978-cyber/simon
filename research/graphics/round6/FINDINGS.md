# FINDINGS — research/graphics/round6 (SIMON-GRAPHICS-006)

Portable creative cartridges and safe embedding — the executable research for
roadmap items **CARTRIDGE-001** (portable bundle schema and trust boundary)
and **EMBED-001** (isolated accessible exhibits) in
`SIMON-0.1-ROADMAP.md` (ace6696). **[EXPERIMENT]** = measured here;
**[ANALYSIS]** = reasoned from evidence. No production Simon code ran in this
round; SUT claims are avoided — the prototypes are the tested artifact.

## F1. The roadmap cartridge contract is implementable as one fail-closed JSON schema. [EXPERIMENT]

Every roadmap field is carried and validated: source + module hashes and
versions, initial state, seed, bounded assets, presentation metadata,
author/licence, requested capabilities, resource requirements — plus
import/export integrity (per-entry SHA-256 + a canonical whole-document
digest). 15/15 tests pin a hostile-fixture table with **hand-derived error
codes**: authority smuggling (`grants`/`permissions` keys) refused as
`UNKNOWN_KEY`, executable asset kinds refused, path traversal refused,
hash/bytes mismatches refused, version gates, capability and resource bounds.
Fail-closed throughout: the container is unusable on any single defect.

## F2. Integrity is portable across independent hash implementations. [EXPERIMENT]

The same cartridge verified under **node:crypto** and **crypto.subtle**
produces the identical digest (`f54d6d1e…31c8`), and an in-browser repack of
the same spec reproduces the node digest exactly
(`evidence/measured-cartridge.json`: `crossImplementation.agree: true`,
`repack.sameDigestAsNode: true`). An independent naive verifier (separate
algorithm and canonicaliser) agrees on acceptance, refusal and digest
(`evidence/cartridge-facts.json`, differential tests). Pack/verify cost is
sub-millisecond to low-millisecond at this scale (pack 0.7 ms, verify 2 ms).

## F3. Declarations never grant: the boundary is an intersection, not a union. [EXPERIMENT]

`openForEmbed` takes only VERIFIED cartridges (unverified bytes refused),
intersects requested capabilities with the host allowlist (empty allowlist →
zero capabilities granted, requests only ever denied), clamps every resource
to `min(requested, hostCap)`, and produces an **inert plan** (frozen data:
source text + hashes + numbers; no functions, no URLs). Strict mode refuses
denied requests outright; permissive mode strips and records them. The tamper
probe (one flipped source byte) is refused `HASH_MISMATCH:main.simon` at the
boundary.

## F4. A genuine Simon program packs and travels — with honest overhead. [EXPERIMENT]

The byte-exact SIMON-004 exhibit source (round-3 fixture, blob `f9ec8808`)
packs into `evidence/sample-cartridge.json` and verifies identically in node
and browser. Measured container overhead: **+58%** (3,334 raw → 5,255 bytes)
for inline-JSON encoding of text entries. [ANALYSIS] base64 packing of binary
assets or a compressed container would change this; the schema's `encoding`
field is the extension point. Overhead is a format cost, not a runtime cost.

## F5. Negative results and defects found by measurement (welcome per brief)

- **The verifier initially never verified.** `validateCartridge` was `async`
  but both callers skipped `await` — `v.ok` on a Promise is `undefined`, so
  `verifyCartridge` returned early with success and **the digest check never
  ran**. Found when the hostile table's `DIGEST_MISMATCH` probe refused to
  fail correctly; fixed and now pinned by tests. (The third silent
  async/await defect of this session family — treat unawaited validators as a
  standing suspicion.)
- The first browser repack disagreed with node (`sameDigestAsNode: false`) —
  a one-level `fetch` path error silently fed the 404 body ("not found") in as
  source text. Found because the digest disagreed; the cross-implementation
  check earned its keep immediately.
- A literal `\n` once entered a source file through shell quoting (JSON
  string escaping); repaired via the Threadmoth JSON request route.

## Limitations (honest)

- **No production SUT involvement**: nothing here exercises production Simon
  loading/execution; "production accepts this format" is untested and
  unclaimed (CARTRIDGE-001 is a design input, not an integration result).
- **The format is a proposal**: version `0.1` is ours; compatibility policy
  beyond the `SUPPORTED_VERSIONS` gate (migration, deprecation) is open.
- **Boundary presentation pass-through**: aspect strings travel verbatim
  (schema-validated only); the boundary re-checks structure but not aesthetics
  — a stricter host should clamp presentation fields too (noted in test).
- **Single-file JSON container only**: no archive/asset-streaming format;
  256 KiB entry cap and 32-entry cap are conservative research bounds.
- **Capability vocabulary** (`REQUESTABLE_CAPABILITIES`) is a prototype list;
  the production vocabulary must come from the capability manifest.

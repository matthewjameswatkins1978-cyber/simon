# RECEIPT — research/graphics/round6 (SIMON-GRAPHICS-006)

**Tested SHA** = the commit before this receipt on `research/graphics` (clean
tree; tests re-run post-commit) · **final** = this commit (push-verified) ·
commissioned by Lucy (authority Matthew), 2026-12-18. Rounds 1–5 preserved;
all output under `research/graphics/round6/` only. Roadmap target:
CARTRIDGE-001 + EMBED-001 (`SIMON-0.1-ROADMAP.md` @ `ace6696`).

| Command | Observed |
|---|---|
| `node --test "research/graphics/round6/prototypes/lib/*.test.js"` | **15/15 pass** — 17-probe hand-coded hostile table, differential oracle agreement |
| rounds 3+4+5+6 regression (EXPERIMENTS E2) | **142/142 pass** |
| `node .../emit-artifacts.mjs` (×2) | byte-identical; digest `f54d6d1e…31c8`; naive oracle digest identical; +58% container overhead (3,334→5,255 B) |
| browser rig + headless Edge `--dump-dom` (E4) | **crypto.subtle digest == node:crypto digest**; in-browser repack `sameDigestAsNode: true`; tamper → `HASH_MISMATCH:main.simon`; embed grants intersect/clamp (`gfx.segment` only; strict refusal recorded; `zeroAuthority: true`); pack 0.7 ms / verify 2 ms |

**Delivered:** `simon-cartridge/0.1` self-contained JSON format (entries +
SHA-256 + canonical digest; source/module hashes & versions; state/seed;
non-executable bounded assets; presentation; author/licence; capability
REQUESTS; resource bounds) with fail-closed verify and stable diagnostic
codes; `openForEmbed` trust boundary (verified-only admission, declarations
never grant, `min(requested, hostCap)` clamps, inert frozen plans); independent
naive oracle; sample cartridge containing the **genuine SIMON-004 exhibit
source** (blob `f9ec8808`); measurement rig; 15 tests.

**Defects found by measurement (recorded):** the verifier initially never
verified (unawaited async validator → early success, digest check skipped —
fixed, pinned by the `DIGEST_MISMATCH` probe); a fetch path error fed 404
text as source (caught by digest disagreement); one literal-`\n` shell-quoting
corruption (repaired via Threadmoth JSON route).

**Limits:** no production SUT involvement — production acceptance of this
format is untested and unclaimed; format `0.1` is a proposal (compatibility
policy open); boundary passes presentation aspect verbatim (host should
clamp); single-file JSON container with conservative 256 KiB/32-entry caps;
capability vocabulary is a prototype list pending the real manifest.

**Provenance:** all code original (MIT lane conventions); round-3 fixture
reused read-only; roadmap `ace6696` and production receipt `641045cc` read
read-only (latter not accepted, not relied on); no production edits, other
worktree writes, merges, paid APIs or downloads. ~15 Threadmoth mutations.

**Handoff:** Antigravity — the 17-code hostile table is a ready-made
CARTRIDGE-001 conformance suite; map `REQUESTABLE_CAPABILITIES`/resource keys
to the real manifests; `openForEmbed` output feeds the round-5 live-set stack
for EMBED-001 exhibits. Lucy — rerun 15/15 at the tested SHA; recommend an RFC
before production schema freeze.

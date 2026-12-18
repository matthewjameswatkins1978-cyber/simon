# EXPERIMENTS — research/graphics/round6 (SIMON-GRAPHICS-006)

Node v24.19.0, Windows 11, Edge 160 headless. Local evidence only; nothing
outside `research/graphics/round6/`; no paid calls or downloads.

## E1 — Mechanism tests (primary evidence)

```
node --test "research/graphics/round6/prototypes/lib/*.test.js"
```

**Observed: 15 tests, 15 pass, 0 fail, ~155 ms.**

| File | Tests pin down |
|---|---|
| `cartridge.test.js` (5) | pack→verify roundtrip with full report; **canonical digest stability + key-order independence**; **17-probe hostile fixture table with hand-derived codes** (`UNKNOWN_KEY:grants` authority smuggling, `HASH_MISMATCH`, `MISSING_ENTRY`, `MODULE_HASH_MISMATCH`, `ASSET_KIND_NOT_ALLOWED`, `PATH_INVALID`, `VERSION_UNSUPPORTED`, `CAPABILITY_NOT_REQUESTABLE`, `RESOURCE_OUT_OF_BOUNDS`, `RESOURCE_UNKNOWN`, `ASSET_BYTES_MISMATCH`, `STATE_INVALID`, `ENTRY_BYTES_MISMATCH`, `DIGEST_MISMATCH`, `PRESENTATION_UNKNOWN`, `ENTRY_TOO_LARGE`); pack refuses bad specs; format constants pinned |
| `embed-boundary.test.js` (6) | verified-only admission; **declarations never grant (empty allowlist → zero caps)**; strict refusal vs permissive strip; **resource clamps (min of request and host cap)**; inert frozen plan (no functions); presentation re-check at the boundary |
| `reference-oracle.test.js` (4) | canonicalisers agree exactly (independent implementations); **good cartridge: library + naive oracle agree on acceptance AND digest**; 8-mutation differential (both refuse every tampered doc); per-fault code agreement on single-fault fixtures |

## E2 — Full-lane regression (rounds 3 + 4 + 5 + 6)

```
node --test "research/graphics/round3/prototypes/lib/*.test.js" "research/graphics/round4/prototypes/lib/*.test.js" "research/graphics/round5/prototypes/lib/*.test.js" "research/graphics/round6/prototypes/lib/*.test.js"
```

**Observed: 142 tests, 142 pass, 0 fail** (72 + 27 + 28 + 15), ~326 ms.
Rounds 3–5 unmodified.

## E3 — Deterministic artifacts

```
node research/graphics/round6/prototypes/emit-artifacts.mjs   # run twice
```

Byte-identical both runs: `sample-cartridge.json` (genuine SIMON-004 exhibit
source, blob `f9ec8808`) and `cartridge-facts.json` (digest `f54d6d1e…31c8`;
naive oracle digest identical; `oracleAgreement: true`; raw 3,334 B vs
cartridge 5,255 B = +58% container overhead).

## E4 — Browser measurements (headless Edge 160)

```
node research/graphics/round6/prototypes/measurement/serve.mjs   # 127.0.0.1:8350
cmd /c ""%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" ^
  --headless --disable-gpu --dump-dom http://127.0.0.1:8350/round6/prototypes/measurement/measure-cartridge.html > dump.html"
```

Extracted `evidence/measured-cartridge.json` (delayed-load capture, real time):

| Measurement | Observed |
|---|---|
| Cross-implementation integrity | **crypto.subtle digest == node:crypto digest** (`f54d6d1e…`) — `agree: true` |
| In-browser repack portability | `sameDigestAsNode: true` (identical digest from identical spec) |
| Costs | verify 2 ms, pack 0.7 ms (this scale) |
| Embed boundary | granted `["gfx.segment"]`, denied `["music.tone","anim.keyframe"]`, clamped `{maxFuel:100000, maxNotes:128}`, strict refusal `EMBED_CAPABILITY_DENIED:…`, `zeroAuthority: true` |
| Tamper probe | refused `HASH_MISMATCH:main.simon` |
| Size | raw 3,334 B → 5,255 B (+58%) |

First run anomaly (recorded): `sameDigestAsNode: false` — traced to a
one-level `fetch` path error feeding the 404 body in as source; the digest
disagreement was the detector (FINDINGS F5).

## E5 — Mutation discipline (Threadmoth)

~15 committed mutations (async/await fix ×2 — the verifier-never-verified
defect, packer asset-bytes fix, literal-`\n` repair via JSON request route,
test-oracle corrections, fetch path fix, boundary presentation guard). One
harness `edit`-tool refusal worked around via the Threadmoth JSON route with
exact literals.

## E6 — Roadmap alignment and provenance

Roadmap `ace6696646a4d78a4f3d37df81d49a4af6ace2ef:docs/SIMON-0.1-ROADMAP.md`
read in full; this round targets CARTRIDGE-001 + EMBED-001 research needs
(format fields, trust-boundary rules, version/integrity requirements).
Production receipt `641045cc…` (SIMON-REPL-002C) observed read-only; not
independently accepted and not relied upon. All code original (MIT
conventions); round-3 fixture reused read-only; no production edits, other
worktree writes, merges, paid APIs or large downloads.

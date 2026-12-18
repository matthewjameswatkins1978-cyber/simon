# RECEIPT — research/graphics/round7 (SIMON-GRAPHICS-007)

**Tested SHA** `276e33f79080db773de55f950f7fc148f5484274` (clean tree; tests
re-run post-commit) · **final** = this commit (push-verified) · commissioned
by Lucy (authority Matthew), 2026-12-18. Rounds 1–6 preserved; all output
under `research/graphics/round7/` only. Anchors read read-only: production
snapshot `f8140aefcbdb75988b1be4dae252c891e129b612`, shared commission
`design/simon-0.1-roadmap@6990a09…:docs/SIMON-FRONTIER-AND-FORGOTTEN-RESEARCH.md`.

| Command | Observed |
|---|---|
| `node --test "research/graphics/round7/prototypes/lib/*.test.js"` | **14/14 pass** (~686 ms) — seeded oracles, deterministic counter-examples |
| rounds 3–7 regression (EXPERIMENTS E2) | **156/156 pass** |
| `node research/graphics/round7/prototypes/bench/bench.mjs` | `evidence/`: flatten-quality (0 misses vs 1–14 baselines), sdf-scaling (0 diffs; 9.3×–366× speedup), code-cost (~2.4k approx tokens total) |

**Delivered:** 8-candidate shortlist with domain/failure modes/licensing/
integration contracts/verdicts (CANDIDATES.md); two bounded original
prototypes with independent oracles — (1) adaptive tolerance-bounded cubic
flattening under a strict convex-hull bound (0 tolerance misses across 160
seeded curves + 2 scenes × 3 tolerances at matched budgets; sub-2 ms/scene),
(2) exact squared Euclidean distance transform via lower envelope of
parabolas (Danielsson 1980 → Meijster 2000 → Felzenszwalb–Huttenlocher 2012;
0 diffs vs brute force; 366× at 128²; 256² in 4.6 ms). Friendly API proposals
`gfx.bezier_path(p0..p3,tol)` and `gfx.sd_mask/sd_sample` — no new syntax.

**Negative results (recorded):** the classic ¾·line-distance flatness
shortcut is unsound for segment-Hausdorff (deterministic counter-example,
~9× miss — fixed via convex-hull bound); `INF=1e18` sentinels silently break
parabola arithmetic (fixed with an in-range sentinel); one hand-derived
oracle value was itself wrong (corrected); the first quality oracle measured
the wrong direction (reworked to exact point-to-segment).

**Limits:** finite oracle sampling (guarantee direction exact; sampled
direction slack labelled); timings machine-local; binary seeds only for the
EDT (signed/grayscale = small unprototyped extension); GPU deferred —
crossover not proven at bounded scene sizes.

**Provenance:** all prototypes clean-room original (MIT lane conventions);
no third-party code copied (Kurbo/Vello cited as method references with their
licenses noted); production snapshot and roadmap read read-only; no
production edits, merges, paid calls or downloads.

**Handoff:** Antigravity — the two builtins slot into `src/stdlib/gfx.ts`
pure-library style (bounds + fuel as existing); retain `bezier_pts` as the
uniform path. Lucy — rerun 14/14 at `276e33f…`; visual A/B dogfood per
RECOMMENDATIONS §5.

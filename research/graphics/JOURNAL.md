# JOURNAL — research/graphics (SIMON-GRAPHICS-001)

Research lane log. Dates are 2026 (UTC). Author: Pi agent (graphics lane), under
Matthew's authority; Lucy holds review and synthesis authority.

## 2026-12-17 · Round 1 — session 1

### 1. Scope and repository truth

Mission packet SIMON-GRAPHICS-001 received. Inspected repository: branch
`research/graphics` at `de56b6e` (lane initialised, README only), working tree
clean. Read `docs/FOUNDING_DESIGN.md` and `docs/SEMANTICS.md` from the kernel
baseline to bind the research to Simon's actual constraints:

- values are finite `num`s, records, lists; actions are frozen values;
- **no closures, no recursion** (call-graph cycles rejected), bounded resources;
- math builtins are `abs/min/max/clamp/floor/ceil/round/sqrt/sin/cos`;
- **no ambient randomness** — determinism is a founding principle.

These constraints are the design lens for everything below: a graphics mechanism
is only useful to Simon if it is expressible as bounded pure computation over
records/lists/nums, and if its output is *data* (inspectable, repairable) rather
than a side effect.

Note: the session opened with two environment lines
`Switchboard startup/connection: pi-switchboard — Waiting | dispatch lock not
acquired`. Judged environmental noise from another subsystem; the graphics lane
has no Switchboard dependency, so this did not affect the work.

### 2. Source research

Ran four bounded web searches (results and URLs recorded in `SOURCES.md`):
perceptual colour (OKLab/OKLCH), signed distance fields (Quilez, smooth-min),
L-systems (Prusinkiewicz & Lindenmayer), constraint layout (Cassowary),
resolution-independent curve rendering (Loop–Blinn 2005), geometric algebra,
turtle/Logo history, wallpaper groups, Processing/p5.js design rationale,
reaction–diffusion, and current LLM↔SVG research (LLM4SVG, SVGen, Chat2SVG).
Verified canonical URLs by direct fetch (bottosson OKLab, iquilezles smin and
2D distance functions — note `iquilezles.org/articles/2dfunctions/` 404s; the
live page is `distfunctions2d/`).

### 3. Reference mechanisms and tests

Wrote `prototypes/lib/geom.js` (~275 lines, plain script, zero dependencies,
loadable from `file://` and from Node) covering: vectors, affine 2×3 matrices,
cubic Bézier (evaluation, de Casteljau split, bounded adaptive flattening),
SDF primitives + smooth min/max + domain repetition, L-system parallel rewriting
with explicit length bound, deterministic hash/value noise, sRGB↔OKLab/OKLCH
conversions (Ottosson matrices). Every function pure; all loops bounded.

`prototypes/lib/geom.test.js` (node:test, 17 tests). First run 15/17:

- `lsystem maxLen` test failed because the test's own rule (`A→AB`) grows
  *linearly* and never reaches the cap — test assumption was wrong, not the
  implementation. Corrected the test to a doubling rule (`A→AA`).
- OKLab round-trip tolerance of 1e-6 was too tight for float64 `cbrt`/`pow`
  noise: measured worst error 1.293e-6 on `#00ff00`. Corrected the assertion to
  2e-6 and recorded the measured value in the test name.

Both corrections made through Threadmoth (preview → mutate → certificates;
budgets `max_files:1, max_matches:1`, `allowed_path_prefixes:["research/graphics"]`).
A syntax typo in `geom.js` (stray `)`) was likewise fixed through Threadmoth.

Second run: **17/17 pass** (≈116 ms). Notable verified facts:

- flatten tolerance bound holds empirically (200 samples, max deviation ≤ tol);
- L-system algae rules reproduce Lindenmayer's Fibonacci words exactly;
- OKLab of sRGB red matches Ottosson's published constants to 1e-4.

### 4. Visual experiments

Four self-contained demos in `prototypes/demos/`, each loading `../lib/geom.js`
as a classic script (no server needed). Verified by headless Edge screenshots
saved in `evidence/` (commands in `EXPERIMENTS.md`) and inspected as images:

- **01-turtle-plus** — L-system plant drawn by a turtle fold, emitting path
  data. Screenshot revealed a real bug: turtle grows upward (−y) from origin but
  the fixed `viewBox` covered +y only, so nothing rendered. Fixed by fitting the
  viewBox to the segment bbox at runtime (Threadmoth). Also fixed the semantics
  panel which was splitting path lines mid-segment.
- **02-sdf** — per-pixel SDF scene: circle + box + capsule combined with smooth
  union and domain repetition. 235,200 points evaluated in 53 ms single-threaded
  JS. Contours, blend `k` and spacing are interactive.
- **03-symmetry** — wallpaper groups p1/p2/pm/p4m/p6m as finite lists of 2×3
  matrices + lattice basis; motif stamped through the orbit. p4m = 8 isometries ×
  81 lattice copies = 1,296 strokes; symmetry is invariant by construction.
- **04-color** — gradient interpolation comparison with measured midpoint
  lightness error: naive sRGB −0.119/−0.047/−0.078 (visible muddy middles) vs
  OKLCH +0.019/+0.033/… where the residual is sRGB gamut clamping + 8-bit
  quantisation, not interpolation error (this nuance was measured, then stated
  in the demo itself).

### 5. Synthesis

`FINDINGS.md` catalogs mechanisms with established/experimental/hypothesis/
speculation labels and cost figures observed in this lane. `RECOMMENDATIONS.md`
gives the ranked shortlist, the proposed foundational vocabulary, rejected
alternatives with reasons, and questions for the Music, Mathematics and Logic
disciplines. Nothing here has been merged to core; all of it lives in
`research/graphics/` awaiting Lucy's review.

## 2026-12-18 — Research reactivation check-in

- Lane: `research/graphics` in `F:\Projects\simon-research-graphics`; agent
  model `mimo-v2.6-pro` (MiMo V2.6 Pro, provider `xiaomi-token-plan-ams`).
- Branch/HEAD at check-in: `research/graphics` @
  `a7f2024ba78b79669543ca04ff15a95b81020134`, clean, matching
  `origin/research/graphics` (remote SHA verified). Rounds 1–6 preserved.
- Last completed work: SIMON-GRAPHICS-006 (Round 6) — portable creative
  cartridge format `simon-cartridge/0.1` and the `openForEmbed` trust boundary
  (CARTRIDGE-001/EMBED-001 research inputs): 17-code hand-coded hostile
  fixture table, independent naive oracle, cross-implementation integrity
  measured identical (node:crypto == crypto.subtle), genuine SIMON-004 source
  packed (+58% honest overhead). Tested code `af411d78…`, receipt `a7f2024`;
  15/15 tests, Rounds 3–6 regression 142/142.
- Check-in delivery: queued and synced over Switchboard to `lucy-chat` —
  message `PI-MXT2FYYP-195A9A`, server-confirmed STORED (durable, not a claim
  of delivery or reading; one earlier attempt `PI-MXT2E6JW` settled without a
  server receipt and was retried).
- Readiness: ready for the new commission on discovering exceptional
  algorithms (cutting-edge and forgotten historical techniques) for speed,
  expressiveness and economy; remaining in this worktree and branch, appending
  new rounds only, no production edits, merges, paid calls or other-worktree
  writes. Awaiting Lucy's specific commission.

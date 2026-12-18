# SIMON-BABY-001A — Capability Audit, Reuse Register, and Ownership Plan

**Commission:** `SIMON-BABY-001A`  
**Contract Version:** `simon.baby.v1`  
**Branch:** `creative/baby-collection` (HEAD `06ae15f16e20835e11ad6d0c8943192db823aaf8`)  
**Companion Architecture:** [`docs/baby/ARCHITECTURE.md`](ARCHITECTURE.md)

---

## 1. Capability Audit & Reuse Register

All dispositions follow Simon's core invariants: zero runtime dependencies, browser + Node purity, MIT-compatible provenance, and no speculative core-language expansion.

### 1.1 Shared Core, Discovery, Host, and Cartridge Infrastructure

| Requirement | Disposition | Existing Source / Research Reference | License / Provenance | Cost / Notes |
|---|---|---|---|---|
| Kernel, type system, `isAssignable`, checker, holes, `patchNode` | **Reuse unchanged** | `src/core/*` (`types.ts`, `checker.ts`, `eval.ts`, `inspect.ts`) | MIT (Simon) | Frozen core; zero changes permitted |
| Exact rational time `RatValue` | **Reuse unchanged** | `src/core/rational.ts`, `src/stdlib/time.ts` (`STD_TIME`) | MIT (Simon) | 8 pure functions; exact ticks & windows |
| Layered semantic discovery & diagnostics | **Adapt (additive)** | `src/library/contract.ts`, `registry.ts`, `discovery.ts`, `validate.ts`, `docs.ts` | MIT (Simon; adapted from WIT/Unison/CUE/Racket/AILANG) | Add optional `creative?: CreativeComponentContract` overlay on `SemanticContract`; no parallel registry |
| Host authority & plan re-validation | **Reuse unchanged** | `src/host/runner.ts`, `src/host/registry.ts` | MIT (Simon) | `HostGrants`, `CapabilityManifest` |
| Shared animation clock & lookahead | **Reuse / Adapt** | `exhibit/lib/shared-clock.ts`, `exhibit/lib/lookahead-scheduler.ts` | MIT (Simon) | Host-side bounded frame clock (`<= 120 fps`, `<= 4096` frames default) |
| Portable cartridge (`simon.cartridge.v1`) | **Reuse (merge prereq)** | `src/cartridge/*` on `origin/integration/portable-cartridges` (`f017762`) | MIT (Simon; informed by Graphics R6 `af411d7`) | Must be merged into `creative/baby-collection` in Step 0 before Stage B |
| Incremental memo & wave scheduling | **Defer (shared follow-up)** | `src/compute/memo.ts`, `schedule.ts`; `research/logic` R7 (`c49c613`) | MIT (Simon) | Logic R7 flagged `cacheEligible:false` / `MAY_FAIL` gap; track separately |

### 1.2 Simon Baby Sound (`baby.sound`)

| Requirement | Disposition | Existing Source / Research Reference | License / Provenance | Cost / Notes |
|---|---|---|---|---|
| Scales, EDOs, intervals, transposition, inversion, basic voice lead | **Reuse unchanged** | `src/stdlib/music.ts` (`STD_MUSIC`, 14 functions) | MIT (Simon) | Pure, deterministic |
| Global constrained voice leading | **Reuse unchanged** | `src/stdlib/music-voicing.ts` (`STD_MUSIC_VOICING`, accepted `CREATIVE-002B` `1ecea95`) | MIT (Simon) | Exact dyadic cost algebra; do not reopen |
| Pattern algebra, Euclid, canon, tracks, arrange | **Reuse / Adapt** | `src/stdlib/pattern.ts` (`STD_PATTERN`, 17 functions) | MIT (Simon; clean-room pattern-query mechanism; **no** TidalCycles GPL-3.0 or Strudel AGPL-3.0 code) | Wrap with Roland-style ≤64-step groovebox façade (accent, swing, ratchets, probability, p-locks, choke) |
| Offline ADAA2-LUT / 4x OS WAV synthesis | **Reuse / Adapt** | `src/host/audio-synth.ts`, `src/host/audio-capabilities.ts` (`audio.render_wav`) | MIT (Simon; Music R6 `6c597ec`; **no** FAUST GPL/LGPL code) | Extend host synth with shared VA/FM/noise/filter/envelope/LFO engine + 12 curated Stage B recipes |
| 12-bit multivoice sampler (Stage B core) | **Missing (build)** | `docs/SIMON-BABY-001.md` §Baby Sound | Clean-room MIT | Host-owned mono sample slots, 8–48 kHz, 12-bit source quantisation, float mix, pitch/rate/reverse/loop/slicing |
| MIDI export (SMF Type 0/1) | **Missing (build)** | `src/stdlib/time.ts` (`time.to_ticks`) | Clean-room MIT | Host/pure bounded byte encoder |
| Artificial Ears (structural + rendered) | **Missing (build)** | Music R6 `synth_alias_metrics` (`6c597ec`) | Clean-room MIT | Peak, RMS, crest, spectral centroid/rolloff, ZCR/roughness proxy, clipping, note/rhythm density |
| Remaining 36 recipes, pitch/time warp, granular/formant, FLAC, live AudioWorklet | **Defer (Stage C)** | `docs/SIMON-BABY-001.md` | — | Explicit Stage C expansion after Stage B audition |

### 1.3 Simon Baby Graphics (`baby.graphics`)

| Requirement | Disposition | Existing Source / Research Reference | License / Provenance | Cost / Notes |
|---|---|---|---|---|
| 2D matrices, turtle, Bézier, SDF primitives, HSL, EDT mask/sample | **Reuse unchanged** | `src/stdlib/gfx.ts` (`STD_GFX`, 17 functions) | MIT (Simon; Graphics R1–R7 `276e33f`, Ottosson OKLab, Quilez SDF, convex-hull Bézier) | Clean-room MIT |
| Scene graph elements, transforms, compose | **Reuse unchanged** | `src/stdlib/scene.ts` (`STD_SCENE`, 16 functions) | MIT (Simon) | Editable immutable scene records |
| Host-side exact unsigned squared EDT atlas | **Reuse unchanged** | `src/host/edt-atlas.ts` (`EDT_ATLAS_DEFAULTS`, Felzenszwalb–Huttenlocher 2012) | MIT (Simon; Graphics R7 `276e33f`) | Bounded `<= 2048x2048`; unsigned `dist2` only |
| OKLab/OKLCH perceptual color & palette harmony | **Adapt (port from R1)** | `research/graphics/prototypes/lib/geom.js` (Ottosson matrices) | MIT (clean-room) | Expose in `baby.graphics` pure color module |
| Ink, Press, Vector/Turtle, Geometry recipes (8 Stage B) + SVG export | **Missing (build)** | Graphics R1–R7 (`research/graphics` `d654d40`), L-systems, wallpaper groups | MIT (clean-room) | Seeded medium-dependent imperfection (ink spread, hatching, riso misregistration, paper grain) |
| Keyframe/timeline animation helpers | **Adapt** | `src/host/exhibit-capabilities.ts` (`anim.keyframe`), `SharedClock` | MIT (Simon) | Pure keyframe evaluation + host frame emission |
| Artificial Eyes (scene + visual metrics) | **Missing (build)** | `docs/SIMON-BABY-001.md` §Baby Graphics | Clean-room MIT | Bounds, overlaps, clipping, OKLCH distribution, WCAG/APCA contrast, edge density, negative space, visual weight |
| Remaining 40 recipes, watercolor fluid, photo optics, 3D, PDF/video | **Defer (Stage C)** | `docs/SIMON-BABY-001.md` | — | Deferred until Stage B visual review |

### 1.4 Simon Baby Maths (`baby.maths`)

| Requirement | Disposition | Existing Source / Research Reference | License / Provenance | Cost / Notes |
|---|---|---|---|---|
| Symplectic Euler, Verlet, harmonic oscillator, Neumaier compensated sum | **Reuse unchanged** | `src/stdlib/math.ts` (`STD_MATH`, 14 functions) | MIT (Simon; Math R7 `f76cd73`) | Note: CORDIC explicitly **rejected** (300× slower than `Math.sin`) |
| Seeded PRNG & R² low-discrepancy 1D/2D | **Reuse unchanged** | `src/stdlib/rand.ts` (`STD_RAND`, 5 functions) | MIT (Simon; Math R7 `f76cd73`) | Deterministic safe-integer seeds |
| 19-op pure field expression trees, SSA tape, forward dual gradient | **Adapt (port from R3)** | `research/mathematics/round3/` (`a9590a4`) | MIT (clean-room) | `depth <= 48`, `nodes <= 512`, `inputDim <= 4`, `S|V2|V3` |
| Exact 2D rotation/spiral cells | **Adapt (port from R7)** | `research/mathematics/round7/` (`f76cd73`) | MIT (clean-room) | 1.5 ns/step, `1.4e-11` drift @ 1e6 steps |
| Damped inverse fitting (`field-fit/1`) | **Adapt (port from R6)** | `research/mathematics/round6/` (`b859488`, `de26fe1`) | MIT (clean-room) | Failure-as-values, precomputed cost bounds |
| Complex numbers, vec/mat, stats/distributions, bounded 1D FFT, `explain`, CSV/JSON/LaTeX | **Missing (build)** | `docs/SIMON-BABY-001.md` §Baby Maths | Clean-room MIT | Bounded sizes; exact vs approximate vs estimated tags |
| General symbolic CAS, bigfloats, PDE/GPU solvers | **Defer (Stage C)** | `docs/SIMON-BABY-001.md` | — | Host-side optional packs later if justified |

### 1.5 Simon Baby Connect (`baby.connect`)

| Requirement | Disposition | Existing Source / Research Reference | License / Provenance | Cost / Notes |
|---|---|---|---|---|
| `SimonType` assignability & discovery matching | **Reuse unchanged** | `src/core/types.ts` (`isAssignable`), `src/library/discovery.ts` | MIT (Simon) | Zero competing type system |
| `Timebase` rational arithmetic | **Reuse unchanged** | `src/stdlib/time.ts`, `exhibit/lib/shared-clock.ts` | MIT (Simon) | Exact `RatValue` conversions |
| Typed patch graph, wire/unit/rate validation, cycle/delay check, adapters, universal modulation, bounded queues | **Missing (build)** | `docs/baby/ARCHITECTURE.md` §§3–4; `research/logic` (`c49c613`) | Clean-room MIT | Pure patch graph + deterministic evaluator |
| Patch serialization into `simon.cartridge.v1` `initialState` | **Missing (build)** | `src/cartridge/` (`f017762`) | Clean-room MIT | Round-trip save/reopen |
| External host connectors (MCP, HTTP, WS, MIDI, OSC, serial, files) & GUI patchbay | **Defer (Stage C)** | `docs/SIMON-BABY-001.md` §Baby Connect | — | Host-held credentials + tainted-data boundary in Stage C |

---

## 2. Ownership, Branching & Write-Boundary Register

| Owner | Role / Packet | Branch | Exclusive Write Boundaries | Forbidden Edits |
|---|---|---|---|---|
| **Antigravity** | Architecture & Integration Owner | `creative/baby-collection` | `docs/baby/*`, `src/baby/shared/*`, `src/library/*`, `src/cartridge/*` (merge), `package.json`, `examples/baby/demo/*` | Never reopen accepted `music-voicing.ts` math |
| **Music Specialist** | `SIMON-BABY-SOUND-001` | `baby/sound-001` | `src/baby/sound/*`, `src/host/baby-sound-*`, `tests/baby_sound*.test.ts`, `examples/baby/sound/*` | `src/core/`, `src/baby/shared/`, `package.json`, other frameworks |
| **Graphics Specialist** | `SIMON-BABY-GRAPHICS-001` | `baby/graphics-001` | `src/baby/graphics/*`, `src/host/baby-graphics-*`, `tests/baby_graphics*.test.ts`, `examples/baby/graphics/*` | `src/core/`, `src/baby/shared/`, `package.json`, other frameworks |
| **Maths Specialist** | `SIMON-BABY-MATHS-001` | `baby/maths-001` | `src/baby/maths/*`, `tests/baby_maths*.test.ts`, `examples/baby/maths/*` | `src/core/`, `src/baby/shared/`, `package.json`, other frameworks |
| **Logic Specialist** | `SIMON-BABY-CONNECT-001` | `baby/connect-001` | `src/baby/connect/*`, `tests/baby_connect*.test.ts`, `examples/baby/connect/*` | `src/core/`, `src/baby/shared/`, `package.json`, other frameworks |

**Shared Interface Change Protocol:** `simon.baby.v1` is versioned. If a specialist agent discovers a genuine gap in `src/baby/shared/` or `docs/baby/ARCHITECTURE.md`, it must post the proposed delta on GitHub issue `#4` for Antigravity review rather than silently editing shared files or another framework's directory.

### 2.1 Specialist Collaboration Protocol

The four Pi specialists collaborate directly, proactively, and economically throughout implementation:

- **Share & Assist:** Share useful algorithms, research, prototypes, and discoveries; ask other specialists for domain expertise when encountering problems; offer assistance when another specialist hits a blocker.
- **Cross-Review & Reuse:** Review proposed interfaces from the perspective of each specialist's own library, test each other's components in practical cross-library examples, and eliminate duplicated mechanisms.
- **Key Pairings:**
  - **Maths ↔ Sound:** oscillators, modulation, and DSP.
  - **Maths ↔ Graphics:** geometry, fields, and procedural art.
  - **Sound ↔ Graphics:** audiovisual expression.
  - **Connect ↔ All Three:** continuous interoperability, typed sockets, adapters, and shared timing.
- **Channels & Boundaries:** Use Switchboard where operational, with GitHub issue `#4` as the durable record. Respect individual write boundaries—collaboration never grants permission to unilaterally modify another specialist's code. Report shared architectural issues to Antigravity; Antigravity coordinates integration rather than bottlenecking every peer conversation.

---

## 3. Verified Communication Mechanism

- **Verified Durable Channel:** GitHub `matthewjameswatkins1978-cyber/simon` — branch `creative/baby-collection` and issue `#4`. All four specialist agents can fetch `origin/creative/baby-collection`, recover [`docs/baby/ARCHITECTURE.md`](ARCHITECTURE.md), [`docs/baby/REUSE_AND_OWNERSHIP.md`](REUSE_AND_OWNERSHIP.md), and their packet in [`docs/baby/packets/`](packets/), and post dependency/status updates on issue `#4`.
- **Switchboard Status (Observed):** During Stage One preparation, `sb_endpoints` failed with `Credential has expired`. Switchboard is therefore **not** assumed operational until credentials are refreshed. No specialist agent is assumed notified or activated until explicitly confirmed after Lucy's Stage One acceptance.

---

## 4. Recommended Integration Sequence

1. **Gate 1 (Current):** Lucy reviews and accepts `SIMON-BABY-001A` on `creative/baby-collection` and GitHub issue `#4`.
2. **Step 0 (Antigravity Pre-Parallel Prep):**
   - Merge accepted `integration/portable-cartridges` (`f017762`) into `creative/baby-collection` (with Matthew/Lucy sign-off).
   - Land the minimal shared TypeScript contract types (`src/baby/shared/contracts.ts`, zero deps) and the optional `creative?` field on `SemanticContract` in `src/library/contract.ts`.
3. **Step 1 (Parallel Stage B Implementation):** Activate the four Pi specialist agents in parallel worktrees branched from updated `creative/baby-collection`.
4. **Step 2 (Ordered Integration by Antigravity):**
   - Merge `baby/maths-001` -> `baby/connect-001` -> `baby/sound-001` & `baby/graphics-001`.
   - Wire the integrated *Harmonic Engraving* audiovisual demo and Toolglass selective embed.
   - Run `npm test`, `simon doctor`, `npm run bench`, cartridge round-trip, and independent inspection.
5. **Step 3 (Stage C Breadth Expansion):** Expand recipe banks, DSP warp/granular, and external connectors in measured batches only after Matthew's human audition and visual review of Stage B.

### 4.1 Stage B Integration Obligations (Baby Connect & Antigravity)

The Step Zero cross-domain cartridge demonstration is a smoke test over existing Console capabilities, not a complete Baby patch executor. During Stage B integration, Baby Connect and Antigravity must wire the shared helpers into the Baby project save/load/run boundary:

1. Integrate transient media-handle refusal (`assertNoTransientHandles`) into Baby project persistence.
2. Verify component pins (`verifyComponentPins`) before execution, refusing missing or drifted pins.
3. Validate saved patch graphs and initial state on reopening before any execution.
4. Resolve media handles through trusted host session/domain metadata (`MediaHandleRegistry`).
5. Refuse invalid Baby projects before executing any host effects (with negative tests for denial).

---

## 5. Material Risks, Unresolved Questions & Deferred Capabilities

| Risk / Question | Impact | Mitigation |
|---|---|---|
| `integration/portable-cartridges` (`f017762`) is not yet merged into `creative/baby-collection` | `src/cartridge/` is absent on `creative/baby-collection` today | Merge `f017762` in Step 0 before parallel branches are cut |
| Switchboard credential expired (`sb_endpoints` error) | Live agent-to-agent Switchboard messaging unavailable | Use GitHub issue `#4` + `creative/baby-collection` as durable authority; refresh Switchboard separately if desired |
| `src/compute/` `cacheEligible:false` / `MAY_FAIL` conservatism (Logic R7) | Memoization skips trivial pure arithmetic | Track as separate Antigravity/Logic follow-up; does not block Stage B |
| Browser+Node zero-dep PNG rasterization & font metrics | Pure JS PNG/font rendering can bloat bundles or lack metrics | Stage B outputs editable **SVG** as primary pure format; optional host PNG/canvas rasterizer lives behind a host capability |
| 12-bit sampler time-warp & granular DSP complexity | High CPU/memory risk if unbounded | Stage B delivers 12-bit quantisation, variable rate, reverse, loop, and basic slicing; pitch/time warp deferred to Stage C |
| Bundle-size creep | Violates Toolglass selective-embed economy | All Baby frameworks are opt-in `./baby/*` subpaths; `embedded`/`runtime`/`core-host` must remain unchanged |

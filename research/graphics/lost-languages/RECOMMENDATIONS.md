# Prioritised Recommendations & Proposed Roadmap

**Contract:** SIMON-VISUAL-RESEARCH-001 · Baseline SIMON v0.1.0 (`9794085`).
This does **not** commit SIMON to implementing anything. Recommendations are
proportionate to observed capabilities (`SIMON-AUDIT.md`) and historical value
(`DOSSIER.md`, `TECHNIQUES.md`).

---

## 1. Immediate opportunities using existing SIMON v0.1.0

All of these are available now through composition — no framework change.

1. **Harmonic machinery as a first-class *example*, not a feature.** Compose
   `sin/cos` or `math.osc_*` with `std.gfx.mat_rotate/apply_pt` and
   `std.scene.circle/polyline` to make Whitney-style differential-rotation
   scenes. Verified runtime probe: `harmonic_orbit_probe.simon` produces 8
   deterministic circles (`simon-plan.json`). Add an example recipe/document
   rather than a new keyword.
2. **Plotter/controlled-disorder compositions.** Combine `std.rand.hash`/
   `rand.next` with `std.gfx` transforms and `baby.graphics`
   geometry/ink/vector recipes. Use a bounded amplitude function `a(row)` to get
   Nees/Molnár-style order→disorder gradients (Study 03).
3. **L-system + turtle + print media.** Use `gfx.vector_lsystem` +
   `std.gfx.turtle_path` + `ink_*/press_*` recipes for botanical/plotter-like
   works; use `gfx.geometry_wallpaper` (p4m/p6m) for symmetry; `gfx.geometry_opart`
   for optical vibration.
4. **Perceptual colour and palette-as-data.** Use `oklch_hex`, `mix_oklch`,
   `palette_harmony`, `contrast_wcag`; cycle palettes with list `rotate/cycle`
   (Study 04) instead of inventing a palette primitive. Prefer OKLCH over HSL
   for colour transitions where the existing `HSL` legacy helper would muddy
   midpoints (prior lane measured this).
5. **Shared time/counterpoint with existing pattern/music libraries.** Use
   `std.time` rationals + `std.pattern` (`onsets`, `euclid`, `canon`, `stack`,
   `scale_time`) to coordinate visual events and musical voices; `baby.graphics`
   `beat_to_frame`, `beat_keyframe_value`, `track_sample`, `event_fold_value`
   already evaluate in the beat domain. This is the practical visual
   orchestration layer today (`ORCHESTRATION.md`).
6. **Hybrid painted/printed surfaces.** Use `ink_*`, `press_*`, `pigment_*`,
   `pixel_*`, `optics_*`, `paper_grain`, `misregister_offsets`,
   `line_weight_profile`; export with `scene_svg`/`art_svg` for editable results
   (Study 07). The "pseudo-CGI" British lesson maps directly to these
   constraint-and-craft media models.
7. **Score/instruction export.** Emit timed JSON/SVG scores (Study 06) for
   movement, lighting or projection from pure data; keep device control outside
   SIMON.
8. **Make the underexplored historical ideas visible to artists.** Publish
   research examples for Laposky/Whitney (harmonic orbits), Bonačić (LFSR shared
   law), video feedback (needs host), paleo-plotter constraint — through
   examples/docs, not new syntax.

---

## 2. Small, high-value framework extensions

Only two pure-op extensions are endorsed, matching the independent maths
audit (`research/mathematics/visual-maths/`, commit
`6890993ab44f8bc1ad4320cec03270d7b4e3f6b7`). Both are small, pure, data-shaped,
browser+Node pure, and respect zero dependencies / no closures / no recursion.

### E1 · `gfx.resample_path(points, n, mode?)` — arclength path sampling / morph helper

- **Expressive benefit:** Makes shape morphing and constant-speed motion natural
  (T14; Foldes/NRC interpolation, CTG shape interpolation). Without it, linear
  parameter interpolation bunches vertices and produces uneven motion; authors
  either accept artefacts or hand-normalise outside Simon.
- **Implementation implications:** pure function over `list<Pt>` → `list<Pt>` of
  length `n` (or `{points, lengths}`); cumulative chord length + binary/linear
  resampling; explicit caps (input/output points, coordinate bounds); reject
  degenerate/empty paths cleanly. Deterministic float arithmetic; optional
  `mode: "arclength"` only (avoid over-general API).
- **Dependencies:** none beyond core lists/math; consistent with `std.gfx`.
- **Acceptance evidence:** deterministic output; `resample_path(circle, n)`
  spacing error bounded by tolerance vs exact arclength; endpoints preserved;
  monotone parameter; cap/empty/NaN refusals tested; round-trip/golden SVG
  example; existing test suite remains green.

### E2 · bounded generic rewriting (`seq.rewrite` or similar) bridging to `turtle_path`

- **Expressive benefit:** Generalises `gfx.vector_lsystem` beyond its fixed
  plant recipe to arbitrary bounded string/term rewriting (L-systems, formal
  grammars, motif rewriting) while reusing `std.gfx.turtle_path` for geometry.
  Reinforces T05 and the "program as procedure" lineage.
- **Implementation implications:** pure `rewrite(input, rules, iterations,
  maxLen) -> {string, truncated}` with explicit cap and truncation reported as a
  value (not a crash); rules as data records/lists (no closures); deterministic;
  must handle rule gaps (symbols without rule pass through). Avoid recursion;
  iterative expansion with fuel/list-size limits. Could live in `std.gfx` or a
  small `std.seq`/`std.pattern` namespace; prefer minimal naming.
- **Dependencies:** core; `std.gfx.turtle_path` already exists.
- **Acceptance evidence:** exact reproduction of Lindenmayer algae Fibonacci
  words; cap triggers with `truncated: true` and exact length; deterministic;
  invalid rule inputs refused; integration example feeds rewritten string to
  `turtle_path` and produces golden SVG; regression suite green.

### E3 (optional, tiny) · finite-field / LFSR step (`math.lfsr_step` or `rand.galois_step`)

- **Expressive benefit:** Gives Bonačić-style shared deterministic state for
  image, sound and movement with a very long period from tiny state (T16,
  Study 08). Because it is a pure integer recurrence, it is a natural bridge
  between music and graphics *without* audio-visualisation.
- **Classification:** small pure op, but *optional* — expressible today with
  arithmetic though awkward. If added, keep it minimal and bounded
  (bit-width integer in [2,31], taps mask, non-zero state required; returns next
  state and/or normalised value). Do **not** add a "Galois art" subsystem;
  mappings to pixels/notes stay user data.
- **Dependencies:** core arithmetic; no new types needed.
- **Acceptance evidence:** maximal-length period verified for documented tap
  sets (e.g. 8-bit `0xB8` → 255 distinct states, period 255); seed 0 refusal;
  determinism; bounded integer domain; cross-checked JS/TS reference and a
  SIMON program reproducing Study 08's first 8 states; regression suite green.

**Explicitly NOT recommended as new primitives** (already short compositions):
Lissajous/harmonic rotor primitive, bounded jitter primitive, palette-cycling
primitive, point-feedback primitive, per-effect keywords. Reuse `sin/cos`,
`math.osc_*`, `std.gfx` transforms, `std.rand`, `oklch_*`, list `rotate/cycle`.

---

## 3. Longer-term research opportunities (host/integration)

### L1 · Host-owned bounded persistent raster buffer (feedback / accumulation)

- **Expressive benefit:** Unlocks T11/T12/T13 — video-feedback persistence,
  palette cycling on indexed pixels, scanline/raster displacement — the largest
  genuinely missing expressive class. Study 05 demonstrates the mechanism and
  boundedness (decay 0.952, scale 0.966, rotation 0.035 rad/frame; final max
  0.865).
- **Implementation implications:** host capability, not kernel value. A bounded
  grid (width/height caps, e.g. ≤512² per existing preview bounds or lower),
  explicit decay/clamp, affine resample step, deterministic fixed-step order,
  clear refusal on size/NaN; output PNG/frames through existing preview-style
  encoder. Possibly session-scoped state in host/exhibit runner (like scene
  store research in Rounds 5–6). Must not introduce runtime dependencies.
- **Dependencies:** host preview/session infrastructure; Greyhound/exhibit host
  contract; budgeting/frame timing.
- **Acceptance evidence:** deterministic recurrence vs independent reference
  (oracle) for N steps; boundedness proof/check under decay<1 and finite
  impulses; explicit size/limit refusals; measured host timing marked as
  host-local (no Pi claim); PNG/SVG evidence; graceful degradation to vector
  when capability not granted.

### L2 · Palette-LUT cycling / image-aware host surface

- **Expressive benefit:** 1980s indexed-colour animation language (T12) at
  near-zero cost; also permits external texture/asset compositing (T17) where
  procedural media are insufficient.
- **Implementation implications:** host colour table + index grid capability;
  explicit palette bounds and colour space (hex/OKLCH); permission-gated image
  input if added. Keep kernel authoring in palette-as-data.
- **Dependencies:** L1 or equivalent host raster surface; asset/capability
  authority model.
- **Acceptance evidence:** cycling period matches palette length; palette swap
  changes output without index changes; deterministic PNG/SVG reference;
  refusal on out-of-range index/palette; no silent file/network access.

### L3 · Performance/controller host adapter for a portable SIMON instrument

- **Expressive benefit:** Makes order/disorder, phase/ratio, persistence decay,
  palette, mutation and gating genuinely performable (see `INSTRUMENT.md`);
  connects exact rational time to live audio/MIDI/display/projection.
- **Implementation implications:** host clock + controller mapping config;
  deterministic visual state as a pure function of beat position where possible;
  explicit control ranges/deadzones; safe reset/unison gesture; graceful
  degradation ladder; no kernel loop. Reuse prior R4 lookahead/AV-sync concepts
  and Greyhound playback rather than building a new engine.
- **Dependencies:** Greyhound/host playback, MIDI/OSC/controller adapter,
  audio output; projector/display presentation.
- **Acceptance evidence:** measured host-local scheduling jitter and frame
  timing documented with hardware model and resolution; deterministic score
  trace identical across frame rates; controller mapping unit tests; documented
  degradation behaviour; **no Pi/GPU performance claim without measurement**.

### L4 · Host-side field synthesis (reaction–diffusion / cellular automata)

- **Expressive benefit:** Organic patterning and local operations (T07) beyond
  current DLA/phyllotaxis/plasma recipes.
- **Implementation implications:** capped iteration budget, deterministic update
  order, two-buffer recurrence, explicit parameter bounds, host-side only;
  kernel supplies rules/parameters/seed as data.
- **Dependencies:** L1-style host buffer; performance budget.
- **Acceptance evidence:** deterministic output for fixed seed/parameters;
  iteration/time cap with refusal or truncation report; parameter sensitivity
  documented; host-local timings labelled; no kernel state.

### L5 · Physical/spatial output (lighting, projection, movement instructions)

- **Expressive benefit:** Extends Study 06's score to installations/light
  sculpture (Bonačić's public façades, New Tendencies kinetic art). Shared
  mathematical state can drive spatial/lighting projections independently.
- **Implementation implications:** standardise an exported instruction record
  (timed spatial transforms/colours/intensities) and keep protocol adapters
  external; no hardware design in this mission.
- **Dependencies:** external host adapters (DMX/MIDI/OSC/robotics).
- **Acceptance evidence:** schema validation, deterministic score, round-trip
  sample, no hardware claim without measurement.

---

## 4. Ideas not worth pursuing (with reasons)

| Idea | Verdict | Reason |
|---|---|---|
| Dedicated harmonic/Lissajous/rotor primitive or keyword | **Reject** | Short composition of `sin/cos`, `math.osc_*`, `std.gfx` transforms; a keyword adds vocabulary without capability. |
| Per-artist/per-era effect library (e.g. "Whitney", "Molnár" commands) | **Reject** | Fragments a small vocabulary and encourages copying compositions instead of understanding mechanisms. Teach principles via examples. |
| "Visual music" unified object that fuses image+audio into one timeline structure | **Reject** | Forces false equivalences; existing rational time + pattern tracks + independent projections already cover shared clock and counterpoint without collapsing domains. |
| Mapping audio amplitude/pitch directly to visual size/colour as the primary orchestration model | **Reject** | Conventional audio-visualisation; collapses visual autonomy; shared mathematical state with independent projections is stronger. |
| Full 3D engine / scene graph / photoreal renderer in SIMON core | **Reject for core** | Huge surface, dependency gravity, retained mutable state; `gfx.vector_project3d` + matrices + SDF fields suffice for expressive 3D; external engines can host. |
| Real-time raster feedback / CA / reaction–diffusion *inside* pure kernel | **Reject** | Requires persistent mutable buffers and unbounded iteration; violates purity/boundedness. Host-owned capability is the right layer. |
| Raster-only / raw pixel buffers as kernel values | **Reject** | Not inspectable/repairable data; scene/SVG/path data and pure field expressions are the source of truth; raster is a host renderer. |
| Generic constraint solver / layout engine in core | **Defer/reject** | Worst-case bounds and size disproportionate; simple align/distribute combinators and existing scene functions first. |
| Ambient randomness for generative art | **Reject** | Breaks determinism/reproducibility/repair; seeded `std.rand`/`gfx.hash2` already suffice. |
| Differentiable/neural renderer in core | **Reject** | Nondeterministic, heavyweight dependencies, external ecosystem; monitor only. |
| Copying historical artworks as studies | **Reject** | Copyright/attribution and originality; use documented principles in original studies (this collection's Studies 01–08). |
| Exhaustive archival catalogue without mechanisms | **Reject** | Mission asks for reusable mechanisms and proportionate recommendations, not trivia; dossier prioritises causal mechanisms. |

---

## 5. Concise proposed roadmap (not a commitment)

| Phase | Scope | Depends on | Evidence gate |
|---|---|---|---|
| **Phase 0 — Compose what exists** | Publish examples/docs for harmonic machinery, bounded disorder, L-systems, perceptual palettes, beat-domain counterpoint, hybrid print media using existing functions; run visual studies as acceptance demos. | none | Examples check/plan on v0.1.0; deterministic SVG/PNG evidence; no new API. |
| **Phase 1 — Two small pure ops** | `gfx.resample_path`; bounded `seq.rewrite` → `turtle_path`; optionally `math.lfsr_step` (tiny). | core only | Unit/oracle tests (arclength bounds, Fibonacci words/caps, LFSR period 255); regression suite; golden SVG. |
| **Phase 2 — Host persistent surface** | Bounded raster buffer capability (feedback/accumulation, palette LUT, displacement), following host preview/session patterns. | host/exhibit runner + budget rules | Independent oracle recurrence, determinism/bounds tests, capability refusal when not granted, host-local timing labelled. |
| **Phase 3 — Live instrument shell** | Clock/controller mapping, deterministic beat sampling, degradation ladder, score export. | Greyhound/host playback, Phase 2 optional | Measured schedule/frame timing on named host hardware; same score trace across frame rates; no unmeasured Pi claims. |
| **Phase 4 — Extended research** | Host field synthesis (RD/CA), physical/lighting adapters, texture/image inputs. | Phases 1–3 | Per-capability oracles, bounds/refusals, documented limits. |

**Success criteria for any future phase:** expressive benefit visible in an
original study; no violation of zero dependencies/browser+Node purity/host
authority; deterministic reproducible evidence; no vocabulary bloat when
composition suffices.

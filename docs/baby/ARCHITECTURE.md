# SIMON-BABY-001A — Shared Architecture Contract (`simon.baby.v1`)

**Commission:** `SIMON-BABY-001A` (Stage One: Shared Architecture and Framework Preparation)  
**Contract Version:** `simon.baby.v1`  
**Branch:** `creative/baby-collection`  
**Baseline:** `06ae15f16e20835e11ad6d0c8943192db823aaf8` (branched over accepted `CREATIVE-002B` `88e5ed5fec12601c2def9ea1caa2e907d312bb6c`)  
**Authority:** Matthew · **Commissioner:** Lucy · **Architecture & Integration Owner:** Antigravity  

---

## 1. Purpose and Non-Negotiable Invariants

This document establishes the smallest coherent shared architecture for four independently usable, composable, AI-first creative frameworks built as optional façades over Simon:

- **Simon Baby Sound** (`baby.sound`)
- **Simon Baby Graphics** (`baby.graphics`)
- **Simon Baby Maths** (`baby.maths`)
- **Simon Baby Connect** (`baby.connect`)

All four frameworks inherit and enforce Simon's core invariants (`AGENTS.md`):

1. **Zero runtime dependencies**: `package.json` must never have a `dependencies` field.
2. **Browser + Node purity**: `src/core/`, `src/host/`, `src/stdlib/`, and `src/baby/` must never import `node:*`, use `eval`, `Function`, or dynamic code generation.
3. **Single source of truth & no parallel registry**: All component signatures, contracts, and discovery derive from `src/core/builtins.ts`, `PureLibrary[]`, `CapabilityManifest[]`, and `src/library/`.
4. **Frozen core language**: No new Simon syntax, no new core value/type system, and no reopening of accepted `CREATIVE-002B` voicing work.
5. **Host-owned authority**: `plan()` is pure and never executes side effects. The host (`src/host/runner.ts`) re-validates every proposed plan before executing action `0`. Declarations in patches or cartridges never grant authority.
6. **Deterministic & bounded**: Pure paths and offline renders are deterministic and fuel/allocation/size-bounded. Non-deterministic external I/O (Stage C) must live behind explicit host capabilities.
7. **MIT-compatible provenance**: Clean-room original implementations or MIT-compatible reuse only; never copy GPL/AGPL code (e.g., TidalCycles GPL-3.0, Strudel AGPL-3.0, FAUST GPL/LGPL).

---

## 2. Shared Component Contract (Layered onto `src/library/contract.ts`)

Rather than building a parallel registry or competing type system, creative components layer an optional `CreativeComponentContract` onto the existing three-layer model in [`src/library/contract.ts`](../../src/library/contract.ts):

- **Layer A (`CatalogueModule`, `CatalogueEntry`)**: Identity, `version`, deterministic `digest` (`sha256:` via `computeModuleDigest`), `moduleKind` (`host_pure | host_capability | native_simon`), `symbolId` (`<moduleId>#<name>`), `SimonType` signature, `domains`, `roles`, `authority`.
- **Layer B (`SemanticContract`)**: `ParamContract[]`, `guarantees`, `invariants`, `failureCodes`, `CostContract`, `CompositionProfile`, plus optional `creative?: CreativeComponentContract`.
- **Layer C (`ExtendedDoc` in `src/library/docs.ts`)**: Optional prose, composition notes, diagnostic hints, and `ExecutableExample[]` verified by `simon doctor`. Excluded from runtime bundles.

### 2.1 `CreativeComponentContract` Overlay

```ts
export type BabyFramework = "sound" | "graphics" | "maths" | "connect";
export type ComponentStatus = "stable" | "experimental" | "deferred";
export type SignalKind =
  | "scalar"
  | "vector"
  | "field"
  | "control"
  | "event"
  | "trigger"
  | "clock"
  | "audio_ref"
  | "graphic_scene"
  | "vector_geom"
  | "raster_ref"
  | "text"
  | "data"
  | "asset_ref";

export type SignalRate = "static" | "event" | "control" | "frame" | "audio" | "step";
export type SignalUnit =
  | "none" | "norm" | "bipolar" | "hz" | "sec" | "ms" | "beat" | "bar"
  | "sample" | "frame" | "step" | "rad" | "deg" | "px" | "db" | "ratio" | "count" | "midi";

export interface PortSpec {
  readonly name: string;
  readonly direction: "in" | "out";
  readonly simonType: SimonType; // Uses src/core/types.ts directly
  readonly signalKind: SignalKind;
  readonly rate: SignalRate;
  readonly numericRateHz?: number;
  readonly unit: SignalUnit;
  readonly range?: { readonly min: number; readonly max: number; readonly clamp?: boolean };
  readonly cardinality: "single" | "list" | "stream_ref";
  readonly required: boolean;
  readonly defaultValue?: unknown;
  readonly modulatable?: boolean;
}

export interface SemanticControlMapping {
  readonly control: string; // e.g. "brightness", "body", "attack", "decay", "movement", "space"
  readonly meaning: string;
  readonly range: { readonly min: 0; readonly max: 1 };
  readonly defaultValue: number;
  readonly targets: readonly {
    readonly param: string;
    readonly curve: "linear" | "exp" | "log" | "piecewise";
    readonly outMin: number;
    readonly outMax: number;
  }[];
}

export interface CreativeComponentContract {
  readonly componentId: string; // e.g. "baby.sound.subtractive_bass"
  readonly version: string;
  readonly implementationDigest: string; // sha256:...
  readonly framework: BabyFramework;
  readonly purpose: string;
  readonly status: ComponentStatus;
  readonly inputs: readonly PortSpec[];
  readonly outputs: readonly PortSpec[];
  readonly semanticControls: readonly SemanticControlMapping[];
  readonly stateful: boolean;
  readonly seedPolicy: "none" | "required_explicit" | "derived_from_patch_seed";
  readonly previewBudget?: { readonly maxFuel: number; readonly maxBytes: number };
  readonly hostMemoryBoundBytes?: number;
}
```

### 2.2 Required Component Obligations

Every component in all four frameworks MUST expose:
1. **Identity & Version**: `componentId`, semver `version`, and deterministic `digest`.
2. **Typed Ports**: Exact `SimonType` + `signalKind` + `rate` + `unit` + bounds.
3. **Parameters & Semantic Controls**: Exact parameters (with units, defaults, ranges) AND semantic controls mapped deterministically to those parameters so both AI agents and human users can work at either level without hidden magic.
4. **State & Determinism**: Pure functions are `stateful: false, deterministic: true`. Stateful/seeded processors declare `seedPolicy` and produce identical outputs for identical `(inputs, params, seed, timebase)`.
5. **Cost & Resource Bounds**: Every symbol has a `CostContract` (`fuelFormula`, `allocationsFormula`, `outputBound`, `refusalConditions`, `measured`).
6. **Failure Conditions & Diagnostics**: Explicit machine-readable codes (`DOMAIN`, `NON_FINITE`, `RANGE_EXCEEDED`, `UNIT_MISMATCH`, `RATE_MISMATCH`, `CYCLE_WITHOUT_DELAY`, `BUFFER_OVERFLOW`, `UNAUTHORIZED_CAPABILITY`, `BUDGET_EXCEEDED`) surfaced through `diagnoseWithContract()`.
7. **Inspection, Analysis & Examples**: Components support `inspect`, `analyse`, low-cost `preview`, and `explain`, plus at least one Layer C `ExecutableExample` verified by `simon doctor`.
8. **Capability Authority**: `pure` modules require `requiresGrant: false`. Host renderers/exporters/connectors declare `capability` with `requiresGrant: true` and explicit `HostGrants` checks.

### 2.3 Shared Conceptual Verbs Mapped to Actual Simon Syntax

The four frameworks share a consistent conceptual vocabulary without altering Simon's grammar:

| Conceptual Verb | Actual Simon / Host Realization | Purity / Authority |
|---|---|---|
| `create` | Pure constructor calls (`sound.patch(...)`, `gfx.ink_plate(...)`, `maths.oscillator(...)`, `connect.graph(...)`) | `host_pure` |
| `inspect` | `inspectComponent(id)` / `describeSymbol(id)` / `inspectPatch(graph)` returning bounded records | `host_pure` / `src/library` |
| `connect` | `connect.wire(graph, src, dst)` / `connect.insert_adapter(...)` returning updated immutable graph | `host_pure` |
| `transform` | Pure pipe-friendly transforms (`pat \|> pattern.rotate(1)`, `scene \|> gfx.hatch(...)`) | `host_pure` |
| `modulate` | `connect.modulate(graph, route)` binding source signal to target `PortSpec` | `host_pure` |
| `analyse` | `sound.analyse_score(...)`, `gfx.analyse_scene(...)`, `maths.analyse_series(...)`, or host `audio.analyse_wav` | `host_pure` / `host_capability` |
| `compare` | `connect.compare_reports(reportA, reportB)` / `maths.compare(...)` returning structured deltas | `host_pure` |
| `render` | Host capability actions (`audio.render_wav(...)`, `gfx.render_svg(...)`, `connect.render_patch(...)`) emitted in `plan()` and executed by `runner.ts` | `host_capability` |
| `save` | `exportCartridge(...)` / `exportSessionToCartridge(...)` producing `simon.cartridge.v1` JSON | Host / `src/cartridge` |
| `explain` | `maths.explain(obj)` / `describeSymbol(id, { docs })` / `diagnoseWithContract(...)` | `host_pure` / `src/library` |

---

## 3. Digital Patchbay (`baby.connect` Contract)

Connections are as intuitive as plugging cables into a mixer, while remaining strictly typed, bounded, and host-safe.

### 3.1 Signal Categories and Representation

Every signal carried over a wire is an ordinary immutable Simon value, or—for large media—an opaque **host-owned handle record** (`{ kind: "handle", domain, id, sessionId, readOnly: true, bytes, meta }`) verified against a trusted host `MediaHandleRegistry` (never trusting caller-supplied taint or forged handles, and never persisted in cartridges) so raw audio sample arrays and large raster buffers never cross the Simon interpreter:

| Category | `signalKind` | Simon Representation | Notes |
|---|---|---|---|
| Scalar / Vector / Field | `scalar`, `vector`, `field` | `num`, `{ x, y }` / `{ x, y, z }`, `FieldExpr` AST record | Finite IEEE-754 doubles; `NON_FINITE` refused |
| Modulation & Control | `control` | `num` or `{ value, min, max, unit }` or sampled list | Bounded range; `norm` `[0,1]` or `bipolar` `[-1,1]` |
| Events, Triggers, Clocks | `event`, `trigger`, `clock` | `{ time: RatValue, kind, payload }` / `list<Event>` | Ordered by `(timeRat, priority, nodeId, seq)` |
| Audio Buffers / Streams | `audio_ref` | `{ kind: "handle", domain: "audio", id, sampleRate, channels, frames }` | Host-owned `Float32Array`/`Float64Array` |
| Graphics / Raster | `graphic_scene`, `vector_geom`, `raster_ref` | `std.scene` / `std.gfx` records, or `{ kind: "handle", domain: "raster", id, width, height }` | Editable vector scenes remain inspectable data |
| Text, Data, Assets | `text`, `data`, `asset_ref` | `text`, JSON-safe records/lists, `{ kind: "asset_ref", name, mimeType, sha256 }` | Assets verified by `src/cartridge/` |

### 3.2 Connection Compatibility Rules

A wire `srcNode.srcPort -> dstNode.dstPort` is valid if and only if all five checks pass:

1. **Type Assignability**: Reject holes/unresolved types (`UNRESOLVED_TYPE`), then check `isAssignable(srcPort.simonType, dstPort.simonType)` using [`src/core/types.ts`](../../src/core/types.ts).
2. **Signal Kind & Cardinality**: `srcPort.signalKind === dstPort.signalKind` and `srcPort.cardinality === dstPort.cardinality`, OR an explicit adapter node is inserted (e.g., `event -> trigger`, `audio_ref -> control` via envelope follower).
3. **Unit & Range Compatibility**: `srcPort.unit === dstPort.unit` (or `"none"` wildcard) and `srcPort.range` is contained in `dstPort.range` (unless `dstPort.range.clamp` or an explicit range adapter is inserted). **Silent unit coercion is forbidden.**
4. **Rate Compatibility**: `srcPort.rate === dstPort.rate` (and matching `numericRateHz` when both specify one), OR `"static"` feeding any rate, OR an explicit rate adapter is inserted (`sample_and_hold`, `linear_interp`, `quantize_to_frame`, `trigger_to_envelope`).
5. **Authority & Taint**: Pure outputs may feed any compatible port. Trusted host metadata (`MediaHandleRegistry` + `HostGrants`) governs privileged sinks—never caller-supplied taint flags or unverified handle IDs.

When a direct connection fails checks 2–4, `baby.connect` MUST refuse the bare wire with a diagnostic (`SIGNAL_MISMATCH`, `UNIT_MISMATCH`, `RATE_MISMATCH`) and return a machine-readable `suggestedAdapters[]` list.

### 3.3 Routing, Fan-Out, Merging, Cycles, and Backpressure

- **Fan-out (`1 -> N`)**: Allowed directly. Outputs are immutable values (or read-only host handles); downstream consumers receive independent copies with zero aliasing.
- **Merge / Mix (`N -> 1`)**: Implicit wire-stacking into a single input port is **forbidden**. Multiple sources must pass through an explicit combiner node:
  - `connect.merge_events` (deterministic merge sorted by `(timeRat, portIndex, seqIndex)`),
  - `connect.mix_scalar` (weighted sum with explicit `clamp` / `gain`),
  - `connect.mix_audio` (host-side summing with headroom/clipping report),
  - `connect.compose_scene` (explicit z-order / layer composition).
- **Cycles & Feedback**: Static topological sort (Kahn/DFS) over **both** wire edges and `ModulationRoute` edges rejects combinational cycles with `CYCLE_WITHOUT_DELAY`. Feedback is allowed **only** across an explicit `connect.delay` or `connect.state` node declaring:
  - `delaySteps >= 1` (or `delaySamples >= 1` / `delayFrames >= 1`),
  - `initialValue`,
  - finite feedback bound (`maxGain` or `clampRange`).
- **Bounded Buffering & Failure**:
  - Event queues and stream buffers require an explicit `capacity` (default `1024` events).
  - `overflowPolicy`: `"reject"` (default, returns `BUFFER_OVERFLOW`), `"drop_oldest"`, or `"drop_newest"`.
  - `cancelPolicy`: `AbortSignal` / `stop()` halts execution cleanly at the next bounded checkpoint without partial authority leaks.

---

## 4. Shared Time and Modulation Model

### 4.1 Canonical Timebase

All time-aware operations share one explicit `Timebase` record anchored on exact rational arithmetic (`RatValue { n, d }` from `src/core/rational.ts` and `std.time`):

```ts
export interface Timebase {
  readonly tempoBpm: RatValue; // canonical positive rational, e.g. { n: 120, d: 1 }
  readonly meter: {
    readonly num: number;
    readonly den: number;
    readonly beatUnit: "quarter" | "meter_denominator";
  }; // e.g. 4/4 quarter or 6/8 meter_denominator
  readonly ppq: number; // safe integer >= 1, default 960
  readonly sampleRate: number; // safe integer in [8000, 96000], default 48000
  readonly fps: number; // safe integer in [1, 120], default 24
  readonly stepRateHz?: number; // optional simulation rate, e.g. 120
}
```

### 4.2 Exact Conversions, Rounding, and Ordering

| From -> To | Formula | Rounding / Failure |
|---|---|---|
| `bars:beats` -> `beats` | `(bar - 1) * (meter.num * 4 / meter.den) + (beat - 1)` | Exact rational |
| `beats` -> `seconds` | `beats * (60 / tempoBpm)` | Exact rational when `tempoBpm` rational; finite float otherwise |
| `beats` -> `ticks` | `time.to_ticks(tRat, ppq)` | Exact integer; rejects inexact (`INEXACT_TICK_CONVERSION`) |
| `seconds` -> `audio sample` | `Math.floor(sec * sampleRate)` (default `floor`; `round` opt-in) | Integer sample frame index `>= 0` |
| `seconds` -> `animation frame` | `Math.floor(sec * fps)` | Matches `SharedClock` (`exhibit/lib/shared-clock.ts`) |
| `seconds` -> `simulation step` | `Math.floor(sec * stepRateHz)` | Bounded by `maxSubsteps` per frame/window |

**Deterministic Event Tie-Breaking**: Events occurring at the same rational timestamp are ordered strictly by `(timeRat, priority, sourceNodeId, eventIndex)`.

### 4.3 Offline Rendering vs. Host-Managed Real-Time

- **Primary Model (Stage B)**: Deterministic offline rendering over a bounded `[start, end)` window. Given identical `(patch, seed, timebase, quality)`, outputs are bit-for-bit reproducible within a JS engine (cross-engine transcendental float differences are qualified with measured tolerances rather than assumed bitwise-identical).
- **Extensible Host-Managed Real-Time**: Hosts may drive interactive playback using `SharedClock` (`exhibit/lib/shared-clock.ts`) and `LookaheadScheduler` (`exhibit/lib/lookahead-scheduler.ts`), pre-planning bounded lookahead windows off the audio/render thread. **The Simon interpreter never executes inside an audio callback.** No unverified hard-real-time latency guarantees are claimed; real-time admitted workloads must be measured per host.

### 4.4 Universal Modulation

Any compatible source (`envelope`, `lfo`, `maths.field`, `maths.oscillator`, `pattern`, `event.velocity`, `audio.envelope`, or permitted external control) can modulate any `modulatable: true` target port via a `ModulationRoute`:

```ts
export interface ModulationRoute {
  readonly id: string;
  readonly source: { readonly nodeId: string; readonly port: string };
  readonly target: { readonly nodeId: string; readonly port: string };
  readonly mode: "add" | "mul" | "replace" | "bipolar_scale";
  readonly depth: number; // finite
  readonly outRange: { readonly min: number; readonly max: number };
  readonly smoothingMs?: number; // >= 0, host/evaluator deterministic 1-pole filter
  readonly clamp: true; // always bounded
}
```

Modulation routes are evaluated in topological order prior to target execution for each step/frame/block, ensuring deterministic, bounded parameter values.

---

## 5. AI-First Creative Feedback Conventions

Agents that cannot hear or see must still be able to create, inspect, critique, and selectively revise works without collapsing art into a single scalar score.

### 5.1 Standard `AnalysisReport` Envelope

All four frameworks return a compact, bounded `AnalysisReport`:

```ts
export interface AnalysisMetric {
  readonly value: number | string | boolean;
  readonly unit: SignalUnit | string;
  readonly precision: "exact" | "approximate" | "estimated";
  readonly range?: { readonly min: number; readonly max: number };
}

export interface AnalysisReport {
  readonly subjectId: string;
  readonly framework: BabyFramework;
  readonly kind: "structure" | "render" | "numerical" | "routing";
  readonly metrics: Readonly<Record<string, AnalysisMetric>>;
  readonly descriptors: readonly string[]; // compact semantic tags
  readonly warnings: readonly string[];
  readonly uncertainty: readonly string[]; // explicit caveats & unmeasured aspects
  readonly previewRef?: { readonly kind: string; readonly summary: unknown };
}
```

### 5.2 Standard Iterative Creative Loop

`create -> preview (low-cost) -> inspect / analyse -> compare(A, B) -> revise (isolated node/param) -> render`

### 5.3 Framework-Specific Feedback Obligations

- **Baby Sound (Artificial Ears)**:
  - *Structural*: note density, rhythmic syncopation/evenness, pitch range, harmonic tension/voice-leading cost, choke conflicts.
  - *Rendered*: peak, RMS, crest factor, LUFS-approx, spectral centroid/rolloff, roughness/ZCR proxy, transient density, stereo correlation, clipped samples.
  - *Epistemic rule*: Numerical proxies guide iteration; human audition by Matthew governs musical quality.
- **Baby Graphics (Artificial Eyes)**:
  - *Structural*: element count, bounding boxes, overlaps, clipping, layer hierarchy.
  - *Visual/Raster*: OKLCH palette distribution, WCAG/APCA contrast ratios, text legibility/min-size, edge density, negative-space ratio, quadrant visual-weight balance, symmetry score, low-cost SVG/thumbnail preview.
  - *Epistemic rule*: Do not optimize every work toward generic symmetry or even balance; controlled dissonance is valid, and human visual review governs artistic taste.
- **Baby Maths (Numerical Rigour & Explanation)**:
  - Distinguishes `exact` (e.g., rational arithmetic) vs `approximate` (IEEE-754 float64, including floating-point rotation/spiral cells with measured drift) vs `estimated` (Monte Carlo / iterative fit); reports residuals, condition/convergence status, refusal reasons, and `explain()` method summaries.
- **Baby Connect (Routing & Execution Transparency)**:
  - Reports node/wire topology, active adapters, cycle/delay inventory, queue depth/overflow counters, and fuel/memory/time budget breakdown.

---

## 6. Portability, Host Integration, and Cartridge Boundary

### 6.1 Five-Tier Execution Boundary

| Tier | Responsibility | Location | Authority / Purity |
|---|---|---|---|
| **1. Pure Simon Core** | Lexer, parser, bidirectional checker, cycle detector, fuel-metered evaluator | `src/core/` | Pure, zero deps, zero `node:*` |
| **2. Optional Pure Creative Libraries** | Pure math/field/music/pattern/gfx/scene/patch-graph logic | `src/stdlib/`, `src/baby/<fw>/` | Pure, opt-in subpaths, zero capabilities |
| **3. Host-Side Bounded Processing** | Offline WAV synth/sampler, rasterizer, EDT atlas, FFT, `SharedClock` | `src/host/`, `exhibit/lib/` | Host-owned `CapabilityContract` + `HostGrants` |
| **4. Optional External Connectors** | MCP, HTTP, WebSocket, MIDI, OSC, files (Stage C) | `src/host/connectors/` (future) | Host-held credentials, tainted-data marking |
| **5. Rendering & Export** | WAV/MIDI, SVG/PNG, CSV/JSON first; FLAC/PDF/video later | `src/host/`, `src/baby/` | Explicit export capabilities, path-confined |

### 6.2 `simon.cartridge.v1` Integration

Creative projects save and reopen using `SIMON-CARTRIDGE-001` (`src/cartridge/` on `integration/portable-cartridges`, to be merged into `creative/baby-collection` as Step 0 of Stage B):

- `metadata.frameworks`: declares used frameworks (e.g. `["baby.sound", "baby.graphics", "baby.maths", "baby.connect"]`).
- `source` & `modules`: Simon entry program + pinned helper modules with `sha256` `sourceDigest`.
- `libraries`: required pure library IDs (e.g. `["std.math", "std.music_voicing", "baby.maths"]`).
- `capabilities`: `{ required, optional }` — **requests only; host grants decide**.
- `seed`: deterministic non-negative safe integer.
- `initialState`: JSON-safe (`<= 32,768 B`) serialized patch graph, parameters, modulation routes, `babyPins` (pinned `componentId`, `version`, `creativeDigest`, `implementationDigest`), named variations, and `Timebase` / render settings. Transient `MediaHandleRef` IDs are forbidden in cartridge state (`TRANSIENT_HANDLE_IN_CARTRIDGE`).
- `assets`: non-executable, `sha256`-verified, path-confined assets with provenance/license metadata.
- `resources`: clamped with `Math.min(hostLimit, requestedLimit)`.

### 6.3 Toolglass Independence

Toolglass embeds only the subpaths a given exhibit uses (e.g., `./baby/graphics` + `./baby/maths` without loading `./baby/sound`), preserving worker isolation, `SharedClock`, `safe-dom`, and `AudioGate`.

---

## 7. Worked Examples

> **Status Note:** All five examples below are **[Conceptual Example — Stage One Specification, not yet executed]**. They illustrate how the four frameworks compose using Simon's existing syntax and data model (records, lists, pipes `|>`, `let`, `fn`, `plan()`/`run()`) with zero grammar changes.

### Example 1: Mathematics Driving Graphical Geometry (`baby.maths` -> `baby.graphics`)
```simon
// [Conceptual Example — Stage One Specification, not yet executed]
let pts = maths.lowdisc_r2_series(64, 42)
let plate = pts
  |> map(fn(p) ->
       let d = maths.field_eval(maths.sd_circle(0.5, 0.5, 0.35), p.x, p.y)
       gfx.ink_hatch_stroke(p.x * 400, p.y * 400, d * 24, 0.65))
  |> gfx.ink_plate({ width: 400, height: 400, seed: 42, grain: 0.25 })
let report = gfx.analyse_scene(plate)
```
*Shows:* `maths.lowdisc_r2_series` and `maths.field_eval` produce pure bounded geometry data consumed by `gfx.ink_plate`, followed by `gfx.analyse_scene` returning an `AnalysisReport`.

### Example 2: Mathematics Controlling Sound Synthesis (`baby.maths` -> `baby.connect` -> `baby.sound`)
```simon
// [Conceptual Example — Stage One Specification, not yet executed]
let osc = maths.osc_exact_bake(0.5, 0.02, 1/24, 1.0, 0.0) // 0.5 Hz damped spiral @ 24 Hz control
let g0 = connect.graph({ tempoBpm: 120, sampleRate: 48000, fps: 24 })
  |> connect.add_node("lfo", maths.osc_node(osc))
  |> connect.add_node("bass", sound.preset("acid_sub_01", { brightness: 0.35, body: 0.8 }))
  |> connect.modulate({
       id: "mod_cutoff",
       source: { nodeId: "lfo", port: "x" },
       target: { nodeId: "bass", port: "brightness" },
       mode: "bipolar_scale",
       depth: 0.3,
       outRange: { min: 0.1, max: 0.9 },
       clamp: true
     })
```
*Shows:* `maths.osc_node` (control rate `24 Hz`, `bipolar` `[-1,1]`) modulates `bass.brightness` (`norm` `[0,1]`) through an explicit bounded `ModulationRoute` validated by `baby.connect`.

### Example 3: Musical Events Triggering Animation (`baby.sound` -> `baby.connect` -> `baby.graphics`)
```simon
// [Conceptual Example — Stage One Specification, not yet executed]
let kick = sound.euclid_track("kick", 4, 16, { accentSteps: [0, 8], swing: 0.08 })
let g1 = connect.graph({ tempoBpm: 120, sampleRate: 48000, fps: 24 })
  |> connect.add_node("drums", sound.step_sequencer([kick]))
  |> connect.add_node("pulse", gfx.keyframe_scale_node({ base: 1.0, peak: 1.28, decayMs: 140 }))
  |> connect.wire_with_adapter("drums.accent_out", "pulse.trigger_in", "trigger_to_envelope")
```
*Shows:* `drums.accent_out` (`event` rate, `beat` unit) connects to `pulse.trigger_in` (`frame` rate `24 fps`) via an explicit `trigger_to_envelope` rate/signal adapter on the shared rational `Timebase`.

### Example 4: Connected Audiovisual Project Saved & Reopened (`simon.cartridge.v1`)
```json
{
  "schema": "simon.cartridge.v1",
  "metadata": {
    "title": "Harmonic Engraving",
    "author": "Matthew & Antigravity",
    "license": "MIT",
    "version": "0.1.0",
    "frameworks": ["baby.sound", "baby.graphics", "baby.maths", "baby.connect"]
  },
  "source": "// Simon entry program driving patch on load/frame/render events",
  "modules": [],
  "libraries": ["std.math", "std.time", "std.rand", "std.music", "std.music_voicing", "std.pattern", "std.gfx", "std.scene"],
  "capabilities": { "required": ["audio.render_wav", "gfx.render_svg"], "optional": [] },
  "presentation": { "entryEvent": "render", "canvas": { "width": 800, "height": 600 }, "role": "exhibit" },
  "seed": 42,
  "initialState": {
    "timebase": { "tempoBpm": 120, "meter": { "num": 4, "den": 4 }, "ppq": 960, "sampleRate": 48000, "fps": 24 },
    "patch": { "nodes": ["osc", "drums", "bass", "plate"], "wires": [], "modulations": [] },
    "variations": ["draft_ink", "full_press"]
  },
  "assets": {},
  "resources": { "maxFuel": 50000, "maxActions": 64 }
}
```
*Round-trip lifecycle:* `importCartridge(json)` (pure hash & schema validation) -> `inspectCartridge(json)` (zero execution) -> `loadCartridge(json, { manifest, grants })` (host capability verification + `check()`) -> `planEvent("render")` -> `runEvent("render")` -> `exportSessionToCartridge(...)`.

### Example 5: AI Agent Inspecting a Component and Discovering How to Use It
1. `listModules({ domain: "sound" })` -> returns compact Layer A summary (`moduleId`, `version`, `digest`, `availability: "available" | "permitted"`).
2. `searchSymbols({ domain: "sound", outputType: TYPE_AUDIO_EVENT, limit: 5 })` -> ranks exact/assignable type matches first.
3. `describeSymbol("baby.sound#step_sequencer")` -> returns Layer A+B (`PortSpec[]`, `semanticControls`, `CostContract`, `failureCodes`) in ~400–600 tokens without dumping Layer C docs.
4. `describeSymbol("baby.sound#step_sequencer", { docs })` -> loads Layer C `ExecutableExample` only when needed.
5. On error (e.g. `UNIT_MISMATCH`), `diagnoseWithContract(diag, "connect.wire")` returns *what, where, why, expected, suggestedAdapters, repairConfidence*.

---

## 8. First Integrated Audiovisual Demonstration Specification (Stage B Vertical Slice)

**Title:** *Harmonic Engraving*  
**Timebase:** `tempoBpm: { n: 120, d: 1 }`, `meter: 4/4 (quarter)`, `ppq: 960`, `sampleRate: 48000`, `fps: 24`, duration `4 bars` (`8.0 s`, `384,000` audio frames, `192` video frames `[0..191]` on `[0, 8)`; any optional end-state frame at `t = 8.0 s` is labelled separately).  
**Seed:** `42` (deterministic across Node and Browser).

1. **Baby Maths**: Computes a coupled damped harmonic trajectory (`osc_exact_bake`), an R² low-discrepancy sample set (`N = 64`), and a 19-op SDF field with `field-fit/1` / dual-number gradient, emitting an `AnalysisReport` (`exact` vs `approximate` tags, residual bounds, `explain()` summary).
2. **Baby Sound**: Renders a 4-bar groovebox piece combining a Roland-style drum pattern (`kick`, `snare`, `hat` with accent, swing, ratchets), a bassline + chord progression solved by accepted `std.music_voicing`, and a 12-bit sampler slice, modulated by Maths trajectory -> offline `audio.render_wav` + MIDI export + Artificial Ears `AnalysisReport`.
3. **Baby Graphics**: Generates an original Ink/Press editorial illustration (engraving hatching + linocut/riso misregistration + typography/layout) driven by the Maths trajectory and Sound accent triggers -> editable SVG (+ optional host PNG) + 24 fps animated sequence + Artificial Eyes `AnalysisReport`.
4. **Baby Connect**: Validates the complete typed patch graph, inserts explicit rate/unit adapters, enforces bounded queues and no combinational cycles, executes the offline patch deterministically, and saves/reopens the project as a `simon.cartridge.v1` bundle.

### Stage B Objective Acceptance Criteria
- `npm test` (including new `baby_*` tests), `simon doctor`, and `npm run bench` pass with zero runtime dependencies and zero `node:*`/`eval` in `src/core/`, `src/host/`, `src/stdlib/`, `src/baby/`.
- Default `embedded` / `runtime` / `core-host` bundle sizes remain unchanged; all Baby modules are opt-in subpaths.
- Toolglass selective embed loads `baby.graphics` + `baby.maths` without loading `baby.sound` or unused packs.
- Seeded deterministic replay produces identical SHA-256 hashes for WAV, SVG, and `AnalysisReport` across runs and across Console/REPL hosts.
- Negative paths verified: unit mismatch refusal, rate mismatch refusal, combinational cycle refusal, unauthorized capability refusal, resource exhaustion/cancellation.
- Human audition (WAV) and visual inspection (SVG/PNG) by Matthew for artistic quality.

---

## 9. Consolidation Notes (`SIMON-CONSOLIDATE-001`)

- **Connect burst delivery (`src/baby/connect/execute.ts`):** `ExecuteRequest["eventDelivery"]` supports `"ordered_queue"` (default), `"timestamp_gated"` (one event per step), and `"timestamp_gated_burst"` (drains all due events at `time.n / time.d <= (step * dtMs) / 1000` up to `limits.maxEvents`, emitting `EventValue` or `EventValue[]`).
- **MIDI 2.0 UMP/MCF vs Hardware Transport:** Offline UMP Channel Voice encode/decode (`src/host/baby-sound-midi2.ts`, exported via `simon-lang/baby/midi2`) and MIDI Clip File (`src/baby/sound/mcf.ts`) are verified. Live MIDI device transport, port negotiation, and MIDI-CI protocol negotiation remain deferred.

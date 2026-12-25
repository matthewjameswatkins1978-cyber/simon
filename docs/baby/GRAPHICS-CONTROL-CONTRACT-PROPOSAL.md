# Shared Creative Control Contract — Proposal v1 (baby.graphics)

Status: OPEN PROPOSAL from the Baby Graphics specialist for SIMON-CREATIVE-AI-FIRST-004.
Owners: Graphics proposes; Sound, Maths, Connect, Astra/POST are co-designers for their
own surfaces. Connect owns transport, timing, project/cartridge state and the
ParamRegistry: this proposal reuses them and adds nothing competing.

## 0. Design base (what already exists and is reused)

- **Typed pure functions.** Every capability is a `PureFnContract`
  (name, library, version, params, returnType, summary, impl) projected into a
  catalogue entry + semantic contract by `src/library/registry.ts`. Discovery,
  describe and GBNF are derived from these — an AI never reads source.
- **Connect ParamRegistry.** Versioned snapshots (`simon.connect.param-registry.v1`)
  with ParamSpecs (name, unit, normalized range, default, safety class, continuous
  or momentary) and `discover(prefix)`. Graphics already emits pose parameters
  through this envelope; a live Graphics→Connect round-trip is tested.
- **Structured refusals.** `DataBoundaryError(code, message)`: `INVALID_ARGUMENT`
  and friends with machine-attributable messages ("`x` must be in [0,1]").
  The measured probe (`examples/baby/graphics/ai-first/probe-refusals.mjs`)
  proves every function refuses informatively.
- **Exact time.** `src/core/rational.ts` rationals everywhere beats are involved;
  no competing clock. Connect owns wall time; Graphics adapts beat→frame.
- **Deterministic seeds + frozen outputs.** Replay = re-run with the same
  inputs; outputs are plain frozen records and byte-stable SVG.

## 1. Capability discovery and inspection

Every function is discoverable three ways: catalogue search by domain/role,
`describe` output (signature + summary + guarantees + failure codes + cost),
and GBNF grammar emission for constrained generation. Graphics keeps family
overlays so parameter meanings stay artist-relevant ("tone", not "number").
Requirement on other specialists: expose your catalogue through the same
`projectPureLibraryModule` / capability-manifest projection; do not fork
discovery machinery.

## 2. Typed parameters and units

- Types come from the closed Simon type system (`num`, `text`, `bool`, lists,
  closed records); no stringly-typed escapes.
- Units are declared in overlays and semantics (`normalized`, `beats`, `px`,
  `1/255`, hex colour). Normalized control values ∈ [0,1] is the house default
  for live-routable parameters, matching Connect's documented semantics.
- Defaults are explicit, safe and permissive enough for a first try; refusal
  beats guessing.

## 3. Parameter groups

Panel-shaped groups for operator ergonomics: In Graphics today: stroke
(points/pressures/width), composition (width/height/background/layers),
showreel (scenes/fps/loop), blackout (level), pose (x/y/pressure/phase per
scene). A group is a named record of parameters with one summary — proposed
as an overlay field `{"groups": ["stroke"]}` so groups are discoverable
without a registry fork.

## 4. Named objects and durable identities

- Scenes are plain records; SVG export stamps `data-el="N"` on every element
  and `id="layer-<name>"` on every layer group. These are the durable,
  human-editable handles.
- Named parts therefore exist at two levels: scene elements (addressed by
  index in a stable, documented paint order) and layer groups (addressed by
  name). Operations on named parts = record update by index/name, never
  string surgery on SVG.
- Open item for Astra/POST: a durable art-object id that survives export and
  re-import (proposed: `data-oid` stamp, namespace `baby.graphics.oid.v1`).

## 5. Current state and available operations

State = the scene/graph/animation records themselves (frozen, JSON-serialisable,
ported through cartridges today). Operations = the pure function set + these
structural primitives (proposed increment, owned by Graphics):
  - `edit_element(scene, index, patch)` / `remove_element` / `insert_element`
  - `rename_layer`, `reorder_layer`, `layer_visibility`
  - `select(scene, predicate)` returning indices (predicate must stay data,
    not code)
These are pending implementation and listed in the plan; until they land the
equivalent operations exist as ordinary record transforms, just less ergonomic.

## 6. Parameter modulation and automation

- First-class normalized visual parameters already routed through Connect
  semantics: pose x/y/pressure/phase; layer opacity (`scene_opacity`);
  pressure→width mapping in strokes; pulse from Sound folds (`musicPulse`).
- Rule adopted now: a modulatable parameter must (a) be normalized or declare
  its unit, (b) carry explicit bounds, (c) name its owner
  (Graphics-only adaptation of Connect/Sound data), (d) be deterministic given
  the same signal + rational time, and (e) never introduce a second clock.
- Recipes are currently seed+arg driven rather than per-frame modulatable;
  converting them is a deliberate later step, not a silent rewrite.

## 7. Human and AI control

Same validated entry point for both: the function contract. A human's MIDI
turn and an AI's typed update land on the same parameter value in the same
authoritative record; Connect's `blackoutLevel`, cue and pose data are the
existing examples (Graphics consumes their intent, owns visible consequences).
Ownership rule: the data owner coordinates; consumers never re-interpret or
re-time another framework's authority.

## 8. Preview and commit

- Preview: `gfx.svg_*` instant deterministic SVG text (inspectable as text or
  rasters via the bounded preview host); contact sheets give visual re-review
  of many candidates at once.
- Commit: write the SVG/scene/art record + a provenance JSON
  (contract, id, seed, source digests — see `baby.graphics.editable_artwork.v1`,
  `animation_study.v1`, `silent_showreel.v1`). Commits are files; Git owns
  history. Astra/POST review of previews must not require model inference.

## 9. Undo, redo and revision tracking

Graphics is pure: every operation is re-runnable, so undo = restore previous
record state. A revision ledger belongs to the host/session layer (Connect's
session manager, REPL SessionManager, or Astra). Graphics commits to adding
`revision` stamps into provenance records; it will not build an undo service
in parallel with one that exists.

## 10. State serialization and restoration

Frozen JSON in, frozen JSON out, today: scenes/art/studies round-trip as
`.json` files; Sound folds and Connect snapshots cross as versioned JSON with
sha256 digests. The cartridge system (hash-verified, non-persistent media)
already carries Graphics scenes inside Baby projects.

## 11. Structured errors

`DataBoundaryError` codes + messages that name the offending parameter,
the valid range and the received value. Availability: mirrored in the shared
failure-code lanes (baby/shared failure codes per framework). Requirement:
an unfamiliar AI should be able to repair from the message alone. The measured
probe is the audit that keeps this honest.

## 12. Resource estimates and provenance

- Cost contracts per function (defaultPureLibCost / overlays; constant vs
  linear in element counts), enforced by the host's fuel/allocation budgets
  and benchmarks (`npm run bench` measured per recipe).
- Provenance: every committed artwork/study carries contract id, seed, source
  fold digest, method text (e.g. the spring closed form with omega), and
  honest diagnostics (`poisson.exhausted`, `settledStep: null`). Synthetic
  layers that approximate (preview text mass-blocks, coverage grids) are
  labelled with their precision class.

## 13. Acceptance mapping (Graphics side)

- A. Discover: catalogue + describe + this reference doc (`docs/baby/AI-FIRST-GRAPHICS-REFERENCE.md`) — done, regression-tested.
- B. Create + inspect a scene: recipes + Eyes — done, regression-tested.
- C. Named-part edits: §5 primitives pending; record transforms suffice today.
- D/E. Controllable parameter, human+AI parity: pose + blackout + opacity — implemented, interoperability-tested with Connect discovery.
- F. Preview/commit/undo/replay: preview/commit/replay done; undo via host — stated honestly.
- G. Structured errors: measured probe + regression — done.
- H. Existing capability intact: 566/566 suite at reference generation.
- I. Silent control fixture: programmable-art showreel (silent, non-musical numeric folds) + pose/Connect fixture — done as artifacts; formal demo script pending.
- J. Cross-framework document/receipts: this document + intercom receipts from Sound (fold contract), Connect (PERFORMANCE-002), Maths (three deliveries, notified of local copies).

## 14. Open items (not claimed)

1. `edit_element`/`select` primitives (C, part of 5) — small pure increment, planned.
2. Per-param modulatable recipes — deliberate later conversion.
3. Durable `data-oid` art-object identity — needs Astra/POST agreement.
4. OKLCH gamut mapping — deferred pending canonical Maths `deltaEOK`/`maxChromaInSrgb`/`oklchToSrgbMapped`; no Graphics duplicate will be started.
5. Revision ledger/undo service — host-owned; Graphics contributes revision stamps only.

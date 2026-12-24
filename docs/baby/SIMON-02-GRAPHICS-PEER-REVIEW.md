# SIMON-02-GRAPHICS-FINAL — peer-assist review for Mummy integration

Peer-assist requested by Mummy (2026-12-24) against Connect canonical envelope fixture at
Connect pin `baf99548d2f0b7d427f4aff65a59c6ef36a5a42b` (+ later
`LiveEnvelopeSourceGate` at Connect `0f498677`). No new art was added.

Reviewed/tested branch: `baby/graphics-001` @ **`8699186ab0e19aa92668dc65929d7fc016d6847e`**
(implementation delta commit; this addendum is a separate documentation commit).

## 1. Frame adapter vs Connect canonical envelope fixture

Deltas landed in `8699186` (`src/baby/graphics/live.ts` + tests):

- Optional `epoch` is now validated (safe integer >= 0) on consumed named parameter events;
  `sourceId` must be a non-empty string.
- Epoch-bound sequence reset: explicit-epoch named parameter events below the batch's
  highest epoch are dropped as stale (Connect fresh-session rule), so epoch 2 `seq: 0`
  deterministically beats epoch 1 `seq: 50` regardless of array order.
- Mixing legacy epoch-absent and explicit-epoch parameter events is refused with
  `INVALID_ARGUMENT` (caller should filter through Connect `LiveEnvelopeSourceGate`).
- Priority ordering mirrors Connect `compareLiveEnvelopes` exactly:
  `offsetInBlock`, `priority ?? 0`, `seq`, `arrivalOrder` when both present, then `id`.
  The default priority ladder (`parameter=1`, control kinds=0, notes=2, expression=3,
  program=4) is producer-stamped by Connect `makeLiveEnvelope`; Graphics consumes the
  stamped value and matches the comparator fallback `0` when absent.
- Explicit mute state (`value` 0|1, control class) and other non-parameter kinds
  (`noteOn/noteOff/controlChange/pitchBend/channelPressure/polyPressure/programChange/
  patchChange/panic/suspend/resume`) are ignored by design. Canonical fixture `mute` with
  `value:1` and `target:"sound.rack.2"` is not misread as a named parameter event.
- Key-addressed `parameter` events (`key` without `target`, fixture `fx.param.key`) are
  ignored; named-target parameter events are consumed.
- Staleness default (`4800` frames, `staleAfterFrames` override) remains Connect/host-owned:
  `gfx.live_envelope_values` has no host frame clock and intentionally does not filter age;
  canonical stale parameter case with `staleAfterFrames:4801` is still structurally extracted.
  Callers that need gating use Connect `LiveEnvelopeSourceGate` (Connect owns
  `stale_epoch`/`stale_seq`/`replay_or_reorder` reasons).
- Test coverage: inline equivalent cases from Connect
  `tests/fixtures/live-envelope-v1-fixture.json` (19 envelopes: all kinds, mute explicit
  states + mute target, parameter target/key, epochs/seq reset, staleness case) plus epoch/
  legacy-mix refusals.

Observed cross-check (read-only against Connect dist @ `0f49867`):
- Connect fixture at `baf9954` is unchanged through `0f49867`; 19 envelopes, all pass
  Connect `validateLiveEnvelope` (`null`).
- `liveEnvelopeValues(fixture.envelopes)` → `[{"id":"sound.cutoff","value":0.75}]`.
- Epoch reset case (epoch 1 seq 50 = 0.3; epoch 2 seq 0 = 0.9) → `0.9` in both orders.
- `liveParamSnapshot(scene)` accepted by Connect `ParamRegistry.fromSnapshot`:
  `{ok:true}`, discovered `graphics.element.0.opacity`, `graphics.element.0.radius`.

## 2. Discovery projection of `gfx.live_*`

- All five live ops now carry overlay `paramMeanings` and `paramConstraints` (units,
  normalized `[0,1]` values, width/height `(0,100000]`, SVG/JSON char limits, 1000
  value/1000 binding/4096 envelope/400000 SVG limits, Connect controls fields, structured
  refusal codes) plus pure authority `{kind:"pure", requiresGrant:false}`, explicit
  no-side-effect invariant and deterministic/V1 costs.
- Exact live parameter IDs/types/units/bounds/defaults are returned by
  `gfx.live_bindings` and `gfx.live_param_snapshot`: stable
  `graphics.element.<index>.opacity` / `.radius`, `unit:"normalized"`, `min:0,max:1`,
  explicit `outputRange` (`opacity [0,1]`, radius px `[0,max(1000,base)]`),
  `defaultValue`, `disconnectPolicy:"safe-default"`, `mode:"live"`, `staticEditOp`.
- Paired executable examples exist for every live op (`BABY_GRAPHICS_EXAMPLES[5..9]`,
  docs reference corresponding examples); all 10 Layer C examples compile and run via the
  real Simon interpreter in `baby_graphics_contribution.test`.
- Reference doc regenerated: 118 functions, measured refusal probe 117/118.

## 3. Maths duplicates after consolidation

Current `baby/graphics-001` still carries the pre-existing duplicate copies from earlier
`b3ef939` (unchanged by SIMON-02-GRAPHICS-FINAL):

- `src/baby/maths/{curves,predicates,poisson,spring}.ts` — identical Git blob IDs to
  `baby/maths-001 @ 4ba22c0`.
- Divergent `src/baby/maths/index.ts` (15 exports) and
  `tests/baby_maths_contribution.test.ts` (old blob) remain stale copies.

Integration pin `integration/simon-0.2 @ 226c6eee` is baseline `97940851` + prep artifacts
with no merges yet. To guarantee no duplicate Maths implementations after consolidation,
Mummy should take canonical `baby/maths-001 @ 4ba22c0` for all of `src/baby/maths/*` and
`tests/baby_maths_contribution.test.ts` (do not merge Graphics' copies). Graphics runtime
needs only 4 canonical exports from those files (`resamplePolyline`,
`polylineIntersections`, `samplePoissonDisc2D`, `springTrajectory`). Post-merge check:

```powershell
git diff --quiet 4ba22c0 -- src/baby/maths/curves.ts src/baby/maths/predicates.ts src/baby/maths/poisson.ts src/baby/maths/spring.ts src/baby/maths/index.ts tests/baby_maths_contribution.test.ts
```

must exit 0 (or confirm `src/baby/maths` equals canonical Maths tree) and no Graphics-branch
copy may override canonical Maths. Full inventory:
`docs/baby/GRAPHICS-MATHS-DUPLICATES.md`.

## 4. Tested evidence at delta pin `8699186`

- `npm test` → **588/588 pass**, 0 fail/skip (duration 21,272 ms).
- `node --test dist/tests/baby_graphics_live.test.js dist/tests/baby_graphics_contribution.test.js`
  → **20/20 pass** (includes 3 new canonical/epoch/discovery tests and 10 executable examples).
- `node examples/baby/graphics/live-bindings-demo.mjs` → deterministic replay, freeze hold,
  blackout display, baseline restore all true.
- Probe/generator: 118 functions, 117 with refusal evidence; reference doc 1,748 lines.
- No Maths branch, Connect branch, shared, Sound, or package.json files changed; zero runtime
  dependencies preserved.

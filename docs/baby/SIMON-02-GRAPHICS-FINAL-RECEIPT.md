# SIMON-02-GRAPHICS-FINAL — Graphics continuous live control and discovery receipt

Assignment: `LUCY-SIMON-02-GRAPHICS-FINAL-20261224` (jobId `SIMON-02-GRAPHICS-FINAL`, attempt 1).
Branch: `baby/graphics-001` (base/reference `ead4924d692ccf2ac29d329e237ffa429661fa01`; verified clean at start).
Tested implementation pin: **`c16f363115f219cb1ea5a3ad1c006ccbe61bb49b`** (implementation commit;
this receipt is a separate documentation commit).

## 1. What landed

| Deliverable | Path | Evidence |
|---|---|---|
| Stateless per-frame typed named parameter bindings | `src/baby/graphics/live.ts` | 5 new pure ops, 11 targeted tests |
| `gfx.live_bindings` | same | machine-readable descriptors: id, type, normalized unit, [0,1], default, outputRange, baseValue, mode=live, staticEditOp |
| `gfx.live_param_snapshot` | same | Connect `simon.connect.param-registry.v1` envelope; accepted by Connect `ParamRegistry.fromSnapshot` |
| `gfx.live_envelope_values` | same | validates `simon.connect.live-envelope.v1` named `parameter` events; Connect comparator ordering; latest per target |
| `gfx.live_scene_apply` | same | absolute live opacity / circle radius on a copied scene; input never mutated; replay/restore |
| `gfx.live_frame` | same | apply + deterministic SVG + Connect `visualFrozen`/`blackoutLevel` + held raw frame + applied values |
| Overlays + catalogue alignment | `src/baby/graphics/index.ts` | live overlays project domains/roles/guarantees/failureCodes/cost; authority pure/requiresGrant=false |
| Generated AI-first reference | `docs/baby/AI-FIRST-GRAPHICS-REFERENCE.md` | 118 functions documented with measured refusal probe |
| Live evidence script/artifacts | `examples/baby/graphics/live-bindings-demo.mjs`, `examples/baby/graphics/out/live/*` | evidence JSON + 4 SVGs |
| Maths duplicate inventory | `docs/baby/GRAPHICS-MATHS-DUPLICATES.md` | git blob hashes, consumers, dependencies, integration guidance |

The 8 recipes, overlays and all 113 prior operations were preserved; recipes were not multiplied
(new total 118 pure functions). Static named edits stay in `gfx.edit_element` /
`gfx.get_element` / `gfx.remove_element` / `gfx.insert_element` / `gfx.select_elements`;
live modulation is a separate stateless operation set and never regenerates a plate.

## 2. Acceptance mapping

- **Preserve 113-operation discovery and named edits** — verified: `BABY_GRAPHICS_LIBRARY`
  has 118 unique functions (113 prior + 5 live); named edit tests still pass; the new
  example `gfx.live_scene_apply` compiles and executes through the real Simon interpreter
  in the contribution test.
- **Actual continuous per-frame typed named parameter binding from Connect** — values map
  normalized `[0,1]` to element opacity and circle radius px (`radius` ceiling =
  `max(1000, base radius)`). `gfx.live_param_snapshot` was passed through Connect's actual
  `ParamRegistry.fromSnapshot` (Connect dist, read-only): `{ok:true}`, discovered
  `graphics.element.0.opacity`, `graphics.element.0.radius`. A Connect live-envelope v1
  parameter event validated with Connect's `validateLiveEnvelope` (`null` error) was parsed
  by `gfx.live_envelope_values` into `[{id:"graphics.element.0.opacity", value:0.5}]`.
- **Visual freeze / blackout / deterministic replay / restore** — `gfx.live_frame` holds
  the raw frame while frozen, wraps only displayed output for blackout, keeps liveScene
  updated, replays byte-identically and restores the baseline scene with empty values.
  Evidence in `examples/baby/graphics/out/live/live-bindings-evidence.json`:
  `deterministicReplay` all true, `restore.liveSceneBaselineSvgIdentical` true,
  `frameFrozen.heldFrameUnchanged` true, `frameFrozen.displayMatchesHeldWithBlackout` true.
- **Machine-readable descriptors / callable paths / state / permissions / errors aligned** —
  descriptors declare typed normalized bounds, output ranges, `mode:"live"`, safe-default
  disconnect policy and explicit static op; catalogue projection authority is
  `{kind:"pure", requiresGrant:false}`, guarantees/invariants/failureCodes/cost are
  declared; errors are structured `DataBoundaryError` codes (`INVALID_ARGUMENT`,
  `SIZE_LIMIT`, `INVALID_JSON`) naming the offending parameter and valid range.
- **Separate static recipe edits vs live modulation; no recipe expansion** — static edits and
  live bindings are distinct ops; a test proves static geometry survives while a live value
  overrides only the bound field for the frame and the base static edit remains untouched.
- **Copied Maths modules identified for canonical consolidation** — see
  `docs/baby/GRAPHICS-MATHS-DUPLICATES.md`. The four copies
  (`curves.ts`, `predicates.ts`, `poisson.ts`, `spring.ts`) have identical Git blob IDs to
  `baby/maths-001` at `4ba22c0` and were introduced by earlier `b3ef939`; Graphics imports
  only `resamplePolyline`, `polylineIntersections`, `samplePoissonDisc2D`,
  `springTrajectory`. No Maths branch files or local bytes were changed by this packet.

## 3. Commands and observed results

All run in `F:/Projects/simon-baby-graphics` at the tested implementation tree:

- `npm test` → **585/585 pass**, 0 fail, 0 skipped (baseline 574 + 11 new live tests;
  duration observed 35,193 ms).
- `node --test dist/tests/baby_graphics_live.test.js` → **11/11 pass**.
- `node examples/baby/graphics/live-bindings-demo.mjs` → bindings 4, registryParams 4,
  deterministicReplay all true, restoreBaseline true, frozenHeldUnchanged true.
- `node examples/baby/graphics/ai-first/probe-refusals.mjs` → probed 118 functions;
  117 produced refusal evidence; 20 accepted all-neutral probes.
- `node examples/baby/graphics/generate-ai-first-reference.mjs` → 1,748 lines, 118 functions
  in scope, 2 in remaining section.
- `npm run bench` → exit 0; core bundle observed raw 347,220 B / min 194,033 B /
  gzip 53,030 B / brotli 45,064 B; `package.json` remains zero runtime dependencies.
- Cross-check (read-only against Connect dist): `ParamRegistry.fromSnapshot` returned
  `{ok:true}`; `validateLiveEnvelope` returned `null` for the named parameter envelope.

## 4. Known limitations (honest)

1. Live bindings cover element opacity for every element and radius for circles only;
   arbitrary recipe arguments are not per-frame modulatable, and pose remains on the
   existing `pose.<sceneId>.*` surface from `performance.ts`.
2. Graphics remains stateless and caller-driven; no clock, browser frame timing, audio
   latency, or hardware performance is claimed. The host/Connect drives frames.
3. `gfx.live_envelope_values` is a structural adapter (no Connect runtime import); its
   ordering mirrors Connect's published v1 comparator and was checked against the current
   Connect dist, but cross-framework release qualification remains Mummy/Lucy's integration
   step.
4. Restore is deterministic replay of a base scene + values (or empty values); there is
   still no durable revision ledger in Graphics (host-owned by existing contract).
5. Duplicate Maths copies remain on this branch for standalone build/test; they are
   byte-identical to canonical Maths (`4ba22c0`) except local `src/baby/maths/index.ts` and
   `tests/baby_maths_contribution.test.ts`, which must be superseded by canonical Maths
   during SIMON 0.2 integration (guidance in `GRAPHICS-MATHS-DUPLICATES.md`).

## 5. Coordination done

Intercom updates were sent to Mummy (`F:\Projects\simon\mummy`), Connect and Sound with the
tested pin, contract additions, limits, and the Maths duplicate handoff. No main/release
merge was performed; no other agent worktree was modified.

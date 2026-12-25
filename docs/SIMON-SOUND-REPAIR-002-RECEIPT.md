# SIMON-02-SOUND-REPAIR — Sound realtime safety, canonical Connect envelope and bounded consumer

**Commission:** SIMON-02-SOUND-REPAIR (Wave 1, issue #7 comment 8035373140)
**Owner:** Pi Sound (`baby/sound-001`)
**Authority:** Matthew, coordinated by Lucy (Switchboard job `LUCY-SIMON-02-SOUND-REPAIR-20261224`, attempt 1)
**Baseline:** `7e2b7b331663c25441fc80b0e2a1fbf2e0695df8` (`SIMON-SOUND-REALTIME-003`)
**Implementation commit:** `571464f08f2246245311d491924f68780331f3f1`
**Contract pin:** Connect `baby/connect-001` @ `baf99548d2f0b7d427f4aff65a59c6ef36a5a42b`
**Runtime dependencies:** 0 (`package.json` has no `dependencies` field)

This is an implementation and qualification receipt. Everything below was run on this branch/worktree; physical hardware latency was NOT measured.

---

## 1. Canonical Connect live-envelope v1 alignment

`src/host/baby-sound-realtime-envelope.ts` is the Sound-side consumer contract (Connect owns transport, timing, seq/epoch minting and the canonical producer `src/baby/connect/live/live-envelope.ts`). Sound does not import Connect at runtime; the cross-branch check imports Connect's producer only as a verification seam.

| Contract point | Delivered behaviour |
|---|---|
| Schema & fields | `simon.connect.live-envelope.v1`; `schema`, `seq`, `onsetSample`, `kind`, `channel`, `sourceId`, optional `offsetInBlock`, `staleAfterFrames`, `priority`, `epoch`, `target`, `id`, `arrivalOrder`. Unknown extra fields are ignored, never rejected. Legacy Sound events without `schema` remain accepted with canonical range checks. |
| Priority | Connect-owned ladder: control (panic/mute/suspend/resume)=0, patch (parameter/patchChange)=1, notes (noteOn **and noteOff**)=2, expression (CC/pitchBend/channelPressure/polyPressure)=3, program=4. Explicit `priority` wins. Ordering: sample offset, priority, seq, arrival order, id. |
| Ranges / units | channel 0..15; key 0..127 where carried; noteOn/noteOff/controlChange/channelPressure 0..127; pitchBend 0..16383; polyPressure key 0..127 + value 0..16383; programChange value-only 0..127; parameter target XOR numeric key + finite value; patchChange target only; panic/suspend/resume valueless; mute requires explicit value 0\|1 and no key (no toggle); `seq` non-negative safe integer; optional `epoch` non-negative safe integer; `onsetSample`/`offsetInBlock`/`staleAfterFrames` non-negative safe integers with declared Sound bounds. |
| Mute | Explicit absolute state from envelope value 0 (unmute) / 1 (mute); repeated value 1 is idempotent; legacy valueless Sound mute means muted=true. Engine exposes `state.muted`. |
| Pressure units | Engine applies `channelPressure` as value/127 and `polyPressure` as value/16383 (previously both divided by 127). |
| Epoch / seq ownership | Per-source watermarks: lower epoch → `stale_epoch`; equal epoch → strict monotonic `seq` (`stale_seq` on replay/duplicate); higher epoch → new transport session, per-source seq watermark resets; absent epoch keeps legacy watermark. `seq` bounded by `Number.MAX_SAFE_INTEGER`; non-safe/negative values reject `invalid`. `markSeq` / `markEpoch` helpers provided. |
| Suspend / resume | Envelope `suspend` freezes delivery/aging and outputs silence; envelope `resume` (and `panic`) is delivered while suspended, so a queued resume is not stuck. Direct worklet/host suspend/resume still works. |
| Field validation errors | Structured `EnqueueResult { accepted:false, reason, detail }` with `invalid`, `stale_seq`, `stale_epoch`, `queue_full`, `source_limit`, `batch_limit`, `safety_overflow`. |

## 2. Safety reservation, late/stale handling and no stuck notes

- **Reserved capacity:** normal events are bounded to `capacity - safetyReserve` (default reserve `min(64, floor(capacity/4))`, configurable bounded 0..min(capacity,256)). Safety-critical events — `noteOff`, `controlChange` CC64 sustain, CC120 all-sound-off, CC123 all-notes-off, `panic`, explicit `mute`, `suspend`, `resume` — may use the full capacity, including the reserve.
- **Overflow isolation:** normal overflow (`dropNew` or `dropOldest`) never evicts a safety event. A safety event arriving at full capacity first evicts the oldest **normal** event (counted `safetyEvictions`/`overflowDropped`).
- **Safety overflow fallback:** if all slots are already safety events and another safety event arrives, the queue rejects with `safety_overflow`, raises a one-shot transition flag (`safetyTransitions`, `safetyOverflowRejected`), and the engine consumes it at the next `process()` to perform a bounded emergency all-notes-off (`counts.safetyTransitions`).
- **Late/stale safety:** safety events bypass ordinary late `drop`/`reject` and stale-age rejection; they are applied at block start (`safetyLateApplied`, `safetyStaleApplied`). Replay protection (`seq`/`epoch`) still applies. Normal late/stale behaviour is unchanged (`drop`/`applyAtBlockStart`/`reject`).
- **Engine safety:** `panic()` clears pending events, resets the sustain pedal and held flags, fast-releases voices; `noteOffAll()` (CC123) releases all non-tail voices even under sustain; `setSustain(false)` releases held notes; a late CC64 release still releases held notes.
- **Verified by:** `tests/baby_sound_realtime_repair_002.test.ts` (reserved capacity, dropOldest never evicts safety, safety overflow → engine emergency release, late/stale noteOff/CC64/CC123/panic, sustain/panic pedal reset) and the Connect producer interop fixture/check.

## 3. Bounded work under adversarial order and burst

| Bound | Value / mechanism |
|---|---|
| Queue capacity | default 512, max 4096; active sparse-set list (`activeIdx`/`activePos`) so `beginBlock` scans only active slots, O(1) when idle. Free-slot stack O(1) allocation. |
| Per-quantum work | iterative heap sort O(k log k), allocation-free; at most `maxEventsPerQuantum` (default 128, max 512, ≤ capacity) due events applied per render quantum; remainder stays pending (`deferredByBudget`); safety events sort ahead by priority and late-apply next quantum. |
| Source tracking | per-source `seq`/`epoch` map bounded by `maxSources` (default min(256, max(16, capacity)), max 1024); overflow rejects new tracked sources with `source_limit` (`rejectedSourceLimit`). Events without seq/epoch do not allocate tracking entries. |
| Incoming batch | `REALTIME_EVENT_LIMITS.maxBatchEvents = 128`; worklet `events` message uses `enqueueBatch`, oversized batches are refused whole and counted (`rejectedBatchLimit`, `counts.batchRejected`); browser `enqueueEvents` throws structured `BATCH_LIMIT` above 128. |
| Ordering correctness | heap sort tested against naive canonical sort on a shuffled 120-event pseudo-random set; same-offset ordering compared to Connect's `compareLiveEnvelopes` (equal). |
| Queue burst | 900 normal events into capacity 512 → 448 normal accepted (reserve 64), 452 rejected `queue_full`, safety events still admitted into the reserve. |

## 4. AI-first discovery and grant-checked host surface

- `ControlDescriptor` now includes `access` (`read`/`readwrite`) and `updateRate` (`immediate`/`smoothed`) alongside existing `unit`, `min`/`max`, `step`, `options`, `value`, `defaultValue`, `readOnly`, `smoothingMs`, `description`.
- Realtime capabilities now 13: existing 11 plus `realtime.get_state` (engine state/meters/counts/queue-safety stats) and `realtime.get_contract` (schema, required fields, field units/ranges/limits, priority ladder, ordering, safety semantics, late/overflow policies, rejection codes). `getEngineState()` is now grant-checked; `getContract()` added and grant-checked.
- `BABY_SOUND_CONTRIBUTION.capabilities` now carries the **real** `REALTIME_CONTROL_MANIFEST`, with catalogue overlays keyed by capability name (guarantees, real failure codes incl. `UNAUTHORIZED_CAPABILITY`, composition notes). Mummy/integration can project the contribution directly; Sound does not edit central `createDefaultEcosystem` registration.
- Verified through the real SIMON entry point (`check` → `plan` → `run`): `realtime.set_number("master.gain", 0.5)` + `realtime.get_control(...)` is type-checked against the real manifest, **denied with 0 executed actions and no engine change** without grants, and **accepted** (`executedCount: 2`, value `0.5`) with grants. Discovery restricted/permitted availability, signature/contract and `validateLibraryEcosystem` all pass.
- Machine-readable contract discovery: `describeRealtimeEventContract()`; queue/safety metrics via `engine.getState().queue`, worklet `stats`, and `realtime.get_state`.

## 5. Connect ↔ Sound interoperability evidence (pin `baf9954`)

- **Producer seam:** `scripts/connect-sound-interop-check.mjs` imports Connect's actual `live-envelope.ts` producer from the sibling checkout (`CONNECT_DIR` or `../simon-baby-connect`) — the only cross-branch coupling; no runtime dependency or import in `src/`.
- **Node checks:** 16 producer envelopes (all kinds incl. target-mode `parameter` + `patchChange`, key-mode `parameter`, explicit mute 1/0, suspend/resume, panic, epoch 2) validated by Connect's `validateLiveEnvelope` and Sound's consumer validator (0 invalid); same-offset batch order equals Connect `compareLiveEnvelopes`; Sound engine renders finite audio from the producer sequence; reserve holds safety under a 6-normal+overflow burst; explicit mute and stale-epoch rejection verified.
- **Browser producer→worklet:** headless Chrome bundles Connect's producer and Sound's browser host/worklet; minted envelopes go through `AudioWorkletNode.port` into the real AudioWorkletProcessor: 2 voices/peak ~0.47, queue processed 5/5, mute 1→true / 0→false, suspend→true / resume→false, safety reserve accepted under a 28-normal burst, 0 rejected invalid.
- **Committed fixtures:** `tests/fixtures/connect-live-envelope-v1.json` (this script's 16 producer envelopes, clean Connect provenance `baf9954`) and `tests/fixtures/connect-shared-live-envelope-v1-fixture.json` (Connect's committed 19-envelope shared fixture copy). `tests/baby_sound_realtime_connect_interop.test.ts` replays both: validation, canonical ordering per block, epoch 1→2 reset, stale seq/epoch, legacy no-epoch continuation, explicit mute, engine sequence (suspend/resume/panic, patchChange→programChange order, finite audio).
- **Connect statement:** Connect accepted this interop evidence for the shared contract (Intercom, 24 Dec 2026) and confirmed pins; schema/names/priorities/epoch final for v1.

## 6. Live 15-minute wall-clock browser soak

`node scripts/browser-realtime-soak.mjs --seconds=900 --voices=6 --uiLoad=true` — headless Chrome, real AudioContext/AudioWorklet, Connect producer path, 150 ms note-pair load, periodic CC/pitchBend, explicit mute toggles, CC64 sustain release, envelope suspend/resume, canvas/rAF UI load, and a 600-normal-event adversarial burst + 12 safety noteOffs + panic every 60 s (15 bursts).

Final-code observation (`ok: true`, wall-clock 901.22 s, audio processed 901.18 s = 43,256,704 frames, 337,943 total blocks, 23,194 envelopes sent, 0 producer-invalid, 15 bursts, 54,003 UI animation frames):

| Metric | Observed |
|---|---|
| Context / engine sample rate | running, 48,000 Hz; render quantum 128 frames (deadline 2.667 ms) |
| Worklet timing (Date.now 1 ms resolution, warm-up 32 blocks excluded, retained ring 4096) | mean 0.239 ms, sd 0.426 ms, min 0 ms, p50 0 ms, p90/p95/p99 1 ms, max 3 ms, **deadline misses 1** (~0.0003% of blocks; that one block crossed 2.667 ms under the coarse timer) |
| Engine counts | noteOns 7,236; noteOffs 6,138; steals 1,134; panics 15; droppedEvents 2,342; batchRejected 0; safetyTransitions 0 |
| Queue / safety | capacity 512, reserve 64, maxPending 469; enqueued 23,194, accepted 20,852 (acceptedSafety 6,394), processed 15,342 (processedSafety 6,345); droppedLate 5,399; rejectedStale 48; rejectedInvalid 0; safetyLateApplied 205; safetyStaleApplied 37; overflowDropped 2,342 (600-event bursts); safetyEvictions 0; deferredByBudget 3,282; pending 0 |
| Final state | activeVoices 0, tailVoices 0, suspended false, muted true (last scheduled explicit mute toggle), meters 0 (muted) |
| Latency | browser-estimated baseLatency 10 ms + outputLatency 40 ms = 50 ms; physical hardware latency **not measured** (`physicalMeasured: false`) |

Note on counts: panics clear pending events by design (15 bursts), which accounts for accepted events not processed individually; `droppedEvents` includes normal late/overflow events plus one key-mode `parameter` schedule; the 600-event normal bursts exceeded the 448 normal region and were rejected as overflow while the 12 safety noteOffs per burst entered the reserved region and were processed (`acceptedSafety 6,394`, `processedSafety 6,345`).

Raw captured evidence files are committed under `docs/evidence/`: `simon-02-sound-repair-soak-900s.json`, `simon-02-sound-repair-connect-interop.json`, `simon-02-sound-repair-browser-check.json`, `simon-02-sound-repair-browser-diagnostic.json`, `simon-02-sound-repair-bench.txt`.

## 7. Verification summary

| Check | Result |
|---|---|
| `npm test` | **456/456 pass, 0 fail** (baseline 438; +18 realtime repair/interop tests) |
| `node dist/src/cli.js doctor` | `ok: true`, 14 modules, 164 symbols, 0 issues |
| `node dist/src/cli.js test examples/tests/creative_suite.json --seed 42` | **5/5 passed** (seed 42) |
| `npm run bench` | Core meaningful LOC 9,806 (unchanged from baseline); Host 10,015 (baseline 9,521; new envelope/queue/engine/controls code); 0 runtime deps; bundles: realtimeEngineTooling gzip **41,320 B** / brotli 35,617 B (baseline gzip 37,685 B / brotli 32,448 B), realtimeWorkletTooling gzip **41,789 B** / brotli 36,098 B (baseline 39,023 / 33,674), realtimeBrowserTooling gzip **6,659 B** / brotli 5,536 B (baseline 6,258 / 5,200); reference describe() 1,447 o200k tokens (unchanged) |
| `node scripts/connect-sound-interop-check.mjs --emit-fixture=...` | `ok: true`; Connect `baf9954` dirty=false; 16 minted; 0 producer/consumer invalid; Node ordering equal; Node engine finite; safety reserve ok; mute/epoch ok; browser producer→worklet ok |
| `node --test dist/tests/baby_sound_realtime_connect_interop.test.js` | 4/4 pass (own 16-envelope fixture + shared 19-envelope fixture) |
| `node scripts/browser-realtime-check.mjs --seconds=5 --uiLoad=true` | `ok: true`; 48 kHz actual rate, 120 controls live, 4 complex + 8 simple active voices, suspend/resume, clean stop; concrete timing: complex4 2 deadline misses/0 simple8/0 UI-load in this short run (coarse `Date.now` clock) |
| `node scripts/browser-diagnostic-check.mjs` | `ok: true` for diagnostic host; live worklet `stats` reports `deadlineMisses: 1` in that short UI session |
| `npm run build:realtime` | diagnostic bundles rebuilt (`exhibit/realtime.bundle.js`, `exhibit/realtime-worklet.bundle.js`) |

## 8. Honest limitations and dependencies

- **Physical hardware latency unmeasured:** browser `baseLatency` 10 ms + `outputLatency` 40 ms (estimated 50 ms) is an API estimate, not physical measurement; `physicalMeasured: false`.
- **Browser worklet clock:** Chrome exposes no `performance.now` inside AudioWorkletGlobalScope here, so live worklet timing uses `Date.now` (1 ms resolution); p50 0 ms / p99 1 ms / max 2 ms in the soak are coarse-grained observations, not microsecond distributions. High-resolution host-side timing remains available via `benchmarks/realtime-qualification.ts`.
- **Soak final state muted/silent:** the scheduled 150 ms mute toggle count ended on "muted" (explicit state true); meters therefore read zero at the final snapshot while thousands of voices/audio frames were processed during the run.
- **Intentional drop counts in soak:** late/stale drops and overflow drops occur by design during suspend/resume windows and 600-event bursts; safety events bypassed ordinary late drop (safety late/stale counts recorded) and panics executed each burst. The pure `safety_overflow` emergency path is covered by unit tests, not triggered in the soak because panic/burst ordering kept admitting safety events; `safetyTransitions` remained 0 in the soak.
- **Key-based `parameter` events:** Connect permits parameter with numeric key 0..127; Sound has no agreed key→control mapping, so such events are accepted at the queue boundary but counted as `droppedEvents` by the engine. Target-mode parameter is the Sound control path.
- **Shared fixture epoch ordering:** Connect's shared 19-envelope fixture is a catalogue of individual envelopes (epoch-2 noteOn appears before epoch-1 panic); Sound replays it as validation cases plus an epoch-respecting stream subset, not a single enqueue order.
- **Contract pin dependency:** interop evidence is pinned to Connect `baf99548d2f0b7d427f4aff65a59c6ef36a5a42b`; Connect stated no further schema/name/priority/epoch changes without an Intercom diff, and continues separate sequence/overload/disconnect work on its branch.
- **Catalogue registration ownership:** `BABY_SOUND_CONTRIBUTION.capabilities` exposes the real manifest and overlays for central projection; Sound did not modify `createDefaultEcosystem` central wiring (integration owner's scope). Mummy should project the contribution or add the capability module during integration.
- **No merge:** nothing merged to main/release/integration or any other branch; existing instruments/DSP and zero-dependency purity preserved.

## 9. Follow-up addendum (Wave 2 pre-integration asks; commit `7f1c72a`)

Mummy Wave 2 integration (SIMON-02-INTEGRATE-001) asked two focused checks after Connect advanced to its final tested head `0f498677f44248c6fa2a7adf5414cf888137731b`. Follow-up implementation commit: `7f1c72a51e4edb27f6be7f4c66d9a171797cc328` (branch `baby/sound-001`).

### 9.1 Interop verified at Connect `0f49867` (committed blob, not worktree)

The interop script now loads Connect's producer source from the **committed git blob** (`git show <sha>:src/baby/connect/live/live-envelope.ts`), so unrelated uncommitted edits in the sibling checkout cannot affect verification. Run at Connect `0f498677f44248c6fa2a7adf5414cf888137731b`:

- Result `ok: true`; `connectSha=0f49867`, producer source committed blob (`connectWorktreeDirty=true` due unrelated uncommitted Connect `index.ts`/`library.ts`, but the imported producer blob is clean at the pin).
- 16 produced envelopes, 0 producer-invalid, 0 Sound validation errors; same-offset order equals Connect `compareLiveEnvelopes`; Node engine finite; safety reserve, explicit mute and epoch checks pass; **Headless Chrome producer→AudioWorklet path passes**.
- **Source-gate parity:** a 10-step vector against Connect `LiveEnvelopeSourceGate(capacity=2)` matches every accept/refuse decision and reason: `stale_seq` (epoch present replay), `replay_or_reorder` (no-epoch replay), `stale_epoch` (lower epoch); both evict the least-recently-seen source at capacity (`sourceEvictions=3`), adopt global epoch 2 clearing all watermarks, and end with identical tracked source count (1), `lastSeq` values and epoch (2).
- Connect shared 19-envelope fixture unchanged across `baf9954..0f49867`; `tests/baby_sound_realtime_connect_interop.test.ts` passes (4/4), updated for global epoch semantics.
- Committed fixture `tests/fixtures/connect-live-envelope-v1.json` provenance regenerated at `producerSha=0f498677f44248c6fa2a7adf5414cf888137731b` from the committed blob.

### 9.2 Source watermark / bounded source tracking semantics (aligned with Connect canonical gate)

Sound's queue now mirrors `LiveEnvelopeSourceGate`:

- **Global transport epoch:** lower epoch → `stale_epoch`; higher epoch → adopted as fresh session and **clears every tracked source seq watermark**; equal epoch keeps strict per-source seq; absent epoch keeps existing watermarks. Epoch adoption commits only when the event is actually accepted (a queue-full refusal cannot clear watermarks).
- **Bounded LRU source map:** `sourceId → last accepted seq`, default capacity `maxSources=128` (max 1024). At capacity the least-recently-seen source is evicted deterministically (Map refresh on each accepted seq; `sourceEvictions` stat) — never a `source_limit` event refusal. Events without seq/epoch do not allocate watermarks. This removes the earlier theoretical lost-release path where a full source map could refuse a safety `noteOff` carrying `seq`.
- **Refusal reasons:** `seq <= lastSeq` returns `stale_seq` when the envelope carries `epoch`, else `replay_or_reorder` (Connect gate parity). Post-acceptance age-stale expiry is now reported separately as `expiredStale` (not `rejectedStale`).
- **Tradeoff documented:** LRU eviction means an evicted source's very old `seq` can be accepted again if it returns later; this is the bounded-memory contract chosen by Connect's canonical gate. In the soak/steady path a single source stays tracked (1 entry, 0 evictions).

### 9.3 Accepted/processed safety delta explained (not a lost release)

Soak at `d93665f` recorded `acceptedSafety 6394` vs `processedSafety 6345`, `pending 0`, `safetyLateApplied 205`, `safetyStaleApplied 37`. Safety events are never late-dropped, age-expired, or overflow-evicted; the exact remaining pathway is `panic()` calling `clearPending()`. Arithmetic from the captured soak queue: `accepted 20,852 − (processed 15,342 + droppedLate 5,399 + expiredStale 48 + pending 0) = 63` events cleared by the 15 scheduled panics, of which safety = `6,394 − 6,345 = 49` (the other 14 normal). A cleared pending `noteOff` is **redundant, not a lost release**: the same panic immediately releases every sounding voice through a 6 ms fade and resets sustain. Evidence:

1. **Explicit counters added:** `clearedPending`, `clearedPendingNormal`, `clearedPendingSafety`, `expiredStale`, `overflowRejected`, `evictedOverflow`, `sourceEvictions`. Contract/docs updated.
2. **Accounting identities asserted in unit tests** (`tests/baby_sound_realtime_repair_002.test.ts`): `acceptedSafety = processedSafety + pendingSafety + clearedPendingSafety`; `accepted = processed + pending + droppedLate + rejectedLate + expiredStale + clearedPending + evictedOverflow`; `enqueued = accepted + rejectedInvalid + rejectedStale + rejectedStaleEpoch + rejectedBatchLimit + overflowRejected + safetyOverflowRejected`. The unit test queues two safety noteOffs, clears pending, sees `clearedPendingSafety=2`; engine test queues panic at frame 128 + noteOff at frame 200, observes `clearedPendingSafety=1`, identity holds, and after rendering active voices = 0 (panic released; no stuck note, `counts.panics=1`).
3. **Live 70 s wall-clock browser reproduction** (`scripts/browser-realtime-soak.mjs --seconds=70 --voices=6 --uiLoad=false`, includes one 600-event burst + 12 safety noteOffs + panic; `ok: true`, 71.22 s audio, 26,708 blocks, 1 deadline miss):
   - `acceptedSafety 490 = processedSafety 487 + pendingSafety 0 + clearedPendingSafety 3` (exact).
   - `accepted 1538 = processed 1217 + pending 0 + droppedLate 316 + rejectedLate 0 + expiredStale 1 + clearedPending 4 + evictedOverflow 0` (exact).
   - `enqueued 1694 = accepted 1538 + rejectedInvalid 0 + rejectedStale 0 + rejectedStaleEpoch 0 + rejectedBatchLimit 0 + overflowRejected 156 + safetyOverflowRejected 0` (exact).
   - `panics=1`, `safetyStaleApplied=1`, `safetyLateApplied=13`, pending 0; safety events processed or explicitly panic-cleared only.

Raw evidence: `docs/evidence/simon-02-sound-repair-connect-interop-0f49867.json`, `docs/evidence/simon-02-sound-repair-soak-70s-accounting.json`, `docs/evidence/simon-02-sound-repair-bench-7f1c72a.txt`, `docs/evidence/simon-02-sound-repair-browser-check-7f1c72a.json`, `docs/evidence/simon-02-sound-repair-browser-diagnostic-7f1c72a.json`.

### 9.4 Follow-up verification at `7f1c72a`

| Check | Result |
|---|---|
| `npm test` | **457/457 pass, 0 fail** (+1 accounting/identities test) |
| `node dist/src/cli.js doctor` | ok true, 14 modules, 164 symbols, 0 issues |
| creative suite `--seed 42` | 5/5 passed |
| `npm run bench` | Core LOC 9,806; Host 10,042 (was 10,015); 0 runtime deps; realtimeEngineTooling gzip 41,783 B / brotli 35,976 B; realtimeWorkletTooling gzip 41,987 B / brotli 36,225 B; realtimeBrowserTooling gzip 6,658 B / brotli 5,552 B |
| `node scripts/connect-sound-interop-check.mjs` | ok true at Connect committed blob `0f49867` incl. gate parity + headless browser path |
| `node scripts/browser-realtime-check.mjs --seconds=5 --uiLoad=true` | ok true; 120 controls; complex4 1 miss, simple8 0, UI load 0 (coarse Date.now clock) |
| `node scripts/browser-diagnostic-check.mjs` | ok true |
| `scripts/browser-realtime-soak.mjs --seconds=70` | ok true; accounting identities exact (see 9.3) |

Physical hardware latency remains unmeasured. No change pushed to integration worktree; integration pins/merge remain Mummy/Lucy-owned.

### 9.5 R1-F02 canonical admission alignment (Connect final R1 pin `0ccf68a`, Sound `e1472553`)

Connect R1 final pin: `baby/connect-001` @ `0ccf68ae564a17cc69a7a2481e2ba03e58b3c906` (pushed; R1-F01/F02/F03; Connect reports npm test 620/620; shared fixture bytes unchanged). Sound R1 implementation commit: `e1472553c8e9ee7d86337cbbd6ed8d323b82ff3f`.

**Resolution of Mummy's R1-F02 reproduction:** base envelope `{schema:"simon.connect.live-envelope.v1",seq:1,onsetSample:0,kind:"parameter",channel:0,sourceId:"review",target:"sound.pan",value:-1}` validates in both, and each one-at-a-time mutation `sourceId:""`, `staleAfterFrames:-1`, `priority:1e12`, `id:"x".repeat(1024)` is now refused by BOTH Connect `validateLiveEnvelope` and Sound `validateRealtimeEvent`. Connect adopted the shared canonical bounds (Sound host limits), and Sound mirrored Connect's remaining decisions:

| Canonical v1 rule (schema present) | Connect `0ccf68a` | Sound `e1472553` |
|---|---|---|
| `sourceId` | non-empty string, ≤128 chars | same |
| `id` (optional) | string, ≤128 chars | same |
| `staleAfterFrames` (optional) | safe integer 0..480000 | same |
| `priority` (optional) | finite, magnitude ≤1e6 | same |
| `offsetInBlock` (optional) | safe integer 0..8192 | same |
| `target` (optional) | non-empty string, ≤256 chars | same |
| `channel` / `seq` / `onsetSample` / `epoch` / `arrivalOrder` | channel int 0..15; seq/onset safe int ≥0; epoch safe int ≥0; arrivalOrder safe int | same |
| `pitchBend` key | rejected (`pitchBend carries no key`) | same |
| raw non-object / array / string / number input | rejected (`event must be a canonical record`) | rejected (`event must be an object`) |
| kind key/value ranges & type checks | seven-bit key/value 0..127; pitchBend/polyPressure value 0..16383; programChange value-only; parameter target XOR key + finite value; patchChange target only; mute value 0\|1 no key; panic/suspend/resume valueless | same |
| unknown extra fields | ignored within v1 | same; **Sound extension `tuningCents`**: valid finite ±2400 cents applies, malformed/out-of-range values are ignored on canonical envelopes (never reject) and sanitised to 0; legacy strict path still validates it |
| schema absent | rejected by canonical validator (schema required) | takes Sound's **documented separate legacy** `ScheduledAudioEvent` path (historical optional defaults, strict legacy checks); not canonical v1 admission and not used for canonical Connect envelopes |

**Adversarial parity evidence:** `scripts/connect-sound-interop-check.mjs` now runs a **99-case admission vector** against the committed Connect blob (`git show 0ccf68a:src/baby/connect/live/live-envelope.ts`, never dirty worktree): base + Mummy's 4 mutations + sourceId/id/stale/priority/offset/channel/seq/onset/epoch/arrivalOrder/target boundary accept+reject cases + all kinds key/value/null/missing/typed-wrong cases + raw non-object inputs. Result at Connect `0ccf68a`: **99 cases, 29 accepted / 70 rejected, 0 accept/reject mismatches**; plus 10-step `LiveEnvelopeSourceGate` parity (reasons, LRU evictions, tracked sources/lastSeq/epoch), 16 producer envelopes 0 invalid, same-offset ordering equal, Node engine finite, safety reserve, mute/epoch, and headless Chrome producer→AudioWorklet all pass (`ok: true`). Connect shared 19-envelope fixture copied from `0ccf68a` (bytes unchanged); `tests/baby_sound_realtime_connect_interop.test.ts` 4/4 passes. Sound unit test `repair-002 contract: R1-F02 adversarial malformed boundaries and canonical admission parity` covers the same malformed boundaries locally without a Connect checkout.

**Sound host-specific resource limits explicitly documented (separate from canonical admission):** queue capacity 512 (max 4096), safety reserve 64 default, maxEventsPerQuantum 128, batch size 128 (oversized batch refused `BATCH_LIMIT`/`batch_limit`), LRU source watermark map 128 entries (max 1024, evicts oldest rather than refusing canonical envelopes; `sourceEvictions`), comparator/heap bound. These are queue/host capacity outcomes (`queue_full`, `batch_limit`, `safety_overflow`) after canonical admission, and are exposed in `realtime.get_contract` / `engine.getState().queue`.

**Verification at Sound `e1472553`:** `npm test` **458/458 pass** (+1 R1 adversarial test); doctor ok (14 modules, 164 symbols, 0 issues); creative suite 5/5; bench Core LOC 9,806, Host 10,049, 0 runtime deps, realtimeEngineTooling gzip 42,247 B / brotli 36,355 B, realtimeWorkletTooling gzip 42,014 B / brotli 36,342 B, realtimeBrowserTooling gzip 6,658 B / brotli 5,535 B; browser-realtime-check ok (120 controls; complex4 1 miss, simple8 0, UI 0); browser-diagnostic-check ok; interop ok at Connect committed blob `0ccf68a` (admission parity 99/0 mismatch, gate parity, browser path). Raw evidence: `docs/evidence/simon-02-sound-repair-connect-interop-0ccf68a.json`, `simon-02-sound-repair-r1-bench.txt`, `simon-02-sound-repair-r1-browser-check.json`, `simon-02-sound-repair-r1-browser-diagnostic.json`.

### 9.6 Switchboard job SIMON-02-R1-SOUND (attempt 1) — targeted R1-F02 closeout

Assignment `LUCY-SIMON-02-R1-SOUND-20261224` (attempt 1) pointed at issue #7 comment `8041173155` (SIMON-02-INDEPENDENT-REVIEW-R1). Sound source was already aligned at `e1472553`; this closeout adds the shared canonical valid+refused fixture vectors and a committed Connect-validator parity check, with no instrument/DSP, safety or queue changes.

- **Independent reproduction on clean Sound branch:** base `{schema:"simon.connect.live-envelope.v1",seq:1,onsetSample:0,kind:"parameter",channel:0,sourceId:"review",target:"sound.pan",value:-1}` → Sound `validateRealtimeEvent` returns `null`; each one-at-a-time mutation returns: `sourceId:""` → `sourceId must be a non-empty string of at most 128 characters`; `staleAfterFrames:-1` → `staleAfterFrames must be a non-negative safe integer <= 480000`; `priority:1e12` → `priority must be finite in [-1000000, 1000000]`; `id:"x".repeat(1024)` → `id must be a string of at most 128 characters`. Connect `0ccf68a` `validateLiveEnvelope` refuses the same four and accepts the base.
- **Committed canonical fixture vectors:** `tests/fixtures/connect-admission-r1-vectors.json` (`simon.sound.connect-admission-r1-vectors.v1`, Connect final pin `0ccf68ae564a17cc69a7a2481e2ba03e58b3c906`): 95 structured vectors + 4 raw-input vectors = **99 vectors (30 accepted / 69 refused)** covering Mummy's 4 F02 mutations, sourceId/id/stale/priority/offset/channel/seq/onset/epoch/arrivalOrder/target boundaries, all kinds key/value/absence/typed-malformed cases, pitchBend key rejection, schema mismatch, and raw non-objects. `tests/baby_sound_realtime_connect_interop.test.ts` replays it against Sound admission; interop check replays it against both Connect's committed `0ccf68a` validator and Sound: **0 mismatches** (both sides match every expected accept/refuse).
- **Connect coordination:** Connect R1 final pin `0ccf68ae564a17cc69a7a2481e2ba03e58b3c906` (pushed; LIVE_ENVELOPE_LIMITS shared; pitchBend key rejection; raw guard; tuningCents ignored as extension confirmed; Connect reports 620/620). Connect fixture bytes unchanged and copied from the commit. Sound final pins and requirements were exchanged via Intercom with Connect and Mummy.
- **Urgent release safety preserved:** no safety/queue/accounting code changed in R1 closeout; panic/noteOff/CC64/CC120/CC123 reserved-capacity, late/stale bypass, emergency all-notes-off transition, and acceptedSafety = processedSafety + pendingSafety + clearedPendingSafety tests all remain green.
- **Sound closeout commit:** `5d5d4d72746693828d3813a3ba77f04f82649bc3` (fixture + test + script) on top of `a6091d4`; `npm test` **459/459 pass**, doctor ok, creative 5/5, interop ok at Connect committed blob `0ccf68a` (admission parity 99/0, fixture parity 99/0, gate parity, browser producer→AudioWorklet). No package.json exports, no runtime deps, no merge, integration worktree untouched.
- **Remaining risks:** physical hardware latency still unmeasured; browser worklet timing uses coarse `Date.now` (1 ms); Sound keeps a documented separate legacy path for schema-absent `ScheduledAudioEvent` objects (canonical v1 envelopes require schema and are parity-verified); Connect's separate R1-F01/F03 repairs remain Connect/Graphics-owned.

### 9.7 TerraBat Sound repairs (25 Dec assignments QUEUE / ORDER-DELTA / AUTH-DELTA, attempt 1)

Assignments: `LUCY-SIMON-TERRABAT-SOUND-QUEUE-20261225`, `LUCY-SIMON-TERRABAT-SOUND-ORDER-DELTA-20261225`, `LUCY-SIMON-TERRABAT-SOUND-AUTH-DELTA-20261225` (all attempt 1, same successor pin). Implementation commit: `809ee3ed30b0af70562fd5dbf105751950988a9b` on `baby/sound-001`.

**Reproduced first (before fix):** both policy queues threw `TypeError: Cannot set properties of undefined (setting 'arrivalOrder')` after 4 safety mutes filled capacity 4 / reserve 1 and a normal noteOn was enqueued; explicit canonical arrivalOrder 10/20 produced Sound order `[last:0.8, first:0.3]` vs Connect `[first:0.3, last:0.8]`; host with `allowedCapabilities:[realtime.set_control]` + `allowedEffects:[sound_realtime]` succeeded at `setControl('master.gain',0.5)` (engine gain became 0.5), and `realtime.get_control` with control-only effect succeeded.

1. **Safety-full queue underflow (QUEUE):** normal admission now requires BOTH `activeNormalCount < normalCapacity` AND `freeTop > 0`. When either fails: `dropNew` refuses with structured `queue_full`; `dropOldest` evicts the oldest **normal** only if a normal victim exists, otherwise refuses structured `queue_full`; safety events are never sacrificed and `popFree()` is never called on an empty stack (defensive invariant returns `queue_full`). Counters remain exact (`overflowRejected`, `evictedOverflow`, `overflowDropped = rejected + evicted`), safety overflow transition/emergency all-notes-off intact, accounting identities hold. Regression tests cover both policies with all-safety-full, mixed full (reserve plus safety extras), safety admission evicting normal only, full-safety safety_overflow, drain/recovery, and invariants.
2. **Canonical arrivalOrder comparator (ORDER-DELTA):** comparator is now Connect `compareLiveEnvelopes` parity: offset → priority ascending → seq ascending → explicit `arrivalOrder` (signed safe integer) when BOTH events carry one → `id`; internal admission serial (`arrivalOrder`) remains only the overflow-age/eviction key, legacy deterministic tiebreak, and never a canonical ordering key. Tests cover Mummy's reverse-admitted repro (`first:0.3` before `last:0.8`; engine replay final `master.gain` 0.8 instead of 0.3), signed negative arrivalOrder, equal/missing arrivalOrder id fallback, reverse admission, overflow eviction still by internal admission serial, and legacy schema-absent ordering preserved. Interop check compares Sound emission order to Connect `compareLiveEnvelopes` on 5 tie pairs: 5/5 match at Connect committed blob `f11bde1` (also includes Terrabat witness pitchBend key drop; admission fixture still 100/100 at pinned `0ccf68a` expectations).
3. **Per-capability effect authorization (AUTH-DELTA):** `createRealtimeControlHost.requireCap` now looks up the canonical `REALTIME_CONTROL_MANIFEST` capability effect and requires `grants.allowedEffects.has(effect)` when `allowedEffects` is defined (SIMON runner semantics); capability/effect denial happens before any engine call or `actionsUsed` increment. Undefined `allowedEffects` keeps documented capability-only behaviour. Tests cover both Mummy repro directions (wrong effect denied, engine unchanged, 0 actions used), correct effect pairing, undefined allowedEffects, deny-before-mutation for panic/mute/patch/fxPatch/setControl, mixed per-effect host, and a real SIMON `check→plan→run` parity case (wrong effect denied with 0 executed/unmutated; matching effect ok and mutated).

**Verification at `809ee3e`:** `npm test` **465/465 pass** (6 new TerraBat tests + fixture vector `arrival-neg-ok` = 100 vectors); doctor ok (14 modules, 164 symbols, 0 issues); creative 5/5; bench Core LOC 9,806, Host 10,069, 0 runtime deps, realtimeEngineTooling gzip 42,481 B / brotli 36,575 B, realtimeWorkletTooling gzip 42,126 B / brotli 36,360 B, realtimeBrowserTooling gzip 6,658 B / brotli 5,535 B; interop `ok: true` against Connect committed blob `f11bde1` (99-case generated admission parity 0 mismatches, 100-vector fixture 0 mismatches, arrivalOrder parity 5/5, gate parity, browser producer→AudioWorklet); browser-realtime-check `ok: true` (120 controls; complex4 2 misses, simple8 0, UI 0 on coarse Date.now clock); browser-diagnostic-check `ok: true`; repro fixed output shows structured `queue_full` both policies, `[first:0.3,last:0.8]`, both wrong-effect host calls denied with effect messages. Evidence: `docs/evidence/simon-03-terrabat-connect-interop.json`, `simon-03-terrabat-bench.txt`, `simon-03-terrabat-browser-check.json`, `simon-03-terrabat-browser-diagnostic.json`, `simon-03-terrabat-repro-fixed.txt`.

Remaining limits unchanged: physical hardware latency unmeasured; browser Date.now 1 ms timing; schema-absent legacy Sound path separate; Connect current committed blob checked at `f11bde1` while the shared admission fixture remains pinned to `0ccf68a` (both agree on all 100 vectors); no new exports/deps/merge, no DSP changes.

## 10. Reproduction

```powershell
cd F:\Projects\simon-baby-sound
npm test
node dist/src/cli.js doctor
node dist/src/cli.js test examples/tests/creative_suite.json --seed 42
npm run bench
npm run build:realtime
node scripts/connect-sound-interop-check.mjs --emit-fixture=tests/fixtures/connect-live-envelope-v1.json
node scripts/browser-realtime-check.mjs --seconds=5 --uiLoad=true
node scripts/browser-diagnostic-check.mjs
node scripts/browser-realtime-soak.mjs --seconds=900 --voices=6 --uiLoad=true
```

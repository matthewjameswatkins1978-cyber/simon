# RECOMMENDATIONS — live performance contracts for Toolglass / SIMON-005+
(SIMON-GRAPHICS-005 · to Lucy / Antigravity)

## 1. Integration-ready contracts (small, tested, ready to lift)

1. **`session-engine`** — one shared engine, sessions × generations tagging,
   scoped `cancelAfter(t, {session, genBelow})`, hard node budget, honest
   counts. This is the host-side cancellation primitive Web Audio adapters
   implement with `stop(when)`/`cancelScheduledValues`.
2. **`live-set`** — transactional revision swaps at exact bar boundaries:
   submit(baseGen) → validate-all → scoped cancel → gen advance → scene ops →
   reschedule, all in one commit; fail-closed at submit AND commit; stale
   generations rejected; transport (pause/resume/seek/tempo) composes exactly;
   `tick(audioNow)`-driven, bit-replayable. The REPL-live performance kernel.
3. **`scene-store`** — add/replace/remove/clear validated fail-closed with
   `planOps` batch atomicity; commits ride along with audio swaps (cross-modal
   atomicity).
4. **`baseline-swap`** — the measured-against naive strategy; keep it as the
   regression comparison rig.

## 2. Design rules the measurements force

- **Boundaries are beats; generations are the edit order.** Tempo changes
  never move boundaries; every edit declares its base generation; stale edits
  are rejected loudly (this is the SIMON-REPL-001 direction made concrete).
- **Cancel narrowly.** Global stopAll destroys sounding audio and other
  sessions' futures (measured: 5 nodes killed vs 2 scoped cancellations for the
  same work). Cancellation scope = session × time × generation.
- **Validate twice, commit once.** Submit probes shapes early; the commit
  re-validates the actual boundary window and scene batch before anything
  changes. A bad revision must never disturb the live one — including
  cross-modally (a bad scene refuses the audio swap).
- **Seek loses the past, on purpose.** Beats between boundary and seek target
  are un-schedulable; count them as documented loss, not as bugs (the
  measured t1 gap [9,20] is exactly this).
- **Measure the comparison rig.** The baseline's first run never swapped
  (unreachable trigger). Negative results belong in evidence.

## 3. Integration notes for Antigravity

- The engine note carries exact rationals (`atBeat`, `duration`) plus converted
  seconds (`whenSeconds`, `durationSeconds`) — same dual contract as round 4,
  now with `{session, gen}` tags. `exhibit/lib/` adoption: `session-engine.ts`,
  `live-set.ts`, `scene-store.ts` replacing per-tick approximate swaps.
- Suggested wiring: `audio-gate` (gesture/mute) → `session-engine` (nodes) →
  `live-set` (revisions) → `scene-store` + `safe-dom` (presentation) →
  `shared-clock`/`av-sync` (visual frames from the same anchors).
- Bounded defaults: barBeats 4, marginBeats 1, lookahead 20–1000 ms, 64
  notes/tick-window, 4096 notes/session, 8192 engine nodes, 8 sessions.

## Open questions (carried over — board bridge still degraded at run time)

1. Note-intent shape at the engine boundary (confirm `hz, at, duration, gain`
   incl. rests) — unchanged from round 4.
2. Delivery format: JS + fake-clock tests for TS adaptation, or TS directly?
3. Tempo-map ownership: separate host map (this lane's assumption) vs
   `shared-clock.ts` internals.

## Human dogfood (audition — never machine-claimed)

1. Wire a real oscillator engine to `session-engine.scheduleNote` and listen to
   a live set: swap at a bar mid-phrase, pause/resume mid-note, seek, tempo
   change — the seams are audible decisions (cut vs crossfade).
2. Two embeds (two sessions) over one engine: swap one while the other plays.
3. Re-run `measurement/measure-live.html` on real hardware with audio output.

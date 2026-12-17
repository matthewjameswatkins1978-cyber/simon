# FINDINGS — research/graphics/round5 (SIMON-GRAPHICS-005)

Live creative performance: transactional revision swaps at bar boundaries,
scoped cancellation of already-scheduled audio, one shared engine with
independent sessions, validated visual add/replace/clear, stale-generation
rejection, and transport composition — measured against a deliberately simple
baseline. **[EXPERIMENT]** = measured here; **[ANALYSIS]** = reasoned from
evidence. Scheduling evidence only: nothing in this lane produced sound;
audition is human dogfood and is never claimed.

Direction note: the SIMON-REPL-001 document is **not present in any accessible
repo** (the mathematics lane hit the same absence in `world2.mjs` and said so).
The recovered direction — deterministic engines driven by ordered, replayable
inputs — is exactly what this round implements: revisions are ordered inputs,
the input log replays bit-identically, and stale generations are rejected by
explicit generation ordering.

## F1. Transactional swaps at bar boundaries are exactly-once and gap-free. [EXPERIMENT]

`live-set.js` commits a submitted revision atomically at the next bar boundary
(exact beats): validate everything (stream probe + scene dry-run), then scoped
cancel → generation advance → scene ops → reschedule in one commit. Differential
evidence: the incremental scheduler and an **independent naive oracle** (full
iteration over hand-derived generation ranges) produce the **identical event
multiset** — 12/12 events, `duplicateOrMissingDifferences: 0`
(`evidence/scenario-oracle.json`; the same differential runs as node tests).
In-browser, two live sessions over one engine ran 3 swaps with **0 duplicates
and no boundary gaps** (`evidence/measured-live.json`).

## F2. Already-scheduled audio cancellation must be scoped, and can be. [EXPERIMENT]

A swap cancels only (session × time-window × generation): the boundary beat
pre-scheduled by the old generation is cancelled and replaced by the new
generation — measured `scopedCancels: 2` over 3 swaps in-browser (the third
swap had no pre-scheduled boundary event to cancel). The engine's
`cancelAfter(t, {session, genBelow})` keeps sounding notes and other sessions
untouched (tests). [ANALYSIS] maps to Web Audio `AudioScheduledSourceNode.stop(when)`
/ `AudioParam.cancelScheduledValues` in the host adapter.

## F3. The simple baseline's damage is measurable: global stop kills sound. [EXPERIMENT]

Same boundary rule, naive commit (`stopAll()` + restart at the current
position): **5 of 16 nodes destroyed by the global stop** (including already
sounding ones), live coverage 11 vs 15 for the transactional session over the
same span, and 1 global stop vs 0. The baseline also loses the beats between
boundary and commit position (beat gaps at the swap) — masked in this run by
sparse scheduling at the boundary, visible as the lower live count.
**Negative result recorded honestly:** the first baseline run never swapped at
all (its trigger `pos >= cursorBeat` was unreachable — cursor tracks
`pos + lookahead`); the trigger bug was found by measurement, fixed, and is
itself evidence for "measure your comparison rig".

## F4. Stale generations are rejected cheaply and observably. [EXPERIMENT]

Submissions declare their base generation (REPL edit ordering). Old bases →
`STALE_GENERATION` (measured: `staleRequestOutcomes: ["STALE_GENERATION"]`;
counted and evented). Edits of the pending generation are accepted and
supersede it (counted). Commit-time failures (bad stream in the boundary
window, bad scene) reject the WHOLE swap — the live generation continues
untouched (tests, including the cross-modal case: a bad scene refuses the
audio swap too).

## F5. Swap cost is sub-millisecond; jitter is the driver's, not the swapper's. [EXPERIMENT]

Commit tick cost (validate + scoped cancel + reschedule + scene apply):
**≤ 0.6 ms** measured in-browser, sub-millisecond in node (asserted bound 50 ms
with the measured value printed). Tick jitter over 7 s of live swapping: max
40 ms, p95 32 ms (25 ms driver on a real audio clock) — swap machinery adds no
visible jitter beyond the driver cadence. Swap *musical* latency is the
declared margin (1 bar lookahead): submit-to-boundary is deterministic beats,
not wall time.

## F6. Transport composition is exact and replayable. [EXPERIMENT]

Pending boundaries are BEATS: tempo changes never move them (test: boundary 4
still commits at beat 4, landing at the new tempo's time). Pause freezes the
position and survives pending swaps (test). Seek past a boundary commits the
swap at the seek; beats between are **documented loss** (musically necessary —
you cannot schedule the past; asserted as [0,1,2,3,6,7] in the test and visible
as the t1 beat-gap [9,20] after the measured seek). The full scripted run
(swaps + stale + pause/resume + tempo + seek + two sessions) replays
**bit-identically** (`evidence/live-trace.json`, `deterministicReplay: true`).

## F7. Visual scene ops are transactional with audio — or nothing happens. [EXPERIMENT]

`scene-store.js` add/replace/remove/clear validated fail-closed (round-2 SVG
policy): a refused op leaves the store byte-identical; `planOps` dry-runs a
whole batch and commits all-or-nothing. At a swap, scene ops commit in the
same tick as the audio generation advance; a bad scene refuses the entire
revision (audio included — the cross-modal atomicity test).

## Limitations (honest)

- **No audition**: scheduling-side evidence only; audible swap seams (sounding
  notes cut by pause/seek; crossfade needs per-node `stop(when)` in the host).
- **Headless environment**: real audio clock but null sink; jitter/latency
  figures are this machine's, methodology is the deliverable.
- **Boundary loss under sparse ticks** (F3): the baseline comparison's beat-gap
  detector needs the boundary beat to be pre-scheduled to show its worst case;
  the killed-node count is the robust metric here.
- **One pending revision per session** (supersede, counted): no revision queue
  or branching; submit-probe validates shapes only (commit validates windows).
- **Engine granularity**: `stopAll`/`cancelAfter`/`stopSession`; per-node
  envelopes and crossfades stay host-side (documented seam, same as round 4).

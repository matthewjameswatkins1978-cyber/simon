# POST-AV-001 · Phase 1 desk · Windows beta 0.4

The operator uses the existing host port. Bucket search filters the prepared assets and the 30 existing Baby Graphics recipes locally. Only a Take commits visual changes. Store, recall and clear operate on four bounded look snapshots. Each captures the private A/B mix, asset references, overlay opacity and graphics settings. Source transport, audio selection, current animation position and safety state remain independent. Show restore validates all referenced media and slots before replacing the desk. Legacy settings without slots or sensitivity retain their previous cycle mode.

Music morph integrates measured energy once per Connect time delta with no second scheduler. The current, queued and private settings have independent phase offsets. Response scales the deformation from the measured frequency bands. The underlying grid stays at 120 BPM. A user-selected full track is session-only and shared between desk and Visualiser. No native audio change or additional playback service.

## Verification on 26 December 2026

Run the following in sequence from the repository root with Playwright available and the extracted Windows host path as the argument.

- node post/desk.test.cjs PATH_TO_POST_EXE exercises local music, private editing, cue isolation, operator reload, keyboard recall, saving, clearing and restoring slots and older shows.
- node post/cue.test.cjs PATH_TO_POST_EXE checks stopped and running takes, updating an armed cue, freeze and blackout.
- node post/materials.test.cjs PATH_TO_POST_EXE checks real import, private changes after arm, movie selection, overlays and restore.
- node post/viz.test.cjs PATH_TO_POST_EXE checks frequency response and the dedicated view.
- node post/runtime.test.cjs PATH_TO_POST_EXE 2 exercises separate output, operator loss and recovery, two five-second offline intervals and safety controls.

Extracted build in Chrome 159.0.8154.113 passed desk and runtime checks. At 14.72 seconds the runtime test recorded 354 submitted frames, zero missed slots, 50 ms p95 interval and zero worklet gaps. Media testing under overlapping load recorded three worklet discontinuities. The isolated media rerun recorded one 128-frame discontinuity at audio frame 640 during scheduled preroll. The visualiser test also reported one gap. Audible consequences and physical device xruns are unknown. Preserve these counters and investigate before performance qualification. No interactive launcher, WPE, Pi or live hardware qualification claimed.


# POST Beta 13 · Acceptance review

Perform · MIDI Learn, gestures and The Score
  Start playback and open PERFORM. Click MIDI, select the KeyStep,
  choose a destination and press Learn. Move a wheel, strip or knob
  that sends CC or pitch bend. Check the channel and press Confirm.
  Move through the current value to pick it up. Set endpoints in
  percent before Confirm. Swap them for inverted control. Keep the
  live value inside the range for pickup. To layer controls, learn the
  same wheel again for another destination. Each target has one source.
  Save map writes a .postmap. Load map binds it to the selected input.
  Note playing and chord entry still use the Groovebox Notes view.

  Draw on one of four XY paths. Drawing replaces that slot privately.
  Choose two different controls or set one axis to Off. Play path
  launches on the beat and repeats over 1 to 32 beats. Reverse changes
  direction and Flip X mirrors the movement. Both keep the raw points.
  Ink targets need live Ink. Stop moves leaves the music running.
  Manual control of a playing path's destination releases the path.

  Record captures live A/B mix, beat push, tape mix, Ink motion and
  morph changes and performance pad hits. Play a path during capture
  to print its movements. Press Marker to start a section, then Finish.
  Choose Whole score or a section, optionally Loop, then Play score.
  Replay uses today's sounds and visuals. Use Tape for rendered AV.
  Score excludes raw keyboard streams, media, pattern and scene edits.
  Capture ends at 20 minutes, 4096 beats or 120000 events, whichever
  comes first. Swap take exchanges the current and previous score.
  To path copies the selected range into an empty slot using its X/Y
  assignments with up to 4096 points. Select the loop length to retime it.
  Save score + paths keeps the take and four paths in a .postscore.
  Replace loads both while moves are idle. Save before replacing.
  Keep maps and scores alongside your show as separate files.

## What to try at the desk

1. Play Pulse and record a tape. Turn the tape mix fully towards Tape. Lower Track to zero on a blank groove and apply it. Grab bar should now hear the tape alone. The backing remains the tempo reference.
2. In a drum pattern, route Zoom to Kick, set Release to one beat and queue the groove. Compare Direct. Change the other three lanes independently. Listen for uninterrupted playback when opening Private cue.
3. Choose a two-bar launch boundary. Queue a different tape. Press Blackout before the switch. Restore the picture and check that the old slot remains selected. Repeat with Mute. Confirm the other output remains active.
4. Load a saved bank while playing. Use Tape Cancel during preparation or before the launch. The original bank should remain. After a transition starts it is live. Blackout and mute still act independently.

## Scope and evidence

This review uses Lucy's POST-SPEC-001 revision 1.0, sections 3, 7–9, and POST-AV-001 revision 1.1, especially sections 5–8 and 13–14. The later brief sets the VJ-first sequence. Beta 12 keeps the existing Connect clock and SIMON/Baby interfaces. The table distinguishes working paths from remaining proof. A row is not a release sign-off.

| Test area | Current implementation | Remaining work or evidence |
| --- | --- | --- |
| T01 Shared instrument | Desk, terminal and groove views share the running host. Audience output uses Program. | Expose the same live generation across every surface, including tape-only edits. |
| T02 Terminal | Local SIMON worker and cancellation, terminal harness and authoring tests. | Repeat the original example suite and verify external handover during a long performance. |
| T03 Materials | Local stills, bounded film clips, WAVs, sampler files and show relinking. | General MIDI file and gesture ingestion, non-destructive duplication and unified resource accounting. |
| T04 Desk | Private and live views, cue snapshots, cut, blend and tape launch. Beta 12 excludes tape, freeze and blackout from the shared private-preview shortcut. | Measure late take behaviour and exercise gated film notes on hardware. |
| T05 Clock | Whole BPM, Auto, Tap, manual, swung sixteenths, beat and bar cues. | Explicit downbeat correction, odd meters, triplets and sample-boundary comparison. |
| T06 Controls | Virtual Hand, keyboard, confirmed CC and bend mappings, range, pickup and map recall. | Physical KeyStep, reconnect and echo tests. This is also an original Milestone B requirement. |
| T07 Music | Drums, bass, chord roll, sample slices, multiple groove and tape slots. | Count-in, per-step parameter locks, unified project restore, hardware note pairing and panic tests. |
| T08 Gestures | Four raw XY paths, dual routing, length, reverse, mirror and Score extraction. | Test physical takeover and long-session timing on stage. |
| T09 Collaboration | Local commands and Windows planning include performance state and scoped playback commands. | Demonstrate a scoped external peer, revocation, refusal of stale edits and independent playback. |
| T10 Collage | Bucket and private looks. | Reproducible candidates, locked properties and an inspectable difference before Take. |
| T11 Score | Opt-in controls and pad capture, marked sections, loop, previous take and file recall. | Complete event journal, deterministic replay and checkpoint restore. Tape recordings do not preserve command history. |
| T12 Safety | Stop, independent mute and blackout, cue cancellation and pre-launch tape disarm. | Venue limiter and flash policy, disconnect rehearsal, maximum-load and physical output checks. |
| T13 Offline | Standalone web player and local Windows host. | Installation fallback and supervised handback. |
| T14 Room | Local analysis of selected music. | Consent, monitoring separation and push-to-talk privacy tests before adding room capture. |
| T15 Measurements | Browser meter, frame statistics and short automated runs. Historical First Jam results belong to their original build. | New 20-minute combined jam and one-hour offline trial, physical latency, dropped frames, memory, thermal and device xrun measurements. |
| T16 Publication | Versioned local beta and file manifest. | Restricted runtime export, permission isolation and reader footprint checks. |

## Regression entry points

Run `score.test.cjs` against the web build and Windows test host. The keyboard fixture injects MIDI messages. Run `assistant.test.cjs` on Windows to check scope boundaries.

Run from the repository root. Browser tests take the extracted POST.exe path. The Windows build is required for host telemetry.

- node post/program-tape.test.cjs PATH_TO_POST_EXE checks the post-tape signal, motion setting and cue disarm.
- node post/live-files.test.cjs PATH_TO_POST_EXE exercises live transfers, Chain, interruption and corrupted files.
- node post/bank-phase.test.mjs and node post/tape-phase.test.mjs check synthetic audio and picture positions.
- node post/continuous.test.cjs PATH_TO_POST_EXE exercises ongoing playback across view and cue changes.
- node post/performance.test.cjs PATH_TO_POST_EXE checks master audio, recording, launch isolation and reload.

## Recommended next gate

Rehearse one full set on the stage computer. Record operator observations alongside the host metrics. In particular check downbeat alignment, panic and reconnect behaviour with the actual KeyStep, and private versus audience output on the second display. Keep the previous build available. The next control work should start with one learnable physical control with pickup and safe cancellation.

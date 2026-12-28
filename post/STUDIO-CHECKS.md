# Studio acceptance notes

Beta 28 adds score-cue.test.cjs for captured pattern changes, Film A division, Seq A direction, transposition, editor isolation, recorded cue display, replay and Perform lock. Use the executable or offline HTML as the first argument.

Beta 27 adds tracker.test.cjs for the vertical editor, playheads, lane rules, clipboard, undo and lock. templates.test.cjs includes Seven / Sixteen. The timed Beta 21 comparison baseline passed 1,800 seconds with 100 moves, 50 patch edits, 20 workspace switches, a tape round trip, 8 missed picture slots and no audio gaps. Other automated work shared this machine.

Beta 26 includes favourites.test.mjs for the 65 linked parameters and favourites.test.cjs for linking, removing, reading from either editor, undo, Perform lock and switching workspaces. Run the browser test with the offline HTML or the Windows executable. No hardware is required.

Beta 25 tests the desk in desk-layout.test.cjs at 1366 × 768. It checks focus and return, resizing and cancelling with Escape, Alt bypass, snap guides, rack drag and keyboard moves, locked positions, workspace mode recall and Ctrl + K. The geometry tests also cover narrow and 1920-wide racks. The invisible native check tests a monitor to the left of the primary and recovery after removing it with synthetic rectangles. Physical display switching and hot unplug require a hardware check.

Beta 24.1 adds startup diagnostics. Run node post/startup-recovery.test.cjs against the desktop executable. The test forces duplicate frames during decode, checks recovery and verifies the persistent fault reaches Debug. A single native Beta 24 launch reported Unavailable under concurrent test load. The next native run passed. The original cause remains unconfirmed.

The last Beta 24 Luna rehearsal passed 25 checks with 24 real API requests. Stop stayed local. The session estimate was USD 0.036. Separate earlier runs exposed inconsistent workspace selection, tab edits, normal replacement, delay slot choice and compressor control. The operator guide now describes those commands and the runtime supplies explicit indexes. Treat each model reply as a proposal until checked against state. The MIDI test uses a generated note, not a physical key.

Beta 24 includes panel stack tests and an optional metered rehearsal. The ordinary desktop and test builds never use a real key for --test-host. In a separate output folder, build with dotnet publish post/desktop/POST.csproj -c Release -p:DefineConstants=LUNA_REHEARSAL -o ../work/luna-check. In a shell with POST_LUNA_REHEARSAL set to 1 and Playwright installed, run node post/luna-rehearsal.cjs ../work/luna-check/POST.exe. The rehearsal build accepts only --test-host and uses real API credits. It uses a disposable browser context and in-memory views. Keep it out of release packages. Results can vary. Review the actual replies as well as the checks, especially for explanations and empty tape slots.

Run node post/docking.test.cjs with either the packaged executable or the offline HTML path to verify tabs, held MIDI chord, split, lock, restore and undo. The pure layout tests also cover imported tab metadata.

Beta 22 adds the two-point grade and shared pulse. The colour tests cover paired angles, bypass, set reload, scene recall, pulse subdivisions and trigger detection. The film tests cover gate overlap at a bar boundary and velocity-weighted layers. The four-pass sequencer tests check five directions and conditional steps. Run node post/colour.test.cjs with the offline HTML or packaged executable as the first argument.

Beta 18 development checkpoint. The worklet test renders six drum channels and the independent bass in the same blocks and checks A1 at 55 Hz and A2 at 110 Hz, high resonance and stop. Simulated KeyStep input, piano-roll placement, kit selection, sample slices and per-part mute have browser coverage. The additional --verify-window check uses an invisible WebView2 window with temporary profile and simulated layout persistence. It verifies fullscreen geometry, restoring the window, playback, private graphics, navigation refusal and the projector canvas. The automated desktop tests start the packaged HTTP host with Chrome in headless mode. They do not operate a physical controller or projector.

| ID | Current evidence and remaining checks |
|---|---|
| A01 | Start plays Transit and Solar tide. Cold preparation precedes Start. Two-second hardware target unqualified. |
| A02 | Step editing and normal route equivalence tested. Optical and audio timing measurement remains. |
| A03 | Replacement and unplug tested with Orbit, Wave and synthetic gesture values. |
| A04 | Add, Off, link bypass, restore and saved muted links exercised. |
| A05 | seven-sixteen.test.mjs checks 112 steps with 56 kicks, 28 ordered bass strikes, 14 zoom accents and 14 film slice changes. Muting the instrument levels and changing pitch preserves picture timing. |
| A06 | Drag, group, lock, Perform lock and Panic exercised. Held hardware chord during resize pending. |
| A07 | Shared workspaces and layout reload tested. Test host ignores the real profile, uses in-memory storage and clears browser storage before reload. Cold Windows restart pending. |
| A08 | Queue, cancel, invalid sources, request replay, conflicting IDs and quantised scene timing tested. Graph has fixed source and destination roles. |
| A09 | Valid show reload, damaged expression data during playback and while stopped, template swap, Score scene replay and silent startup tested. Full show open requires stopped transport. |
| A10 | Simulated MIDI notes, macro CC pickup and all-notes release exercised. Physical disconnect and reconnect pending. |
| A11 | Projector and tape use program canvas. Simultaneous physical display and capture rehearsal pending. |
| A12 | Commands expose patch and panel operations, trace, lock and undo. The in-browser assistant adapter test checks preview-only refusal, full-control replacement, inspector readback, lock refusal, undo and colour control. Real provider and venue qualification remain. |

Use node post/rehearsal.cjs with the path to the snapshot's jam-server.mjs for a timed run. Match the server harness in both trees. It uses a new loopback port, a temporary headless profile, one-bar tape round trip, 100 visible panel moves, 50 audio-to-picture routing changes and 20 workspace switches. POST_REHEARSAL_SECONDS defaults to 1800. Short runs only qualify the harness.

The 30-minute matched stress gate and venue tests are outstanding. Preserve the original show and media. To return to Beta 15, use the previous package or Git revision 07c12b3 and its original show. Avoid opening Beta 16 routes with older builds.

Run the routing tests from repository root with node post/performance-routing.test.mjs and node post/patch.test.mjs. The Studio and Resonator browser scripts take the packaged executable or offline HTML as their first argument. The walkthrough script takes offline HTML, a fresh capture directory and a destination show JSON.

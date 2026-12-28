# Studio acceptance notes

Beta 22 adds the two-point grade and shared pulse. The colour tests cover paired angles, bypass, set reload, scene recall, pulse subdivisions and trigger detection. The film tests cover gate overlap at a bar boundary and velocity-weighted layers. The four-pass sequencer tests check five directions and conditional steps. Run node post/colour.test.cjs with the offline HTML or packaged executable as the first argument.

Beta 18 development checkpoint. The worklet test renders six drum channels and the independent bass in the same blocks and checks A1 at 55 Hz and A2 at 110 Hz, high resonance and stop. Simulated KeyStep input, piano-roll placement, kit selection, sample slices and per-part mute have browser coverage. The additional --verify-window check uses an invisible WebView2 window with temporary profile and simulated layout persistence. It verifies fullscreen geometry, restoring the window, playback, private graphics, navigation refusal and the projector canvas. The automated desktop tests start the packaged HTTP host with Chrome in headless mode. They do not operate a physical controller or projector.

| ID | Current evidence and remaining checks |
|---|---|
| A01 | Start plays Transit and Solar tide. Cold preparation precedes Start. Two-second hardware target unqualified. |
| A02 | Step editing and normal route equivalence tested. Optical and audio timing measurement remains. |
| A03 | Replacement and unplug tested with Orbit, Wave and synthetic gesture values. |
| A04 | Add, Off, link bypass, restore and saved muted links exercised. |
| A05 | Seven-step pitch against sixteen steps, fan-out and independent expression tests. Full multi-output event count pending. |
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

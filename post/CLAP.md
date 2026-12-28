# CLAP hosting plan for POST on Windows

Status — planned. Beta 20 runs built-in DSP. It does not load native plug-ins.

## First playable milestone

Offer one stereo effect in a shared FX slot. Route two sound modules into it with the existing sends. Expose its wet return, bypass, latency, activity and editable parameters through the mixer, connection map and operator interface. Keep the built-in processors available when a set moves to the offline browser edition.

## Audio boundary

Start with the official [CLAP headers and extension contracts](https://github.com/free-audio/clap). Keep the plug-in in a separate Windows x64 helper. Scan explicitly chosen folders in a disposable process with timeouts, stable plug-in IDs, named failures and a rescan option. Loading a plug-in executes native code. Keep the WebView separate from plug-in binaries and filesystem paths.

Prototype the native real-time audio path first. POST currently runs its mixer in Web Audio. Prove the cost and latency of transferring blocks before committing to a bridge. Never block an audio callback on a window, file, allocation or IPC reply. Compare a bounded stereo block queue with moving the mix engine into a native host. Use the same sample rate and frame clock throughout. Account for queue delay and plug-in latency when aligning dry and wet paths. If the worker stalls, fade just its return and keep the dry mix and projector moving.

## Build order

1. Validate discovery, lifecycle, audio ports, transport and steady-state processing with a known unity-gain test effect. Null-test the aligned dry and processed paths.
2. Make parameters discoverable by stable ID, support gestures and MIDI Learn, preserve opaque state in sets and keep the last working state when a plug-in is missing.
3. Add an optional native editor window, tails, bypass ramps, restart handling and crash recovery. Check the main window stays full screen and the projector remains clean.
4. Add a CLAP instrument as a mixer source with note input, velocity, polyphony and sample-accurate scheduling. Test KeyStep chords and note-off on stop, mute, disconnect and set changes.
5. Qualify under load with all three returns, tape overdubs, scene changes and Juice active. Record audio gaps, CPU, measured round-trip latency and recovery time over a 30-minute performance.

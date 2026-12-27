# POST / Resonator — playable interface experiment

**Working title, not a final product name.** A single-instrument MIDI-capable synth front end for the **new SIMON 0.2 integration**, not the older POST Studio snapshot.

## Run locally

1. Extract this whole folder (keep `vendor/` beside `index.html`).
2. On Windows, double-click `START-WINDOWS.bat` (Python 3 required). On Linux, run `./START-LINUX.sh` or `python3 serve.py`.
3. Open the printed localhost URL in Chrome or Edge if the launcher does not open it. Do not open index.html directly: AudioWorklet needs a trustworthy origin and module serving.
4. Enable audio. Use A W S E D F T G Y H U J K, touch/click the keys, or connect a MIDI keyboard through Web MIDI. Start at a low output level.
5. Try analogue, FM, wavetable, noise, organ, piano, EP or drums. Select Sample / Grain to import your own audio, choose a root MIDI note, then enable the granular bus. Freeze holds its captured history. The processor is a bus effect, not an independent sample-grain engine yet.
6. All notes off is the panic control; Escape also panics. Mute is separate. Switch audio off when finished.

No cloud AI, recordings, paid dependencies, remote services or downloaded music. Server binds to loopback only. Sample decoding is local and limited to 24 MiB / 30 s, downmixed to mono. Imported samples and edits live in memory; they disappear when audio is closed. The preview deliberately does not write files or save presets.

## What is real

The vendored **12 original TypeScript source blobs** come from Matthew's Simon repository, main commit `409b85a7eba3eb447da95fe0a7d2d4fc23cb2458` (26 Dec 2026), checked against the GitHub blob SHA-1s in `vendor/source-manifest.json`. Browser JS was generated using Node 24's TypeScript transform. The UI invokes the actual integrated Baby Sound BrowserRealtimeHost and AudioWorklet, mints MIDI envelopes using Baby Connect's canonical helper, and discovers typed control paths from the engine after audio starts. The initial UI uses a generated static descriptor snapshot. It has no replacement DSP engine or second running audio clock.

- 13 real-time instrument patches; the 48 offline presets are a separate API, not falsely presented as 48 equivalent live patches.
- Eight direct performance controls, oscillator and filter/ADSR editing, drawbars, local sample import, granular enable/freeze/position/size/density/pitch/spread/mix, chorus/delay/reverb/dynamics and searchable control catalogue.
- MIDI note, CC, bend and pressure messages use Connect envelopes; MIDI program changes use the Sound mapping. Default Sound CC mapping: 1 modulation, 7 gain, 11 expression, 64 sustain, 74 cutoff, 120 panic, 123 all notes off.
- Output meter and history are real engine telemetry. Envelope/filter shape and grain dots are parameter visualisations, not an oscilloscope, analyzer or measurement of individual grains. Sample waveform shows the imported buffer.
- Single instance, eight-voice configuration. No stage-readiness, physical latency, full per-note MPE, stereo sampler, mic record, Post graph binding or DAW plugin claim.

## Qualification

`node test-engine.mjs` (Node 24 or compatible ESM Node) exercises the actual worklet processor using a deterministic simulated AudioContext/AudioWorkletNode, and uses the actual browser host API and canonical Connect envelope. It verified discovered controls, audible nonzero finite DSP samples, note release, nine patch families/variants, imported sample playback, granular path and freeze, polyphonic notes, panic and host close. Read `ENGINE-TEST.txt`. No physical audio hardware or browser was exercised; local Chromium's launcher was installed but its executable missing. Front-end syntax and HTML ID uniqueness were checked. The supplied browser UI requires a real browser smoke test, Web MIDI permission and controller validation.

The complete architecture / implementation handoff is in `POST-Resonator-Implementation-Brief.md`. No repository changes were made.

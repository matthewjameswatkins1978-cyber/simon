# POST-AV-001 and POST-RT-001 · Windows 0.5

## Playback and control

The current film is a view of cached 24 fps frames. The private clip descriptor belongs to work, the armed copy to the pending cue and the committed copy to live. Each stores equal divisions, chosen slice, mode and speed. Bounds use integer partitions with an exclusive end so every cached frame belongs to exactly one slice. Legacy looks use the whole film. Short films disable any partition that would generate an empty slice. The current beat comes from Connect. A slice can bounce, loop, or reset on beat or bar boundaries. A take promotes the already-running private position. It does not implicitly retrigger or change music. The transport remains at 120 BPM. Audio tempo tracking, shot detection and motion cuts are outside this increment.

The local port exposes clip, quantize, punch and hand, alongside existing arm, cut and updateCue. One grid applies to the next queued take. Changing it while armed is refused. Alternative grids are one beat or one, two or four bars. The temporary A override reads the current transport position when pressed and releases to the then-current underlying frame. Stop, operator loss, blackout, freeze, seek and a new take clear it. Hand sends relative changes through the existing mix and graphics control paths into Connect ParamRegistry. It can move mix and motion together. The virtual controls are not a physical MIDI profile or a completed mapping/learn subsystem. No SIMON or Baby source changed.

## Audio evidence

The earlier Windows 0.4 application reported a frame-counter gap in three of four matched short tests, each at frame 640. At 48 kHz this precedes the initial 50 ms scheduled loop start. The new observer requires 2048 contiguous startup frames before the first source can be connected. A discontinuity resets that run, retains the startup counts and leaves the original playback gap counter intact. A 1.5 second timeout refuses startup. Stop invalidates an outstanding start. The main gain feeds the destination directly. The observer does not supply program audio.

The development comparison used Chrome 159 on Windows with separate AudioContexts, two runs per latency hint in interactive, balanced, balanced, interactive order. All four initial warmup comparisons reported zero playback gaps. All four final combined runs also reported zero playback gaps and zero fully silent blocks in the sampled worklet reports. These runs exercised output, A/B, film slicing, the virtual Hand, stop, restart and operator reload. Three visual slots were missed in the first combined run. The other three runs reported zero missed slots. Both hints reported 10 ms base and 40 ms output latency in this environment. Keep the original default hint.

A separate 0.5 materials run counted one repeated block and one missing block of 128 frames. Their relationship to sample continuity is unresolved. The extracted package rerun reported zero of each through its 3375-block report. The isolated fixture test compared 576000 samples from the first channel of the browser's observer input against the actual decoded Pulse source and scheduled lead-in while importing film and reloading the operator. Maximum difference was zero. The counter event did not recur in that run. This test instruments a test-only worklet in memory. The packaged observer retains no PCM. No physical loopback, DAC xrun, latency distribution, Pi, WPE, device or extended performance qualification follows from these observations.

## Reproduction

Run from the repository root with Playwright available. Run tests sequentially. Supply the extracted Windows POST.exe path in place of HOST. The executable serves embedded assets in test mode and the driver launches Chrome. The complete double-click lifecycle remains unverified.

- node post/meter.test.cjs
- node post/film.test.mjs
- node post/continuity.test.cjs
- node post/audio-load.test.cjs HOST interactive balanced balanced interactive
- node post/rhythm.test.cjs HOST
- node post/materials.test.cjs HOST
- node post/cue.test.cjs HOST
- node post/desk.test.cjs HOST
- node post/viz.test.cjs HOST
- node post/runtime.test.cjs HOST 2


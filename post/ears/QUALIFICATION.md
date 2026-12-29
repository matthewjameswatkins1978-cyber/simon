# POST Ears 0.1 — qualification, 29 December 2026

Local Node v24.24.0: `node --test post/ears/ears.test.mjs` passed all 13 tests, 0 failures. Covers silence, stereo anti-phase, tonal pitch class, stereo balance, input validation, impulse/tonal discrimination, chunk invariance and 6 mixed synthetic fixtures. Each fixture is original procedural diagnostic audio (not an actual band recording). The tests took ~2.64 s on the execution host on the latest run.

Additional direct run using default 48 kHz, 4096-frame window and 1024-frame hop, 12 seconds per fixture, 559 output frames each:

| Fixture | Nominal BPM | Median non-null estimate | Onsets | Final heuristic strength | Processing ms* |
|---|---:|---:|---:|---:|---:|
| Rock | 120 | 122 | 26 | 0.428 | 1376 |
| Swing | 144 | none | 31 | 0.348 | 1264 |
| Electronic | 128 | 128 | 26 | 0.730 | 1165 |
| Ambient | 72 | 72 | 14 | 0.868 | 1181 |
| Funk-7 | 110 | 108 | 42 | 0.426 | 1146 |
| Acoustic | 90 | 91 | 17 | 0.716 | 1158 |

*Wall-clock duration including generation and analysis, not audio-to-screen latency or Raspberry Pi performance. Swing's lack of lock is an explicit limitation, not a passed tempo-accuracy test. The 24 kHz automated test variants check broad feature behavior, not precise genre BPM.

Browser launch was attempted, but the Chromium wrapper referenced a missing binary. No browser, microphone, actual recordings, Pi, POST integration, or full SIMON regression run has been qualified. Before integration: test file/microphone lifecycle and seek/reset in the browser, create a full-mix listening corpus from authorized real recordings (rock, jazz, funk, ambient, classical, electronic, live acoustic and speech/noise); annotate pulse and transitions independently; measure latency/CPU under the POST visual load. No show-clock changes based on this estimator.

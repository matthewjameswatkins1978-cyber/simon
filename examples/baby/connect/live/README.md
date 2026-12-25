# Baby Connect — Live Instrument examples

Runnable demonstrations for `SIMON-CONNECT-LIVE-001`. Everything here is
virtual/fixture or localhost UDP unless explicitly labelled otherwise; no
physical hardware is required or claimed.

## Files

- `vertical-slice.mjs` — the complete live vertical slice: a clearly labelled
  virtual MIDI controller sends raw MIDI 1.0 bytes, Connect parses/maps them on
  the shared clock, Baby Sound produces a score + SMF MIDI + rendered WAV, Baby
  Graphics evaluates a beat keyframe and renders a Bauhaus SVG driven by the
  controller, and a semantic lighting fixture receives a coherent DMX frame.
- `measure.mjs` — measured evidence harness: virtual MIDI loopback
  latency/jitter, shared-clock scheduling lateness, drift estimator accuracy,
  localhost UDP OSC round-trip, vertical-slice timing, heap snapshot, and
  failure/recovery counters.
- `out/` — generated demo artifacts (`vertical-slice.mid`, `.svg`, optional
  `.wav`).
- `evidence/` — measured JSON (`measurements.json`, `vertical-slice-result.json`).

## Run

```powershell
cd F:\Projects\simon-baby-connect
npm run build
node examples/baby/connect/live/vertical-slice.mjs --wav
node examples/baby/connect/live/measure.mjs
```

See `docs/SIMON-CONNECT-LIVE-001.md` for the full architecture, capability
matrix, real-vs-simulated distinctions, measurements, provenance and
limitations.

# SIMON-CREATIVE-001A — Targeted acceptance review

Disposition: FAIL — two narrowly scoped residual defects; return CREATIVE-001B.
Implementation 8b66f2ce1ab1b98b23be954a1397a1b7237682ad; receipt 8d0d91868fb15a1c182df8b14fb20420547d4f6e. GitHub comparison verified two commits ahead of review 97b6e7fc24dc14b4d65d8fee3ed5fe93db709052, no divergent changes.

## Accepted evidence
F01: fresh pinned-source Node 24 test: 9 binary SHA-256 cases, including nonzero byte offsets, padding boundaries and 192044 bytes, equal node:crypto. Original WAV hash counterexample now matches raw binary digest. Accept F01. F02 original 1/5/20/440 Hz sine counterexamples pass, peak 1 and RMS error below 7.4e-14. Normal PD(.25) and FM(index2.5,ratio2) at 1/5/20/440Hz are stable; independent 16384-frame spectral measurements reproduce FM naive -13.41dB, ADAA -24.04dB, oversample -56.10dB and PD -31.29/-46.82/-59.59dB. F03 NaN limit regressions now refuse INVALID_CONFIG; capability preflight source inspected. Inherit builder's 234 tests, artifact hash checks and bundle results, not independently rerun. No human audition or real-time claim.

## F04 — Sine LUT admission mismatch (blocking)
In renderAudioEvents, nonSineWaves filters sine from LUT estimate, but subsequent LUT construction iterates ALL normalized events. Fresh exact-source repro:
```js
renderAudioEvents(
 {mode:"adaa2-lut",tuning:"12-edo",sampleRate:48000,totalFrames:4800,tableSize:65536},
 [{track:"t",wave:{kind:"sine"},freq:440,startFrame:0,endFrame:4800}],
 {maxWorkBytes:100000}
)
```
Accepted, estimatedWorkBytes=86796, lutBytes=1048576 alone (before temporary build arrays). It exceeds the hard working-byte budget by more than 10x in retained LUT allocation alone. The sine branch needs no LUT; route directly to the analytic oscillator, or accurately include all LUT allocation in admission. Prefer no unnecessary sine LUT. Align budget with actual typed-array life cycle (including FIR coefficients, scratch, retained LUTs), and cover sine-only and mixed-wave scores at maximum tableSize and exact budget boundaries. No full-heap guarantee required.

## F05 — Fixed three-point fallback not valid across admitted FM domain (blocking)
The low-d branch averages three point samples based only on d <= 16/K, not waveform bandwidth. This is not generally a sufficiently accurate triangular convolution. Fresh pinned-source probe: K=4096, sr=48000, wave FM(index=32,ratio=32), 1024 frames, reference independent 512-point midpoint integration over normalized triangular kernel around (n-1)*d, weights (1-|u|)/256 for u=(k+.5)/256-1. RMS deviations: 20 Hz .01607; 100 Hz .44646; 180 Hz .36808; 190 Hz .0000207 (Hermite branch). The abrupt accuracy discontinuity is not a benign low-frequency approximation. Current tests use mild FM and PD only. Choose stable waveform-aware integration or use Hermite where error is controlled, with an explicit supported domain (including table resolution), bounded work, and documented error tolerance. Test worst-case admitted params, boundary frequencies bracketing switch, PD extremes, low and near-Nyquist cases, and previous spectral probes; compare to independently integrated reference rather than raw waveform where filtering is intended. Reject configurations that cannot meet declared numerical contract instead of pretending the approximation qualifies. No subjective audio claims.

## Next action
Fast-forward and repair only F04/F05; preserve F01 and existing resource admission fixes. Keep zero dependencies, optional host boundary, existing core budget, main/research worktrees untouched. Focused counterexamples plus full regression/doctor/creative suite/bench/R3 strict on final SHA. R5 reference only. Regenerate artifacts if bytes change, verify hashes with independent crypto. Stop at targeted acceptance before CREATIVE-002. Human audition and live AI eval remain pending.

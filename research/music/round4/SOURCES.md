# SOURCES — SIMON-MUSIC-004 (Round 4)

Licence discipline: original research code only; no external implementation,
sample, sound asset, or GPL/AGPL code was copied. This lane reuses its own prior
MIT-compatible research helpers (Round 2 rational/tuning, Round 3 pattern/music
combinators, all in this repository) and read project docs only.

| Source | Mechanism used / read | Provenance / licence note |
|---|---|---|
| This lane, Round 1–3 (`research/music/`, `round2/prototypes/segments.mjs`, `round3/prototypes/core.mjs`, `round3/prototypes/music3.mjs`) | Exact rationals, explicit EDO/just tunings, metric accents, phrase contours, scale chords/progressions, compact L1 voice-leading baseline | Original research code in this repository; reused unchanged via imports (Round 4 writes only under `research/music/round4/`). |
| SIMON-REPL-001 (`F:\Projects\simon`, branch `repl/transactional-sessions`, commit `8b5d98403070ab68aa51ed5e1008ec25471f3542`) — `docs/SIMON-REPL-ARCHITECTURE.md`, `docs/SIMON-REPL-001-RECEIPT.md`, `src/repl/*` inspected read-only | Transactional commit validation, stale revision rejection, undo/redo without replaying host effects, divergent redo truncation, bounded session limits, `musical_pattern` presentation tag/tuning contract | Project docs/code (MIT-bound Simon); read-only, no edits/merges. Docs SHA-256 at read: architecture `B7961B83…F5316E`, receipt `9F37C4E9…F1B70C`; docs last changed at `8b5d984`. |
| SIMON-LIBRARY-001 architecture doc (`docs/SIMON-LIBRARY-ARCHITECTURE.md`, §5 Glass ’78 reference application) | Glass ’78 context: pure libraries + host capability modules; optional stdlib subpaths; no coupling to production UI | Project doc; read-only; SHA-256 `30284150…3A36E`. Branch HEAD later advanced to `2403bdc` (`SIMON-REPL-002`); we used only the direction docs above. |
| Tymoczko, “The Geometry of Musical Chords” (Science 313, 2006) and Callender–Quinn–Tymoczko, “Generalized Voice-Leading Spaces” (Science 320, 2008) | Conceptual basis for min-movement voice-leading geometry; generalized pitch systems | Papers (© publishers). Mechanism reimplemented from definitions (original code); no text/code copied. Already cited Round 1 S2/S3. |
| TidalCycles / Strudel (pattern-window algebra) | Concept of finite pattern windows and time transformations; **no code copied** | TidalCycles GPL-3.0; Strudel AGPL-3.0 (licences verified Round 1 S10/S11). Our finite event-window replacement is original and uses exact rationals. |
| Historical tracker / retro synth / ADSR concepts (generic public knowledge) | Row-based 4-track tracker cells, pulse/saw/triangle/sine/noise waveforms, linear ADSR envelope, PCM RIFF/WAVE encoding | Generic algorithms/formats; implementation original zero-dependency JS (`tracker.mjs`, `articulation.mjs`, `wav.mjs`); no third-party code, samples, or libraries used. RIFF/WAVE PCM is a public file-format specification. |
| Simon project invariant docs (`AGENTS.md`, `docs/SEMANTICS.md`, `docs/DECISIONS.md`) | Zero runtime dependencies, deterministic pure planning, bounded resources, host-owned rendering | Project MIT-bound code/docs; read-only. |

No web fetches, paid calls, large downloads, or external assets were used in
Round 4; all measured numbers were produced locally by `node` on the files in
this round.

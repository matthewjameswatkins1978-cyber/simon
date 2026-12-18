# SOURCES — SIMON-MUSIC-005 (Round 5)

Original research code only; no external implementation, samples, or GPL/AGPL
code copied. No web fetches, paid calls, large downloads, or new dependencies.

| Source | Mechanism read/used | Provenance / licence note |
|---|---|---|
| Simon 0.1 roadmap (`F:\Projects\simon`, `docs/SIMON-0.1-ROADMAP.md` at `ace6696646a4d78a4f3d37df81d49a4af6ace2ef`) | 0.1 delivery order, optional vocabulary/pack constraints, CREATIVE-001/AI-qualification rules, Glass ’78 context | Project doc (MIT-bound Simon); read-only via `git show`; not a release or merge authorization. |
| SIMON-REPL-001 architecture/receipt (`docs/SIMON-REPL-ARCHITECTURE.md` @ `8b5d984`, `docs/SIMON-REPL-001-RECEIPT.md`) | Transactional session semantics, stale revision/undo/redo/no-replay, presentation roles/tuned `musical_pattern` contract | Project docs (MIT-bound); hashes recorded Round 4; read-only. |
| SIMON-REPL-002C receipt (`docs/SIMON-REPL-002C-RECEIPT.md` at `641045cc3490e73ce25e8943ee4b017360be93cf`) | Latest observed production receipt, 112/112 internal suite, observed dist behavior, console/creative vocabulary baseline | Project doc/code; clean `641045c` archive snapshot built independently in OS temp (tsc exit 0) for direct tests; dirty uncommitted worktree edits not tested/claimed. |
| Production examples `examples/demo_02_first_sounds.simon`, `examples/demo_03_four_voices.simon` at `641045c` | Baseline native std.pattern/std.music usage and fuel/alloc comparison | Project examples (MIT-bound); read-only, directly checked/planned with clean snapshot. |
| This lane Rounds 1–4 (`research/music/` prior directories) | Exact rationals, explicit tuning, scale chords/progressions, compact voice leading, articulation/envelope and tracker concepts | Original MIT-compatible research code in this repository; Round 5 imports none of it into production and preserves prior rounds untouched. Conceptual external references (Tymoczko/Callender–Quinn–Tymoczko voice-leading geometry; TidalCycles/Strudel pattern-window ideas) remain as recorded in Round 1 `SOURCES.md`; GPL/AGPL code was never copied. |
| Simon project invariants (`AGENTS.md`, `docs/SEMANTICS.md`, `docs/LANGUAGE_GUIDE.md` at `641045c`) | Zero runtime dependencies, bounded pure planning, host-owned effects, explicit tuning/presentation tags | Project docs/code; read-only. |

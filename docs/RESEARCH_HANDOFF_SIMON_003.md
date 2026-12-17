# SIMON-003 Research Handoff

This document summarizes SIMON-003 implementation discoveries, measurements, and open questions for the four parallel research worktrees (`research/logic`, `research/mathematics`, `research/graphics`, `research/music`) without modifying or pre-empting their investigations.

## Current Kernel & Packaging Baseline

- **Modular Core + Host (`simon-lang/core-host`)**: **19,762 B** gzipped (`17,251 B` brotli), under 20 KB.
- **Runtime-only (`simon-lang/runtime`)**: **15,622 B** gzipped.
- **Pocket reference (`describe()`)**: **946 `o200k_base` tokens** (full 11-capability manifest).
- **W1–W5 `o200k_base` token totals**: Simon A = **1,249**, Candidate B = **1,155**, Candidate C (S-expr) = **1,173**, Lisp-Spike = **1,005**, Candidate D (Simon IR JSON) = **1,928**, Untyped JS = **832**, Validated JS = **1,210**.
- **Semantic patching (`fillHole` / `replaceFunction`)**: Patching `?angle` in W6 uses 3 chars vs 257 chars for full-source regeneration.

## Questions for the Research Disciplines

### 1. Logic (`research/logic`)
1. **IR vs Text**: Candidate D (`Simon IR` JSON) uses 1,928 tokens vs 1,005–1,249 for textual forms, yet removes all parsing ambiguity. Should Simon treat a structured IR strictly as an internal/wire representation for `patchNode`/semantic ops rather than a primary generation target?
2. **Typed holes & partial evaluation**: `fillHole` and `replaceFunction` currently operate on source spans bound to a `sha256:` revision. What minimal semantic-node addressing or constraint propagation would make multi-hole repair more reliable for small models?
3. **Refinement / bounds**: Currently capability bounds (`min`, `max`, `integer`, `enum`) live in `CapabilityContract` and are checked statically on literals and dynamically at `plan()`/`run()`. Are there lightweight static checks worth adding without building a general SMT/refinement solver?

### 2. Mathematics (`research/mathematics`)
1. **Shared primitives**: What minimal pure mathematical and sequence/pattern operations (`cycle`, `zipWith`, `scan`, vector/matrix, interpolation, easing, seeded PRNG) yield the highest cross-domain reuse across graphics and music while keeping `builtins.ts` compact?
2. **Numeric determinism**: Simon normalizes `-0 -> 0` and rejects `NaN`/`±Infinity`. Are there any domain-specific numeric pitfalls (e.g., trig precision across platforms, rational vs float timing in music) that require explicit specification in SIMON-004?

### 3. Graphics (`research/graphics`)
1. **Beyond Turtle**: Which vector/procedural primitives (`path`, `transform`, `color`, `field`/SDF, `grid`) compose best with Simon's immutable action-list model without introducing mutable canvas state inside Simon Core?
2. **Cross-media timing**: How should frame/time-based animation and Turtle geometry share the same `cycle` / `scan` sequence abstractions?

### 4. Music (`research/music`)
1. **Music theory over raw MIDI**: What minimal pure types and functions (scales, intervals, chords, rhythmic subdivisions, voice-leading transforms) belong in Simon's Standard Library vs host `music.*` capability contracts?
2. **Timing & polyphony**: Should musical actions remain flat ordered `music.note(pitch, start, dur, vel)` events, or does a compact pattern/event-stream combinator reduce token and reasoning cost for polyphonic music?

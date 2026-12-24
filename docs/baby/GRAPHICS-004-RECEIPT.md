# GRAPHICS-004 Qualification Receipt — AI-First Graphics

Branch `baby/graphics-001`, tested SHA **6b1d68f** (pushed, remote-verified),
suite **574/574**. Part of SIMON-CREATIVE-AI-FIRST-004. Companion documents:
`GRAPHICS-CONTROL-CONTRACT-PROPOSAL.md` (shared contract, Graphics proposal v1)
and `AI-FIRST-GRAPHICS-REFERENCE.md` (measured capability reference).

## 1. Deliverables present and verified

| Deliverable | Where | Evidence |
|---|---|---|
| Preserved + completed GRAPHICS-003 slice | `src/baby/graphics/{composition,gesture,generative,music,performance}.ts`, copied Maths modules, examples | commits b3ef939 + 1457452; suite 566/566 at commit time; artwork/study artifacts + collection review (8 pieces) |
| Measured AI-first capability reference | `docs/baby/AI-FIRST-GRAPHICS-REFERENCE.md` + probe `examples/baby/graphics/ai-first/probe-refusals.mjs` | 113 functions probed live, 112 with refusal evidence; 20 all-neutral probes accepted; regression pins completeness |
| Shared creative control contract proposal | `docs/baby/GRAPHICS-CONTROL-CONTRACT-PROPOSAL.md` v1 | Connect ack recorded (param-registry v1 reuse, host-owned undo, SVG-local oid); Sound ack recorded |
| Named-part edit primitives | `src/baby/graphics/edit.ts` (5 functions) | 6/6 tests: purity, select/edit/insert/remove, structured refusals, registration |
| End-to-end walkthrough evidence (acceptances A–G) | `examples/baby/graphics/ai-first-walkthrough.mjs` + committed report/SVG/provenance/undo-state | A: 113-entry catalogue; C: 234 named tie remediations only; D+E: pressure 0.4 through pose and typed lane identical; F: byte-identical replay; G: INVALID_ARGUMENT captured live |
| Artwork/study collection | Grammar of Weather + Soft Machines study (24 frames, silent showreel, contact sheet, frames 00/12/23) | programme regression + collection review regression |

## 2. Acceptance status (commission section 10)

- **A discover** — met and regression-pinned (walkthrough step A + reference).
- **B create/inspect** — met (recipes + Artificial Eyes in walkthrough step B).
- **C named-element change without rebuild** — met (`edit.ts` + walkthrough step C).
- **D/E same parameter, human + AI** — met for pose/pressure + layer opacity; walkthrough step D+E.
- **F preview/commit/undo/restore/replay** — preview/commit/replay met; undo is
  host-session scoped by explicit agreement (Graphics emits snapshot states).
- **G structured errors** — met (measured probe + live-step evidence).
- **H existing capabilities intact** — 574/574 (was 547 baseline).
- **I silent control fixture** — the walkthrough is silent and non-musical
  (numeric seeds; garment-free fold not required); Graphics-003 plate/study
  remain the silent audiovisual-control exhibits. No original compositions.
- **J ownership/documentation/receipts** — this receipt + proposal §13;
  intercom receipts on file from Connect (three acks incl. decisions on oid
  and undo scope) and Sound (fold contract, current-surface statement);
  Maths notified of local module copies (three delivery SHAs on record).

## 3. Integration requirements for other specialists (asked of them, not done by them)

1. **Sound**: expose the already-typed descriptors (EFFECT_DESCRIPTORS /
   OSCILLATOR_LIMITS / GRANULAR_LIMITS) through the same catalogue+
   semantic-contract projection so discovery is uniform; keep animation_fold
   v1 as the canonical musical input.
2. **Connect**: continue as transport/registry owner; Graphics expects
   `blackoutLevel`, pose commands and param-registry v1 to remain stable.
3. **Maths**: OM mapping pending — Graphics awaits `deltaEOK`,
   `maxChromaInSrgb`, `oklchToSrgbMapped` for OKLCH gamut mapping and will
   not duplicate them. Local copies of curves/predicates/poisson/spring were
   taken verbatim from 8934024c/59a4ab2b and acknowledged.
4. **Astra/POST**: present Graphics capabilities through the deployed surface;
   art-object identity stays SVG-local (`baby.graphics.oid.v1`, Connect
   decision), so a UI reader can consume `data-oid` without touching discovery.

## 4. Measurements (observed, not estimated)

- Library: **113** pure functions (was 103 before edit.ts); catalogue entries 113.
- Probe: **112** functions produced refusal evidence; all refusals carry
  code + parameter + valid range text.
- Suite: **574/574** (547 baseline → 566 → 573 → 574 with this receipt). New
  suites: performance 7, programmable art 9, artwork examples 5, edits 6.
- Walkthrough plate: 242 elements before, 244 after named edits, 0 text
  obstructions, 0.228 negativeSpace, replay byte-identical (SHA recorded in
  provenance JSON), SVG 29,744 bytes.
- Commits this receipt rests on (all pushed): b3ef939, 1457452, 1de21ba,
  1e2933b, e5e0a1b, 225e1c4, 6b1d68f.

## 5. Remaining limitations, stated honestly

1. **Per-parameter recipe modulation** — recipes take seed+args, not live
   per-frame parameters; conversion is deliberate future work (proposal §6).
2. **Layer-level primitives** — edits address scene indices; named-layer
   reorder/rename/visibility helpers are not implemented yet (scenes inside
   composites are addressable by name through svg_composite).
3. **Durable undo/revision ledger** — intentionally NOT built here; host
   session owns it (Connect decision). Graphics supplies snapshots only.
4. **OKLCH gamut mapping** — deferred on canonical Maths delivery.
5. **Preview text rendering** — bounded raster preview renders text as mass
   blocks; SVG remains the typographic source of truth.
6. **Modulatable recipe depth** — currently normalized pose/opacity/pulse
   surfaces; circle-radius-as-parameter style bindings (commission §5
   examples) are exposed as record-field edits plus Maths spring/rational
   value, not as automatic per-frame routing yet.

## 6. Qualification caveat

Cross-framework acceptance is Lucy's integration review, per the commission.
Graphics claims nothing beyond its own checkout and the committed evidence
above. Executable tests re-run with `npm test`; the walkthrough with
`node examples/baby/graphics/ai-first-walkthrough.mjs` after `npm run build`.

*Receipt generated at test SHA 6b1d68f; generation deterministic apart from
this text.*

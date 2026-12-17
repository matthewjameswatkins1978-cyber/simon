# SIMON-LOGIC-002 — Sources and provenance

All artefacts in `research/logic/round2/` are independently written under the existing MIT
licence. No GPL/AGPL code was copied. No external libraries or runtime dependencies are
used; only Node built-ins (`node:crypto`/`node:zlib` in Round 1 are not needed here; this
round uses Node built-ins for filesystem/process/performance only).

## Pinned Simon-004 implementation (system under test only)

- Repository: `https://github.com/matthewjameswatkins1978-cyber/simon`
- Pinned implementation commit: `cd758327052e43ca1e51fd3f4ccf82c36b9495c0`
  (implementation `3d2d39f3b8f818ba1bcec6654ab8244e7ec3b057` per Lucy's review).
- Inspected via `git show`/`git archive` only; never checked out over this branch. Core
  files inspected to understand contracts and locate plausible failure surfaces:
  `src/core/parser.ts`, `lexer.ts`, `format.ts`, `checker.ts`, `eval.ts`, `types.ts`,
  `inspect.ts`, `builtins.ts`, plus `src/stdlib/time.ts`, `tests/conformance_simon_004.test.ts`
  and `tests/audit_f01_f05.test.ts`. The pinned source is bundled to OS temp with esbuild
  and imported as the SUT. No Simon source is copied into this lane.
- The independent oracle (evaluator, precedence table, golden AST normaliser, proposal
  classifier, rational/hold helpers) does not import Simon code and was written from the
  documented contracts below.

## Binding Round 2 and Round 1 references

- SIMON-004 independent review (Lucy): commit
  `1a81d9d96e69b591dc506a6652d73a055a6a50d8`, `docs/SIMON-004-INDEPENDENT-REVIEW.md`.
  Defines F01 (pipeline hygiene/typed holes), F02 (formatter/Unicode), F03–F05 context and
  the exact probe examples used as regression targets.
- SIMON-004 language foundation packet: commit
  `e164c4b24d23a6f004426faba8789cbf00895c4a`,
  `docs/SIMON-004-LANGUAGE-FOUNDATION-PACKET.md`. Defines Candidate A+ semantics,
  precedence, scope, records/updates, holes, diagnostics and constraints.
- SIMON-P syntax delta experiment: commit
  `06430bf71353129cc93f22ce1e7fabd092fb5f59`,
  `docs/SIMON-004-SIMON-P-SYNTAX-DELTA.md`. Defines expression body, range, rational literal,
  timed `@`/`hold`, explicit `rat`/`hold` baseline, proposed precedence and ablation policy.
- Round 1 research synthesis: commit
  `18e89ed0a73d2cd70ed68cafba9c72cf85f406a4`, `docs/SIMON-004-RESEARCH-SYNTHESIS.md`.
- SIMON-LOGIC-002 packet: `research/synthesis-round-1` commit
  `9a8b2b691576fe2292d0befe44b431bda87f0a1c`,
  `docs/SIMON-RESEARCH-ROUND-2-PACKETS.md` (common contract and this lane's section).
- This lane's Round 1 evidence: commit
  `8b004f729cfde861f48eb45fae9def34bc5a9603` (`research/logic/`), preserved intact.

## Independently written artefacts

| File | Provenance / method |
|---|---|
| `lib/oracle.mjs` | Original JS: expression evaluator, precedence printer, AST normaliser, rational/`hold` reference helpers, proposal-policy classifier. Based on documented arithmetic/precedence/semantics from the packets above; no Simon code copied. |
| `lib/generator.mjs` | Original deterministic fixture generator (seeded mulberry32, cross-product tables, adversarial identifier family). |
| `lib/fixtures.mjs` | Original static golden AST / Unicode / metadata / F02 probes. |
| `lib/proposal.mjs` | Original proposal matched-pair table and policy; semantic descriptors authored independently. |
| `lib/corpus.mjs` | Original compact repair/held-out task generator; held-out expectations computed from oracle expression trees. |
| `lib/pinned.mjs` | Original temp extraction/bundling loader using local git/tar/esbuild; no repository writes. |
| `run.mjs` | Original harness and reporting. |

## External concepts referenced (no code reused)

- Bidirectional typing and typed holes (Dunfield & Krishnaswami 2021; Hazelnut/Hazel) from
  Round 1 `SOURCES.md`; used as design background for expected-type checks.
- Tokenizer/measurement caution and canonical-form evidence from Round 1 `SOURCES.md`
  (toke corrected measurements, toke/Lingo design evidence). Not re-measured here.
- Rational canonical form/positive duration policy from SIMON-P delta (above), which in
  turn builds on Round 1 mathematics/music research; our `refRat`/`refHold` are independent
  JS helpers, not copies of the pinned `std.time` implementation.
- No external packages, assets, services or paid model/API calls were used.

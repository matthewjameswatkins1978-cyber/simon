# SIMON-LOGIC-004 — Sources and provenance

| Item | Commit / reference | Path or note |
|---|---|---|
| SIMON-005 pattern-language packet | `d6f92137cc1a67c7ed0158e208ed611c2508c0e4` | `docs/SIMON-005-PATTERN-LANGUAGE-PACKET.md` |
| Round 3 review / conformance findings | `7d0bf5534f05e515d3bd1bd267631d470f6c4e3b` | `docs/SIMON-005-ROUND3-RESEARCH-REVIEW.md` |
| Integration register / Commission 2 | local `F:\Projects\simon` working file (read-only) | `docs/SIMON-005-RESEARCH-INTEGRATION-REGISTER.md` |
| SIMON-005 implementation reference | `00b07a5251da0d899c933e354dc53fec038ade62` | `simon-005/pattern-language`; loaded via git archive + local esbuild into temp for fold/scan/describe |
| Round 3 logic head | `6c39b63ac0371b3aecbe5c9a9d8b31c068103bc2` | `research/logic` parent |
| Round 3 oracle correction | `bba9380638b43b3dbc8609a5148ecc3c69ef1ff3` | `research/logic/round3/HELDOUT-ORACLE-CORRECTION.md` |
| Round 2 research oracle/receipt | `f9cd9dd2ec5c5951fe3499e62be32b1b8be365fb` | `research/logic/round2/` (read-only, hashes verified) |
| Round 1 P6 prototype/analysis | `030504a` / `8b004f7` | `research/logic/prototypes/bounded.mjs`, `research/logic/EXPERIMENTS.md` |
| BPE tokenizer for describe budget | existing local `gpt-tokenizer` 4.1.2 in `F:\Projects\simon\node_modules` | read-only dynamic import (`o200k_base.js`, `cl100k_base.js`); no install/download; fallback lexical tokens if absent |

## Independent derivation

Round 4 prototype semantics, proofs, diagnostics, fixtures, and fold/scan expectations are
derived from the contract documents and plain JS/BigInt reference reasoning. The prototype does
not import production Simon core code; the pinned SIMON-005 bundle is imported only for actual
fold/scan/describe measurements. No external network or model/API calls were used.

## License/provenance

All new research code and fixtures are original MIT-compatible work in this repository lane;
no third-party code was copied or added as a dependency.

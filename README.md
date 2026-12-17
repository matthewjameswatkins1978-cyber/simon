# Simon

An ultra-modern Lisp in philosophy, designed for artificial intelligence, with multimedia batteries included.

**Status:** Experimental kernel (`SIMON-003`). MIT-licensed (`LICENSE`). Not yet production-ready.

## Modular Package Exports

| Subpath | Contents | Browser Gzip |
|---|---|---:|
| `simon-lang/runtime` | Minimal `check`, `plan`, built-ins, types (no AI tooling) | 15,622 B |
| `simon-lang/runtime-host` | Minimal runtime + minimal host `run` / `runJson` | 17,142 B |
| `simon-lang/core` | Core + AI tooling (`describe`, `inspect`, `patchNode`, `format`, `exportGbnf`) | 18,274 B |
| `simon-lang/host` | Minimal host registry + runner (no reference capabilities) | — |
| `simon-lang/core-host` | Minimal Core + Host (**< 20 KB** target) | 19,762 B |
| `simon-lang/capabilities` | Reference capabilities (`turtle`, `music`, `ui`, `data`) | 1,927 B |
| `simon-lang` (`.`) | Batteries-included Core + Host + Reference Capabilities | 21,028 B |

## Quickstart

Requires Node.js >= 22 (tested on Node v24.19.0).

```bash
npm install
npm test
npm run bench
npm run eval:models
```

## Documentation

- [Founding Design](docs/FOUNDING_DESIGN.md)
- [Experimental Semantics](docs/SEMANTICS.md)
- [Multimedia Architecture](docs/MULTIMEDIA_ARCHITECTURE.md)
- [Research Provenance](docs/RESEARCH.md)
- [Architectural Decisions](docs/DECISIONS.md)
- [Experimental Measurements](docs/EXPERIMENTS.md)
- [SIMON-003 Research Handoff](docs/RESEARCH_HANDOFF_SIMON_003.md)
- [SIMON-001 Receipt](docs/SIMON-001-RECEIPT.md) · [SIMON-002 Receipt](docs/SIMON-002-RECEIPT.md) · [SIMON-003 Receipt](docs/SIMON-003-RECEIPT.md)

## License

MIT License — `Copyright (c) 2026 Matthew Watkins`. See [LICENSE](LICENSE).

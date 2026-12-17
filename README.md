# Simon

An ultra-modern Lisp in philosophy, designed for artificial intelligence, with multimedia batteries included.

**Status:** Experimental kernel (`SIMON-004` on `simon-004/language-foundation`). MIT-licensed (`LICENSE`). Not yet production-ready.

## Modular Package Exports

| Subpath | Contents | Browser Gzip |
|---|---|---:|
| `simon-lang/runtime` | Minimal `check`, `plan`, built-ins, types (no AI tooling) | 18,490 B |
| `simon-lang/runtime-host` | Minimal runtime + minimal host `run` / `runJson` | 20,023 B |
| `simon-lang/core` | Core + AI tooling (`describe`, `inspect`, `patchNode`, `format`, `exportGbnf`) | 21,494 B |
| `simon-lang/host` | Minimal host registry + runner (no reference capabilities) | — |
| `simon-lang/core-host` | Minimal Core + Host | 23,014 B |
| `simon-lang/capabilities` | Reference & exhibit capabilities (`turtle`, `music`, `ui`, `data`, `exhibit`) | 1,927 B |
| `simon-lang/std` | Optional pure stdlib (`text`, `math`, `time`, `rand`, `gfx`, `music`) | 4,988 B |
| `simon-lang` (`.`) | Batteries-included Core + Host + Reference Capabilities | 25,002 B |

## Quickstart

Requires Node.js >= 22 (tested on Node v24.19.0).

```bash
npm install
npm test
npm run bench
npm run simon -- check examples/exhibit_cross_media.simon --std
npm run eval:models
```

## Documentation

- [Language Guide](docs/LANGUAGE_GUIDE.md)
- [Founding Design](docs/FOUNDING_DESIGN.md)
- [Experimental Semantics](docs/SEMANTICS.md)
- [Multimedia Architecture](docs/MULTIMEDIA_ARCHITECTURE.md)
- [Research Provenance](docs/RESEARCH.md)
- [Architectural Decisions](docs/DECISIONS.md)
- [Experimental Measurements](docs/EXPERIMENTS.md)
- [SIMON-004 Receipt](docs/SIMON-004-RECEIPT.md) · [SIMON-003 Receipt](docs/SIMON-003-RECEIPT.md) · [SIMON-002 Receipt](docs/SIMON-002-RECEIPT.md) · [SIMON-001 Receipt](docs/SIMON-001-RECEIPT.md)

## License

MIT License — `Copyright (c) 2026 Matthew Watkins`. See [LICENSE](LICENSE).

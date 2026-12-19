# Simon

An ultra-modern Lisp in philosophy, designed for artificial intelligence, with multimedia batteries included.

**Status:** Release Candidate `0.1-rc1` (Experimental kernel + Baby creative façades + Greyhound 0.1 embed player on `release/simon-0.1-rc1`). MIT-licensed (`LICENSE`). Pending final human/platform release gates; not yet production-qualified.

## Modular Package Exports

| Subpath | Contents | Browser Gzip |
|---|---|---:|
| `simon-lang/embedded` | Embedded profile (excludes summary/AI tooling) | 44,220 B |
| `simon-lang/runtime` | Minimal `check`, `plan`, built-ins, types (no AI tooling) | 47,767 B |
| `simon-lang/runtime-host` | Minimal runtime + minimal host `run` / `runJson` | 49,312 B |
| `simon-lang/core` | Core + AI tooling (`describe`, `inspect`, `patchNode`, `format`, `exportGbnf`) | 53,030 B |
| `simon-lang/host` | Minimal host registry + runner (no reference capabilities) | — |
| `simon-lang/core-host` | Minimal Core + Host | 54,552 B |
| `simon-lang/capabilities` | Reference & exhibit capabilities (`turtle`, `music`, `ui`, `data`, `exhibit`) | 2,017 B |
| `simon-lang/std` | Optional pure stdlib (`text`, `math`, `time`, `rand`, `gfx`, `music`, `pattern`, `scene`) | 14,760 B |
| `simon-lang/cartridge` | Deterministic cartridge codec & verification | 53,130 B |
| `simon-lang` (`.`) | Batteries-included Core + Host + Reference Capabilities | 93,656 B |

Optional creative façades (`simon-lang/baby/sound`, `simon-lang/baby/graphics`, `simon-lang/baby/maths`, `simon-lang/baby/connect`, `simon-lang/baby/registry`) and the Greyhound 0.1 static embed player (`npm run build:greyhound`) are included without increasing default kernel bundle sizes. Zero runtime dependencies.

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
- [Greyhound 0.1 Technical Spec](docs/GREYHOUND-0.1-TECHNICAL-SPEC.md) · [Greyhound Authoring Guide](docs/GREYHOUND-AUTHORING-GUIDE.md)
- [Baby Creative Cookbook](docs/baby/CREATIVE_COOKBOOK.md)
- [Research Provenance](docs/RESEARCH.md)
- [Architectural Decisions](docs/DECISIONS.md)
- [Experimental Measurements](docs/EXPERIMENTS.md)
- [SIMON 0.1-RC1 Receipt](docs/SIMON-0.1-RC1-RECEIPT.md) · [Greyhound 0.1 Receipt](docs/GREYHOUND-0.1-FINAL-RECEIPT.md) · [SIMON-BABY-INTEGRATE-004 Receipt](docs/SIMON-BABY-INTEGRATE-004-RECEIPT.md)
- [SIMON-004 Receipt](docs/SIMON-004-RECEIPT.md) · [SIMON-003 Receipt](docs/SIMON-003-RECEIPT.md) · [SIMON-002 Receipt](docs/SIMON-002-RECEIPT.md) · [SIMON-001 Receipt](docs/SIMON-001-RECEIPT.md)

## License

MIT License — `Copyright (c) 2026 Matthew Watkins`. See [LICENSE](LICENSE).

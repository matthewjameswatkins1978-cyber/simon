# Simon

**A small, embeddable programming language designed for artificial intelligence and creative computing.**

Simon takes inspiration from Lisp's economy of ideas, Lua's embeddability and Processing's approach to creative work. It explores what a programming language might look like if AI systems were among its principal authors, while humans remained able to read, inspect and understand what those systems produce.

The ambition is a lightweight environment for making music, drawing, animation, simulations and interactive software. Its implementation is written in TypeScript, with zero mandatory runtime dependencies and no requirement for an AI service during execution.

Simon is an independent, open-source research and engineering project by Matthew Watkins, developed in collaboration with AI agents.

**Status:** Experimental (`0.1.0-exp`) · MIT licensed · Source available now · Not yet a production release

## Why Simon?

Most programming languages were designed around the way humans write software. AI systems have since become capable of generating considerable amounts of that software, but generating plausible code and producing the intended result are quite different problems.

Simon asks whether a smaller language, with explicit types, a predictable execution model and machine-readable knowledge of its own semantics, can make that process more economical and dependable.

The project has several guiding principles:

- **AI-first authoring.** An assistant can discover the available operations, inspect a program's structure, identify typed gaps, receive diagnostics and make targeted changes.
- **Deterministic computation.** The parser, checker and evaluator are ordinary software. No model, cloud inference or probabilistic decision is needed to execute a program.
- **Small by design.** The language core and embedding interfaces are deliberately compact. An application selects the libraries and capabilities it needs.
- **Explicit authority.** Programs propose actions as values. The embedding application decides what actions are permitted and performs them.
- **Creative breadth.** Musical patterns, mathematical structures, graphics and animation can share the same underlying model of computation.

The research question is whether these choices help AI and human authors work more effectively. Comparative model evaluations and reproducible benchmarks are part of the project; claims of superiority over established languages require evidence.

## What does Simon look like?

Here is a small turtle-graphics program. A helper function constructs the actions for a single step, and an event handler composes a pattern from those steps.

```text
fn star_step(i: num) -> list<action> {
  [turtle.forward(40 + (i % 4) * 15), turtle.turn(170)]
}

on draw(e: { steps: num }) -> list<action> {
  let body = flatten(map(range(0, e.steps), star_step))
  concat([turtle.pen(true), turtle.color("ink")], body)
}
```

Simon is Lisp-inspired in its use of composition, immutable values and functions. Its experimental canonical surface syntax uses familiar expressions, records and explicit function signatures.

The drawing operations above construct a list of proposed actions. The program can be checked and planned without drawing anything. A host with the necessary turtle capabilities and grants may then validate and execute that plan.

```text
Author / AI agent
      |
      v
Simon source -> check / inspect -> plan
                                    |
                            proposed actions
                                    |
                                    v
                         host policy + grants
                                    |
                                    v
                           permitted effects
```

This separation makes it possible to examine what a program intends to do before it affects the outside world. It is an architectural safety property, not a claim that every possible embedding is a complete security sandbox.

## Creative computing

Simon is being developed towards a shared creative environment in which musical events can drive graphics, mathematical signals can modulate sound, and an interactive artwork can respond to its reader.

[![Velvet Funk — a procedurally generated musical engraving](https://raw.githubusercontent.com/matthewjameswatkins1978-cyber/simon/dd284dc7211133e8b5758e3aa0c452190d4ddbd1/examples/baby/velvet_funk/out/velvet_funk_hero.svg)](https://github.com/matthewjameswatkins1978-cyber/simon/tree/dd284dc7211133e8b5758e3aa0c452190d4ddbd1/examples/baby/velvet_funk/out)

*Velvet Funk, a nine-bar jazz-funk experiment generated with the four Baby frameworks. The development exhibit includes WAV audio, MIDI event data, editable graphics, a continuous video preview and a portable cartridge. [Explore the artifacts](https://github.com/matthewjameswatkins1978-cyber/simon/tree/dd284dc7211133e8b5758e3aa0c452190d4ddbd1/examples/baby/velvet_funk/out).*

The creative development branches contain four small, cooperating frameworks, collectively called the **Simon Baby Collection**.

| Framework | Purpose |
| --- | --- |
| **Baby Graphics** | Procedural geometry, vector artwork, engraving, animation and structural visual analysis. |
| **Baby Sound** | Musical patterns, arrangement, synthesis, samples, MIDI and WAV output, and numerical audio analysis. |
| **Baby Maths** | Mathematical functions, deterministic control signals, oscillators, trajectories and spectral analysis. |
| **Baby Connect** | Typed composition between components, time-aware event routing, modulation and portable project replay. |

Separate musical-intelligence work explores constrained voice leading, instrumental ranges, guitar voicings and microtonal pitch systems.

For a practical introduction, see the [Creative Cookbook](https://github.com/matthewjameswatkins1978-cyber/simon/blob/dd284dc7211133e8b5758e3aa0c452190d4ddbd1/docs/baby/CREATIVE_COOKBOOK.md) and [cartridge API](https://github.com/matthewjameswatkins1978-cyber/simon/blob/dd284dc7211133e8b5758e3aa0c452190d4ddbd1/docs/CARTRIDGE_API.md). These are development-branch capabilities.

### Greyhound and Toolglass

[Greyhound](https://github.com/matthewjameswatkins1978-cyber/simon/blob/782927dbee95da12bf0f85897410762f90a702d3/docs/GREYHOUND-0.1-TECHNICAL-SPEC.md) is the planned lightweight browser player for Simon cartridges. Its first intended home is [Toolglass](https://toolglass.co.uk/), an independent magazine about computing, technology and creative culture.

The aim is to let readers play with an interactive illustration, hear and see a musical experiment, or explore a simulation inside an ordinary article. Greyhound is being designed to perform no cartridge computation until the reader chooses to activate it.

Greyhound is under development. Its browser performance, isolation and real-time audiovisual behaviour are not yet publicly qualified.

## Getting started

The default branch, `main`, contains the original experimental kernel and reference capabilities. The later creative frameworks are currently on public development branches.

You will need Git, Node.js 22 or later and npm.

```sh
git clone https://github.com/matthewjameswatkins1978-cyber/simon.git
cd simon
npm install
npm test
npm run bench
```

No AI API key is required to build, run the language or execute the core tests. Model-evaluation experiments are separate and may require an explicitly configured model provider.

The package uses the local name `simon-lang`. It is currently marked private for npm publication, so build it from the repository rather than assuming an npm registry release is available.

### Embedding the kernel

The original package is split into small entry points, letting a host choose an appropriate subset.

| Package subpath | Contents |
| --- | --- |
| `simon-lang/runtime` | Checking, planning, built-ins and types. |
| `simon-lang/runtime-host` | Runtime and minimal host execution. |
| `simon-lang/core` | Runtime plus semantic tools such as `describe`, `inspect`, `patchNode` and `format`. |
| `simon-lang/host` | Host registry and runner. |
| `simon-lang/core-host` | Core plus host without reference multimedia capabilities. |
| `simon-lang/capabilities` | Reference turtle, music, UI and data capabilities. |
| `simon-lang` | Core, host and reference capabilities. |

Consult [Experimental Semantics](docs/SEMANTICS.md) for value types, supported event-handler forms, resource limits and the execution boundary. Run the benchmark command in your checkout for actual footprint and performance figures.

## Development and evidence

Simon is evolving quickly. The public branches document the work at different stages; their capabilities should not all be attributed to the default branch.

| Work | Source and evidence |
| --- | --- |
| Original language and embeddable kernel | [main](https://github.com/matthewjameswatkins1978-cyber/simon/tree/main) · [SIMON-003 receipt](docs/SIMON-003-RECEIPT.md) |
| Musical intelligence and voice leading | [creative/musical-intelligence](https://github.com/matthewjameswatkins1978-cyber/simon/tree/creative/musical-intelligence) · [002B qualification receipt](https://github.com/matthewjameswatkins1978-cyber/simon/blob/20488cf46387adb0a073f7eb702fea4534f33e14/docs/SIMON-CREATIVE-002B-RECEIPT.md) |
| Integrated Baby frameworks | [creative/baby-collection](https://github.com/matthewjameswatkins1978-cyber/simon/tree/creative/baby-collection) · [INTEGRATE-004 receipt](https://github.com/matthewjameswatkins1978-cyber/simon/blob/dd284dc7211133e8b5758e3aa0c452190d4ddbd1/docs/SIMON-BABY-INTEGRATE-004-RECEIPT.md) |
| Greyhound cartridge player | [Technical specification](https://github.com/matthewjameswatkins1978-cyber/simon/blob/782927dbee95da12bf0f85897410762f90a702d3/docs/GREYHOUND-0.1-TECHNICAL-SPEC.md) · [Implementation tracker](https://github.com/matthewjameswatkins1978-cyber/simon/issues/5) |

The INTEGRATE-004 implementation receipt reports 633 passing tests, zero runtime dependencies and a 47,767-byte gzip runtime bundle for its pinned integrated development revision. These are recorded development measurements; the default branch and future browser player have their own separate qualification.

## Further reading

- [Founding Design](docs/FOUNDING_DESIGN.md)
- [Experimental Semantics](docs/SEMANTICS.md)
- [Multimedia Architecture](docs/MULTIMEDIA_ARCHITECTURE.md)
- [Research Provenance](docs/RESEARCH.md)
- [Architectural Decisions](docs/DECISIONS.md)
- [Experimental Measurements](docs/EXPERIMENTS.md)
- [SIMON-003 Research Handoff](docs/RESEARCH_HANDOFF_SIMON_003.md)

Questions, experiments, reproducible bug reports and thoughtful criticism are welcome through [GitHub Issues](https://github.com/matthewjameswatkins1978-cyber/simon/issues).

## Licence

Simon is released under the [MIT License](LICENSE).

Copyright © 2026 Matthew Watkins.

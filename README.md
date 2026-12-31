# Simon

[Interactive publishing guide](docs/INTERACTIVE.md) and [three offline experiments](examples/interactive/index.html) for Toolglass.

[Publish a still or animated SVG](docs/PUBLISHING.md) with `simon render clock.simon --svg`. [Example source](examples/publishing/clock.simon) and [finished edition](examples/publishing/tide-dial/).

**A small, embeddable programming language designed for artificial intelligence and creative computing.**

Simon takes inspiration from Lisp's economy of ideas, Lua's embeddability and Processing's approach to creative work. It explores what a programming language might look like if AI systems were among its principal authors, while humans remained able to read, inspect and understand what those systems produce.

The ambition is a lightweight environment for making music, drawing, animation, simulations and interactive software. Its implementation is written in TypeScript, with zero mandatory runtime dependencies and no requirement for an AI service during execution.

Simon is an independent, open-source research and engineering project by Matthew Watkins, developed in collaboration with AI agents.

**Status:** Simon `main` tracks the experimental 0.2 development snapshot. The previous qualified Simon/Greyhound 0.1 release remains the baseline; package metadata remains `0.1.0-exp` pending a versioned release. MIT licensed · Source available now.

## Try the live REPL

Download [repl.html](exhibit/repl.html) with GitHub's **Download raw file** button and open it in a desktop browser. Press **Play sound** to hear Orbit. Change the seed and press Ctrl+Enter to run your edit. The five examples and worker are embedded in the file.

The [REPL guide and agent API](docs/LIVE-REPL.md) covers expressions, structured editing, drawing, audio, exports and offline use. The [creative authoring audit](docs/CREATIVE-AUTHORING-AUDIT.md) records the Toolglass trial and the separate publication boundary.

## What changed since 0.1?

The 0.2 development line brings all four optional Baby frameworks into one integrated creative runtime:

- **Sound:** real-time browser AudioContext/AudioWorklet engine, discoverable instrument and effects controls, timestamped event queues, and offline synthesis and analysis.
- **Connect:** shared transport clock, controller mapping and safety controls, typed live-event routing, virtual/device-adapter MIDI and OSC, and lighting encoders. Physical MIDI and audio hardware remain unqualified.
- **Graphics:** named-element editing, continuous typed parameter bindings, deterministic live frames, graphic material studies and bounded procedural drawing.
- **Maths:** shared canonical geometry, sampling, statistics, gamut mapping and metered callables, used across the other frameworks.
- **Core:** stricter action/value admission, bounded cartridge validation and packaging checks; a modular runtime with zero mandatory runtime dependencies remains central to the design.

See the [integration receipt](docs/SIMON-02-INTEGRATION-RECEIPT.md), [TerraBat qualification](docs/SIMON-TERRABAT-CORE-AND-INTEGRATE.md), [main snapshot verification](docs/SIMON-02-MAIN-SNAPSHOT-VERIFICATION.md), and [third-party notices](THIRD_PARTY_NOTICES.md). These document tested revisions and their specific limits, not a claim of hardware or stage readiness. POST remains an experimental Studio branch rather than part of this snapshot.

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

Simon provides a shared creative environment in which musical events drive graphics, mathematical signals modulate sound, and an interactive artwork responds to its reader.

[![Velvet Funk — a procedurally generated musical engraving](examples/baby/velvet_funk/out/velvet_funk_hero.svg)](examples/baby/velvet_funk/out)

*Velvet Funk, a nine-bar jazz-funk experiment generated with the four Baby frameworks. The exhibit includes 48 kHz WAV audio, Standard MIDI event data, editable vector graphics, a continuous video preview, a portable replayable project cartridge, and a live interactive Greyhound engraving. [Explore the artifacts](examples/baby/velvet_funk/out).*

Four small, cooperating frameworks — the **Simon Baby Collection** — build on the kernel as optional façades without enlarging the core runtime:

| Framework | Purpose |
| --- | --- |
| **Baby Graphics** (`simon-lang/baby/graphics`) | Procedural geometry, 52 vector/ink/press/optics/field recipes, engraving, rational-time animation and structural visual analysis (*Artificial Eyes*). |
| **Baby Sound** (`simon-lang/baby/sound`) | Musical patterns, 48 synthesis presets, 12-bit multivoice sampling, microtonal tunings, SMF MIDI 1.0, offline M2-104-UM UMP (`MT=0x2` / `MT=0x4`) packets, WAV rendering and numerical audio analysis (*Artificial Ears*). |
| **Baby Maths** (`simon-lang/baby/maths`) | Deterministic control signals, recursive one-pole/biquad/chain filters, beat-domain sampling, oscillators, trajectories and bounded FFT spectral analysis. |
| **Baby Connect** (`simon-lang/baby/connect`) | Typed composition between components, port discovery and adapter repair, timestamp-gated event routing, modulation and portable project replay. |

Standard library modules (`simon-lang/std/*`) also support constrained chord voice leading (`music-voicing`), Euclidean/polymetric pattern algebra (`pattern`), and 2D vector scene construction (`scene`).

For working examples across all four frameworks — including a minimal end-to-end route from `.simon` source to a playable browser exhibit — see the [Creative Cookbook](docs/baby/CREATIVE_COOKBOOK.md).

### Greyhound and Toolglass

[Greyhound 0.1](docs/GREYHOUND-0.1-TECHNICAL-SPEC.md) is Simon's lightweight static browser player for interactive cartridges, built for [Toolglass](https://toolglass.co.uk/), an independent magazine about computing, technology and creative culture.

- **Zero idle execution:** An unopened article loads only a static poster image, accessible fallback links, and a **458-byte gzip** activation loader (`greyhound-loader.js`). No iframe, Web Worker, `AudioContext`, cartridge, or WAV fetch runs until the reader clicks **Load & Play Exhibit**.
- **Isolated execution (Profile B):** On activation, Greyhound verifies SHA-256 content pins and streaming byte bounds on the player bundles, cartridge, and prepared media, then executes checked Simon code inside a classic Blob Web Worker within an opaque `sandbox="allow-scripts"` `srcdoc` iframe (`origin === "null"`, `connect-src 'none'`). Active player transport (`host` + `frame` + `worker`) is **94,238 bytes gzip**.
- **Scoped browser qualification & accessible fallback:** Greyhound 0.1 is qualified on desktop Chromium (**Chrome** and **Microsoft Edge**) with keyboard controls, `prefers-reduced-motion` manual stepping, and failure-closed restoration of the static poster and downloadable audio fallback. Desktop Firefox, Safari, physical mobile hardware, and wired A/V loopback latency remain unqualified in 0.1.

See the [Greyhound Authoring Guide](docs/GREYHOUND-AUTHORING-GUIDE.md) for the magazine publication workflow.

## Getting started

You will need Git, Node.js 22 or later and npm.

```sh
git clone https://github.com/matthewjameswatkins1978-cyber/simon.git
cd simon
npm install
npm test
npm run bench
```

Check or inspect a Simon program from the command line, or build the Greyhound browser bundles and standalone previews:

```sh
node dist/src/cli.js doctor
node dist/src/cli.js check examples/w1_turtle_star.simon
node dist/src/cli.js check examples/greyhound/velvet_funk/velvet_funk_engraving.simon --std --exhibit
npm run build:greyhound
```

No AI API key is required to build, run the language, render audio/graphics or execute the automated tests. Model-evaluation experiments (`npm run eval:models`) are separate and disabled for paid APIs unless explicitly configured and authorized.

The package uses the local name `simon-lang` and is currently marked `"private": true` while its public API stabilises; install and build it from a repository checkout rather than the npm registry.

### Modular package exports & measured 0.1 baseline footprint

The package is split into tree-shakeable entry points so an embedding host pays only for the capabilities it imports. These are the historical 0.1 baseline measurements (`npm run bench`, `esbuild` browser ESM minify + gzip level 9); rerun the benchmark for the current snapshot:

| Package subpath | Contents | Browser Gzip |
| --- | --- | ---: |
| `simon-lang/embedded` | Minimal embedded runtime (excludes summary and AI authoring tools). | 44,220 B |
| `simon-lang/runtime` | Checking, planning, built-ins and types. | 47,767 B |
| `simon-lang/runtime-host` | Runtime and minimal host `run` / `runJson` execution. | 49,312 B |
| `simon-lang/core` | Runtime plus semantic AI tools (`describe`, `inspect`, `patchNode`, `format`, `exportGbnf`). | 53,030 B |
| `simon-lang/host` | Minimal host registry and runner (no reference capabilities). | — |
| `simon-lang/core-host` | Core plus host without reference multimedia capabilities. | 54,552 B |
| `simon-lang/capabilities` | Reference turtle, music, UI, data and exhibit capabilities. | 2,017 B |
| `simon-lang/std` | Optional pure standard library (`text`, `math`, `time`, `rand`, `gfx`, `music`, `pattern`, `scene`). | 14,760 B |
| `simon-lang/cartridge` | Deterministic `simon.cartridge.v1` codec, canonical digest and admission checks. | 53,130 B |
| `simon-lang` (`.`) | Batteries-included Core, Host, stdlib and Reference Capabilities. | 93,656 B |
| `simon-lang/baby/*` | Optional creative façades (`shared`, `sound`, `graphics`, `maths`, `connect`, `registry`, `sound-host`, `graphics-host`). | opt-in |

Consult [Experimental Semantics](docs/SEMANTICS.md) for value types, event-handler forms, resource budgets and the host execution boundary.

## Current limitations (0.2 development snapshot)

- **Experimental status:** Surface syntax, standard-library modules, live contracts and cartridge schemas may still evolve after real-world authoring feedback. This is a development snapshot, not a new versioned release.
- **Browser matrix:** Greyhound 0.1 Profile B is verified on desktop Chrome and Edge; Firefox, Safari, physical Android/iOS devices and physical wired audio/video loopback latency are not yet qualified (exhibits degrade cleanly to static poster and downloadable media).
- **Audio & MIDI boundaries:** Offline bounded PCM/WAV rendering remains available. The optional real-time engine has been exercised in Chromium AudioContext/AudioWorklet tests; live physical audio and MIDI latency, hardware device operation, and wired A/V synchronisation are not qualified. The MIDI 2.0 support remains the documented offline Channel Voice UMP subset; full MIDI-CI and SMF2CLIP support are not claimed.
- **External connectors:** Baby Connect now has typed live adapters and virtual/localhost qualification, including Windows WinMM bridge implementation and Linux ALSA raw MIDI adapter. Real hardware operation and stage qualification remain open.

## Documentation and release records

- [Release Notes — Simon 0.1](docs/RELEASE_NOTES_0.1.md)
- [Creative Cookbook](docs/baby/CREATIVE_COOKBOOK.md)
- [Language Guide](docs/LANGUAGE_GUIDE.md)
- [Founding Design](docs/FOUNDING_DESIGN.md)
- [Experimental Semantics](docs/SEMANTICS.md)
- [Multimedia Architecture](docs/MULTIMEDIA_ARCHITECTURE.md)
- [Greyhound 0.1 Technical Specification](docs/GREYHOUND-0.1-TECHNICAL-SPEC.md) · [Greyhound Authoring Guide](docs/GREYHOUND-AUTHORING-GUIDE.md)
- [Research Provenance](docs/RESEARCH.md) · [Architectural Decisions](docs/DECISIONS.md) · [Experimental Measurements](docs/EXPERIMENTS.md)

Questions, experiments, reproducible bug reports and thoughtful criticism are welcome through [GitHub Issues](https://github.com/matthewjameswatkins1978-cyber/simon/issues).

## Licence

Simon is released under the [MIT License](LICENSE).

Copyright © 2026 Matthew Watkins.

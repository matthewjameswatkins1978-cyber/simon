# RECOMMENDATIONS — SIMON-MATH-001: a compact mathematical foundation for Simon

Evaluation criteria (packet): simplicity, expressive power, AI programmability, performance, interoperability, licensing, maintainability. All candidates below are implementable in Simon's *existing* value model (`num`, records, lists) as named builtins/libraries — **no new runtime types required for ranks 1–5**, which is deliberate: AI programmability is highest when a mechanism is a small, `describe()`-able function family, not new syntax.

## Ranked shortlist (adopt)
| # | Mechanism | Form in Simon | Cost (measured/prototype) | Serves |
|---|---|---|---|---|
| 1 | **Forward AD via dual numbers** | `deriv(f, x)`-style builtin or a `{v, d}` record convention + dual arithmetic builtins | 14 LOC prototype; ~3M evals/s | tuning curves/easing/physics params, sensitivity in music (e.g. filter cutoff), gradient descent without a solver |
| 2 | **Named symplectic integrators** | `integrate(method: "verlet"|"symplectic", ...)` / documented step functions; name W4's method in docs | Verlet 40M steps/s; ~5.5× cheaper/step than RK4, bounded energy | simulation, animation physics, generative motion |
| 3 | **Pattern algebra** | `euclidean(k,n)`, `rotate`, `reverse`, `interleave`, `tile` over `list<num>`/`list<bool>` | 27 LOC (incl. SDF/PRNG); builds are fuel-trivial | music rhythm, sequencing, tiling, dithering, choreography |
| 4 | **SDF shape algebra** | `sd_circle`, `sd_box`, `smin`, union/intersect/subtract as scalar builtins composed by users | pure arithmetic Simon already has; per-pixel cost is host rendering, not kernel | graphics, generative art, collision-ish queries, masks for music visualisation |
| 5 | **Seeded deterministic PRNG** | `rand_seq(seed, n)` (splitmix32-class) returning `list<num>` | ~10 LOC; fully deterministic cross-host | generative music/art with reproducibility — fits Simon's determinism founding principle; *reject* ambient `random()` |
| 6 | **Exact rationals for discrete ratios/time** | `rat` as a `{n, d}` record library (BigInt unavailable in-kernel today → this is a *host/library* or future-kernel candidate; scoped to pattern scale, never inner loops) | 2.1M adds/s; exact equality | rhythm, pitch ratios, loop boundaries, frame timing |
| 7 | **2D rotors** | `{s, xy}` rotor + `rotate2` builtin family (records over `num`) | 20 LOC prototype; ~10× specialised-matrix arithmetic — acceptable outside inner loops | turtle/2D graphics, animation transforms; replaces ad-hoc sin/cos pairs and composes reflections uniformly |

## Proposed compact foundation (the deliverable in one paragraph)
Simon's mathematical core should be: **scalar `num` + three algebras over existing values — (a) a sequence/pattern algebra on lists, (b) a field/shape algebra (SDF) on scalars, (c) a derivative/rotor pair of small record algebras (`{v,d}`, `{s,xy}`) — plus named symplectic stepping and seeded randomness, with rationals at the discrete-time boundary.** That is roughly 100–150 lines of builtins total, every item `describe()`-able, fuel-accountable, deterministic, and shared across graphics, music, animation and simulation. Category theory informs the *design* (everything composes; `map`/`fold` are the interface) without entering the runtime.

## Rejected alternatives (with reason)
- **Full geometric / conformal GA**: 32-component multivectors, representation-dominated cost; Simon has no 3D workload yet. Revisit only with a 3D lane, and then via *specialised generated code*, not a generic engine.
- **Reverse-mode AD / autodiff tapes**: conflicts with bounded, inspectable, fuel-metered plans.
- **General constraint solver (SAT/SMT/LP)**: dwarfs the kernel; dual-number local descent covers the creative-tuning cases found.
- **Posits/unums, exact real arithmetic**: no JS/hardware support; breaks interoperability; floats + intervals-at-the-boundary suffice.
- **Persistent homology / DEC**: need mesh/complex machinery Simon lacks; no Round-1 workload.
- **Ambient (unseeded) randomness and general distribution zoo**: violates determinism; seeded streams only.
- **Runtime dimensional units**: worthwhile but is a checker/type-system change — handed to the language lane as a question, not smuggled in as a library.

## Questions for the other research disciplines
- **Graphics lane**: is host rendering per-pixel (making SDF evaluation host-side) or vector/capability-based (making SDF a *planning-time* mask)? This decides rank 4's placement.
- **Music lane**: are pitch/timing ratios (just intonation, Euclidean rhythm) first-class in your patterns? If yes, rationals (rank 6) rise; if tempered floats suffice, they fall.
- **Language/semantics lane**: would a checker-level units/dimensions annotation (no runtime cost) be acceptable scope for SIMON-003+? And can `describe()` surface integrator *names* so AI authors stop hand-rolling Euler?
- **Systems lane**: BigInt in the kernel — acceptable for a bounded rational type, or must rationals stay host-side given browser/Node purity rules?
- **Interaction lane**: does creative tooling want *live derivatives* (sliders with sensitivity) — the killer app that would promote rank 1 above all?

## Limitations
Prototypes run in Node, not inside Simon's fuel-metered evaluator; in-Simon costs (fuel per op, allocation limits) are Hypothesis until a builtin is trialled. Benchmarks are single-run indicative figures. Rational/rotor recommendations assume record-of-`num` encodings validate under the existing checker (they are ordinary records — low risk, unverified in-kernel).

# SIMON-BABY-CONNECT-001 — Simon Baby Connect (Stage B Implementation Packet)

- **PACKET ID:** `SIMON-BABY-CONNECT-001`
- **OWNER:** Existing Logic research agent
- **PARENT / BASE:** `creative/baby-collection` (after Antigravity Step 0 lands `src/cartridge/` + `src/baby/shared/contracts.ts`)
- **TARGET BRANCH:** `baby/connect-001` (dedicated worktree)
- **AUTHORITATIVE REFERENCES:** [`docs/SIMON-BABY-001.md`](../../SIMON-BABY-001.md), [`docs/baby/ARCHITECTURE.md`](../ARCHITECTURE.md), [`docs/baby/REUSE_AND_OWNERSHIP.md`](../REUSE_AND_OWNERSHIP.md), `research/logic/` (`c49c613`), `src/core/types.ts`, `src/library/`, `exhibit/lib/shared-clock.ts`

## OBJECTIVE

Build **Simon Baby Connect** (`baby.connect`), the typed digital patchbay, shared rational time/conversion engine, universal modulation router, and cartridge patch serializer that lets components from `baby.sound`, `baby.graphics`, and `baby.maths` plug together cleanly and deterministically.

## SCOPE

- **Typed Digital Patchbay** (`src/baby/connect/`):
  - Immutable patch graph model (`PatchGraph`, `Node`, `Wire`, `ModulationRoute`, `Timebase`).
  - **5-point compatibility validator**:
    1. `isAssignable(src.simonType, dst.simonType)` using `src/core/types.ts` directly (no competing type system).
    2. `signalKind` match or explicit adapter.
    3. `unit` match (no silent unit coercion).
    4. `rate` match (or `static`, or explicit rate adapter).
    5. Authority & taint check (refuse `tainted: true` inputs at privileged sinks without sanitization).
  - Return actionable diagnostics (`SIGNAL_MISMATCH`, `UNIT_MISMATCH`, `RATE_MISMATCH`, `SUGGESTED_ADAPTERS`) via `diagnoseWithContract()`.
  - **Routing & Cycle Safety**:
    - 1->N fan-out (immutable copy), N->1 explicit combiners (`merge_events`, `mix_scalar`, `compose_scene`).
    - Static cycle detection rejecting combinational loops (`CYCLE_WITHOUT_DELAY`); permit feedback only via explicit bounded `connect.delay` / `connect.state` (`delaySteps >= 1`, finite bound).
  - **Bounded Buffering & Ordering**:
    - Bounded event queues (default `capacity: 1024`, `overflowPolicy: "reject" | "drop_oldest" | "drop_newest"`), `AbortSignal` cancellation, deterministic tie-breaking `(timeRat, priority, sourceNodeId, eventIndex)`.
- **Shared Timebase & Universal Modulation**:
  - Exact rational `Timebase` conversions (`bars:beats <-> beats <-> seconds <-> ticks <-> samples <-> frames <-> steps`) with explicit rounding (`floor` default).
  - Deterministic topological evaluation of `ModulationRoute` (`add | mul | replace | bipolar_scale`, smoothing, mandatory `clamp: true`).
- **Inspection & Cartridge Integration**:
  - `connect.analyse_patch(graph)` emitting a routing/execution `AnalysisReport` (topology, active adapters, delay/cycle inventory, queue bounds, budget summary).
  - Serialize/deserialize `PatchGraph` + `Timebase` + `ModulationRoute[]` cleanly into `simon.cartridge.v1` `initialState`.

## AUTHORITY & WRITE BOUNDARIES

- **Exclusive write paths:** `src/baby/connect/*`, `tests/baby_connect*.test.ts`, `examples/baby/connect/*`.
- **Forbidden:** Do not edit `src/core/`, `src/baby/shared/`, `package.json`, or other frameworks' directories. Request shared-contract changes via GitHub issue `#4`.

## SHARED INTERFACE OBLIGATIONS

- Implement the exact patchbay, `Timebase`, `ModulationRoute`, and `AnalysisReport` contracts defined in `docs/baby/ARCHITECTURE.md` §§3–5.
- Register local contracts via an exported `BabyFrameworkContribution` (`pureLibraries`, optional `capabilities`, `overlays`, `docs`, `examples`) conforming to `src/baby/shared/contracts.ts`; Antigravity exclusively wires central `src/library/` registration and `package.json` exports.
- Never silently coerce units/rates or grant capabilities.

## DEPENDENCIES

- `src/core/types.ts`, `src/core/rational.ts`, `src/stdlib/time.ts`, `src/library/`, `src/cartridge/`.
- Connects components from `baby.maths`, `baby.sound`, and `baby.graphics` via `PortSpec` contracts without hardcoding framework internals.

## MINIMUM USEFUL FIRST IMPLEMENTATION

A standalone patchbay & time/modulation engine that can:
1. Validate, route, and execute a multi-node patch graph with at least one rate/unit adapter, one `ModulationRoute`, and one fan-out.
2. Reject unit/rate mismatches (with adapter suggestions), combinational cycles without delay, and queue overflows.
3. Convert deterministically across beats, seconds, 48 kHz samples, and 24 fps frames, and round-trip patch state through `simon.cartridge.v1`.

## DEMONSTRATION & ACCEPTANCE

- Unit & integration tests (`tests/baby_connect*.test.ts`) verifying: 5-point compatibility checks, adapter insertion, cycle refusal vs bounded delay feedback, deterministic event tie-breaking, queue overflow & cancellation, `Timebase` conversion exactness, cartridge round-trip, and Layer C `ExecutableExample` checks.
- Browser + Node purity, zero runtime dependencies.

## EXPLICITLY DEFERRED (Stage C)

- External host connectors (MCP, HTTP, WebSocket, MIDI, OSC, serial, files) with host-held credentials.
- GUI patchbay editor.
- Multi-threaded worker wave execution and reconciling `src/compute/` `MAY_FAIL` flags (tracked separately).

## CONSTRAINTS

- Clean-room MIT code only; zero runtime dependencies.
- Do not invent a second type system or parallel module registry.

## ATTENTION

Escalate on GitHub issue `#4` if any adapter signature or `Timebase` field in `src/baby/shared/contracts.ts` needs adjustment during integration.

## COLLABORATION

Per [`docs/baby/REUSE_AND_OWNERSHIP.md`](../REUSE_AND_OWNERSHIP.md) §2.1, collaborate directly and economically with peers (Switchboard if operational, GitHub issue `#4` for durable record) while respecting write boundaries:
- **Connect ↔ Maths, Sound, Graphics:** continuous interoperability, typed sockets, adapters, and shared timing.

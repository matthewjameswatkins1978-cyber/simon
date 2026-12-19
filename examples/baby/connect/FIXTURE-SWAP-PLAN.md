# baby.connect — fixture swap plan for Antigravity integration

When the shared wire-shape delta lands and real peer components are wired, swap
SHA-pinned fixtures in this order. Each swap is a test-only change (no engine
code changes expected).

## 1. Sound contracts (already parity-verified at `3e993e4`)

**Files:** `tests/baby_connect_demo_integration.test.ts`, `tests/baby_connect_peer_shapes.test.ts`

**Current:** SHA-pinned mirror of `baby.sound.groovebox` / `baby.sound.synth_voice` ports (byte-identical to `origin/baby/sound-001` contracts at `2477a35`).

**Swap:** Replace fixture component definitions with imports from `../src/baby/sound/contracts.js` (once Antigravity wires `BABY_SOUND_CREATIVE_CONTRACTS`). No port changes expected.

## 2. Maths `osc_node` contract (BLOCKED — no patch contracts yet)

**Files:** `tests/baby_connect_demo_integration.test.ts`, `tests/baby_connect_peer_shapes.test.ts`

**Current:** SHA-pinned fixture `baby.maths.osc_node@normalized` (and `@bipolar` variant).

**Swap:** When maths declares `CreativeComponentContract` for `osc_node`, replace fixture with the real contract. Also resolve the unit question (`normalized` vs `bipolar`) — both paths are wired in the validator.

## 3. Graphics contracts (already probed at `7fc76f4`)

**Files:** `tests/baby_connect_graphics_probe.test.ts`

**Current:** Exact mirror of `baby.graphics.ink_hatch` (byte-identical to `origin/baby/graphics-001` index.ts at `7fc76f4`).

**Swap:** Replace fixture with imports from `../src/baby/graphics/index.js` (once Antigravity wires `BABY_GRAPHICS_CREATIVE_CONTRACTS`). No port changes expected.

## 4. Shared wire-shape delta (BLOCKED — Antigravity owns)

**Files:** `src/baby/connect/builtins.ts` (`TYPE_CONNECT_EVENT`), `src/baby/connect/scene-type.ts` (`TYPE_CONNECT_SCENE`)

**Current:** Provisional closed records mirroring peer shapes.

**Swap:** When the shared delta lands, replace provisional types with shared exports. `TYPE_CONNECT_SCENE` is structurally identical to `std.scene` — the swap is a type import change.

## Verification after each swap

```powershell
npm test  # all 359 tests must pass
node examples/baby/connect/demo.mjs  # full lifecycle green
```

Then re-run `tests/baby_connect_demo_integration.test.ts` against real components
and verify the Harmonic Engraving fixture produces identical trace hashes.

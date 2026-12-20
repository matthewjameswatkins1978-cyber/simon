# Simon Portable Cartridge API (`simon-lang/cartridge`)

`simon.cartridge.v1` is a small, self-contained, JSON-serializable bundle format for moving verified Simon creative programs across hosts (Creative Console, REPL sessions, embedded Toolglass exhibits) with zero ambient authority.

## 1. Cartridge Schema (`simon.cartridge.v1`)

A valid cartridge JSON object contains:

- `schema`: `"simon.cartridge.v1"`
- `metadata`: `{ title, author, license, description?, version?, tags?, frameworks? }`
- `source`: Simon entry program source (`<= 32,768` UTF-8 bytes by default)
- `modules`: array of pinned local module dependencies `{ moduleId, version, source, sourceDigest }` where `sourceDigest === "sha256:<hex>"`
- `libraries` *(optional)*: required optional pure library IDs (e.g. `["std.music_voicing"]`)
- `capabilities`: `{ required: string[], optional?: string[] }` — **declarations never grant authority**; the host must explicitly grant every capability used
- `presentation`: `{ entryEvent, canvas?: { width, height, background? }, role?: "reference" | "exhibit" | "pure" | "console" }`
- `resources` *(optional)*: requested bounds `{ maxFuel?, maxAllocations?, maxActions?, maxStateBytes?, maxActionPayloadBytes?, maxCallDepth? }` — **clamped with `Math.min(hostLimit, requestedLimit)`** so cartridges can never escalate host limits
- `seed`: non-negative safe integer for deterministic randomness
- `initialState`: bounded JSON-safe initial state (`<= 32,768` bytes)
- `assets`: map of named bounded assets `{ mimeType, encoding: "utf8" | "base64" | "json", data, sha256, bytes }`

## 2. Trust Boundary & Core API

```ts
import {
  importCartridge,
  exportCartridge,
  validateCartridge,
  inspectCartridge,
  loadCartridge,
  loadCartridgeIntoSession,
  exportSessionToCartridge,
} from "simon-lang/cartridge";
```

1. **Pure Inspection & Validation (Zero Execution):**
   - `importCartridge(jsonText, limits?)` checks raw byte size before `JSON.parse`, rejects prototype-pollution keys and lone UTF-16 surrogates, verifies schema version, module `sourceDigest` hashes, asset `sha256` + byte counts, and size limits.
   - `inspectCartridge(cartridgeOrJson, limits?)` returns metadata, presentation, requested capabilities, module digests, and asset summaries without checking or running code.
2. **Host-Gated Loading (Zero Side Effects):**
   - `loadCartridge(cartridgeOrJson, { manifest, grants, executors?, libraries?, limits? })` verifies:
     - every `libraries` entry is loaded on the host (`MISSING_LIBRARY` otherwise);
     - every `capabilities.required` entry exists in `manifest` and is explicitly permitted in `grants` (`UNAUTHORIZED_CAPABILITY` otherwise);
     - `source` type-checks cleanly against pinned `modules` (`MODULE_HASH_MISMATCH` / `MISSING_DEPENDENCY` / `CHECK_FAILED`);
     - the checked program uses **no capability absent from `capabilities.required`/`optional`** (`AUTHORITY_SMUGGLING`).
   - Returns a `LoadedCartridge` with `planEvent(event, payload?, state?)` and explicit `runEvent(event, payload?, state?)`. Loading **never** executes effects.
3. **REPL & Console Integration:**
   - `loadCartridgeIntoSession(manager, cartridgeOrJson, opts)` validates via `loadCartridge` first, then opens a REPL session with the cartridge's pinned `ModuleResolver` and defines its source.
   - `exportSessionToCartridge(manager, sessionId, opts)` exports a committed REPL session back into a validated `simon.cartridge.v1` JSON bundle.

## 3. Foundation for Baby Frameworks

The cartridge format intentionally stays thin so Matthew's four lightweight convenience layers—**Simon Baby Graphics**, **Simon Baby Sound**, **Simon Baby Maths**, and **Simon Baby Connect**—can target one portable bundle contract without inventing four separate runtimes:

- **Baby Graphics / Sound / Maths** compile or emit ordinary Simon source + pinned helper modules using `std.gfx`/`std.scene`/`console.*`, `std.music`/`std.pattern`/`audio.render_wav`/`console.play_tone`, and `std.math`/`std.rand`.
- **Baby Connect** dispatches host events (`loadCartridge` -> `planEvent` -> `runEvent`) and routes `presentation` metadata and `assets` across Creative Console, REPL, or embedded Toolglass hosts under explicit host grants.

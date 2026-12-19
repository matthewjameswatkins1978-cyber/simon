# baby.connect examples

Runnable, deterministic demonstrations of Simon Baby Connect (typed digital
patchbay). Everything here is pure data + the `src/baby/connect/` API: no host
authority, no network, no runtime dependencies.

## Contents

- `demo.mjs` — end-to-end patch lifecycle: build and validate a multi-node graph,
  inspect compatibility, insert an explicit adapter, run deterministic execution
  with bounded feedback and universal modulation, record + verify replay, and
  round-trip a Baby project through the accepted cartridge schema.
- `demo.simon` — a checked Simon program used by the Layer C examples
  (`BABY_CONNECT_CONTRIBUTION.examples`); verified by `tests/baby_connect_contribution.test.ts`.

## Run

```powershell
cd F:\Projects\simon-baby-connect
npm run build
node examples/baby/connect/demo.mjs
```

The demo prints the `AnalysisReport`, per-wire explanations, execution trace
hashes (two identical runs), and the saved/reloaded project summary. It exits
non-zero if any step fails.

## Notes

- Units/rates are never silently coerced: incompatible wires are refused with
  `suggestedAdapters` and repaired only by explicit adapter insertion.
- Feedback is legal only across bounded `connect.delay` / `connect.state` nodes.
- Queue overflow policies are explicit; `reject` refuses before any node runs.
- Cartridge capabilities are requests; grants are host-owned and checked at the
  run boundary. Media handles are transient and never persisted.

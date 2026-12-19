# baby.connect — verification checklist for Antigravity review

Run these commands in order to verify Connect's implementation. All must pass.

## 1. Build and full test suite

```powershell
cd F:\Projects\simon-baby-connect
npm test
# Expected: 359/359 pass, 0 fail
```

## 2. Runnable demo (full lifecycle)

```powershell
node examples/baby/connect/demo.mjs
# Expected: all 8 sections green, "demo complete."
```

## 3. Acceptance criteria spot-checks

| Criterion | Command | Expected |
|---|---|---|
| Compatibility paths | `node --test dist/tests/baby_connect_graph.test.js` | 17/17 |
| Adapter behaviour | `node --test dist/tests/baby_connect_adapters.test.js` | 8/8 |
| Cycle safety | `node --test dist/tests/baby_connect_graph.test.js` (cycle tests) | pass |
| Feedback bounds | `node --test dist/tests/baby_connect_execute.test.js` (delay tests) | pass |
| Deterministic scheduling | `node --test dist/tests/baby_connect_pipeline.test.js` | 4/4 |
| Queue overflow | `node --test dist/tests/baby_connect_execute.test.js` (overflow test) | pass |
| Cancellation | `node --test dist/tests/baby_connect_execute.test.js` (cancel test) | pass |
| Project round-trip | `node --test dist/tests/baby_connect_project.test.js` | 13/13 |
| Denial before effects | `node --test dist/tests/baby_connect_demo_runner.test.js` | 5/5 |
| Invalid/drifted pins | `node --test dist/tests/baby_connect_project.test.js` (pin tests) | pass |
| Transient handles | `node --test dist/tests/baby_connect_project.test.js` (handle tests) | pass |
| Unauthorised host connections | `node --test dist/tests/baby_connect_demo_runner.test.js` (capability test) | pass |

## 4. Integration readiness

| Item | Status | Evidence |
|---|---|---|
| `runConnectDemo` runner | Ready | `demo-runner.ts`, tested in `demo_runner.test.ts` |
| Fixture swap plan | Ready | `examples/baby/connect/FIXTURE-SWAP-PLAN.md` |
| `BABY_CONNECT_CONTRIBUTION` | Exported | `index.ts`, tested in `contribution.test.ts` |
| `repairWires` (batch repair) | Exported | `index.ts`, tested in `edge_cases.test.ts` |
| `guidanceForPatch` (diagnoseWithContract shape) | Ready | `guidance.ts`, tested in `guidance.test.ts` |
| Peer socket fixtures | SHA-pinned | `demo_integration.test.ts`, `peer_shapes.test.ts`, `graphics_probe.test.ts` |

## 5. Open questions (need Antigravity input)

1. **Maths patch contracts:** `osc_node` has no declared ports. Fixtures stand in.
2. **Maths `ControlSignal` unit:** `normalized` vs `bipolar` — both wired, need confirmation.
3. **`implDigest` stability:** graphics uses `fn.impl.toString()` — confirm intended guarantee.

# POST · Terminal A development preview

From the repository root with Node 24, run `npm ci`, `npm run build:exhibit`, then `node post/serve.mjs`. Open http://127.0.0.1:47821/post/index.html on that computer. The server is loopback only. Closing it stops serving files. Only the layout preference survives a reload.

## Try it

Enter `fn twice(x: num) -> num { x * 2 }` then `twice(9)`. Switch to Split to see definitions. Click Connect test harness and Hand over prompt. In the local harness send `twice(missing)`, wait for the visible draft acknowledgement and submit. Repair with `[1, twice(3), 4]` to see three bars. Press Esc in the terminal to reclaim. Run `twice(9)` again.

The trusted same-origin popup exercises a private MessagePort. This is a test peer, not a third-party isolation boundary. Never serve untrusted code on this origin. Each grant allows up to 100 ordered messages and 12 pure requests over 90 seconds. The version and sequence must match. Acquisition is explicit. The worker owns evaluation. No assistant definition writes or host effects. Stop reopens the worker from the latest definitions and loses worker undo history. Display history holds 64 submissions.

## Development receipt · 21 December 2026

Branch post/terminal-a, runtime revision 81c98a3c2a83746e0ca7a39f3a0459348622f485, based on SIMON v0.1.0 at 97940851e41d95d380c350f68196e0b6664bdaec. POST is isolated under post/. No runtime dependencies added.

- Windows, AMD Ryzen 9 3900X, Node 24.22.3, headless Chrome 159.0.8154.60. Run `node post/model.test.mjs` and `node post/browser.test.cjs`. Tests use an existing Playwright installation via PW pointing to its module directory. Real worker returned 18 for twice(n) before and after takeover, diagnosed missing, and evaluated the repaired list to [1,6,4]. The browser checked the bar count and preserved draft. An initial exploratory fixture using number failed as expected for an unknown type. Corrected to num.
- Inherited suite initially 797/798 due to missing velvet_funk exhibit. After `npm run build:greyhound` then `npm test`, 798/798 passed. This suite covers SIMON independently of the POST browser tests.
- Gzip estimate using Node gzipSync per file on locally rebuilt exhibit worker (121635 bytes), app (3462), model (1049), CSS (889), HTML (997). Total 128032 bytes. Excludes separately requested harness. Local server sends uncompressed bytes.
- With server running, use `node post/measure.cjs` with the same PW setting. Local no-store navigation to Run enabled over 20 loads p50/p95/max 78.2/135.7/188.4 ms. For 100 additions per setting, synthetic click through one animation frame after observing Run enabled, measured 33.3/33.5/37.4 ms normally and 33.0/33.3/34.6 ms at requested 4x CPU throttle. Zero result mismatches. Retained 64 rows. Frame quantization dominates. These are software observations, not physical latency or a cached-start certification.

## Open acceptance work

Verify real Lucy integration, independently exercise takeover during computation, recovery and disconnect, expand accessible structured formatting and command parity, and verify sustained memory and cold/cached behavior on other hosts. No release, live device or performance-stage qualification. Milestones B/C remain separate.

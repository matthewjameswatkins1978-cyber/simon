# GREYHOUND — Simon Cartridge Player
## Technical specification 0.1 · Proposed for Matthew's approval · 19 December 2026

**Purpose:** Make Simon a living part of Toolglass: tiny interactive artworks, musical experiments, simulations and games that run inside ordinary editorial pages. Greyhound is a player, not a new language, game engine, DAW or document platform.

**Design principle:** *Fast off the mark. Almost invisible when standing still.* Measure startup, frame work, memory, bandwidth, energy and actual reader responsiveness together. Do not optimise one impressive benchmark while degrading the magazine.

**Authority:** Matthew Watkins · design/coordinator Lucy · remain on an isolated implementation branch after approval; no publication/DNS/service purchase or main merge authorised by this specification.

## 1. Technical scorecard (proposed acceptance targets)

| Parameter | Greyhound 0.1 target |
|---|---|
| Platform | Responsive browser player in Toolglass static pages; desktop and phones |
| Runtime | Existing Simon TypeScript/JS interpreter, existing cartridge v1; no mandatory dependencies |
| Hosting | Static HTTPS files, no per-reader server execution, subscription, telemetry or AI calls; £0 incremental recurring cost target, subject to checked hosting limits |
| Idle article | Poster, title/description, native Load/Play control and fallback; no worker, audio context, cartridge request or executable player bundle until explicitly activated |
| Generic page-side enhancement | ≤5 KiB gzip incremental JavaScript; zero framework additions; no Greyhound JS added to non-exhibit routes |
| Active basic player | ≤100 KiB gzip total incremental executable transport (shell, worker, actual imported runtime and libs, excluding cartridge/media). Aim ≤80 KiB. No double-count omission |
| Active cross-media player | ≤180 KiB gzip initial total executable transport (target ≤150 KiB); optional packs only on demand by trusted build manifest. Overrun requires measured justification, not a silent raised ceiling |
| Basic activation | On reference 4× CPU-throttled Chromium: p95 ≤250 ms from available cached bytes to first usable scene; ≤1.5 s click-to-ready cold at 10 Mbit/s, 100 ms RTT, excluding separately disclosed large media |
| Audio start | Already-buffered playback p95 ≤150 ms from explicit Play; report first-play download/decoding separately |
| Input response | p95 ≤50 ms to accepted control response during admitted live exhibit; no player-attributable main-thread task >50 ms during steady reference playback; assess whole article separately |
| Graphics | 60 Hz presentation target on qualified simple exhibit, 30 Hz deliberate reduced-quality mode; ≤8 ms p95 player main-thread render/control work per presented 60 Hz frame |
| Audio | Existing 48 kHz source/reference rendering; device may resample; no claim of hard real-time playback. No audible scheduler underruns in measured admitted 5-minute run |
| AV synchronization | Measured |skew| p95 ≤1 video frame plus documented device-output uncertainty (target ≤25 ms on measured wired reference setup); include pause/resume/seek and signed drift; no claim of subjective or hardware sync from software timestamps alone |
| Working set | Logical owned buffers ≤32 MiB for a basic active exhibit; ≤64 MiB cross-media, checked before allocation; report observed JS/renderer memory separately where available (not a hard browser heap guarantee) |
| Concurrency | One active exhibit / dedicated computation worker / audio context per article by default; dispose previous instance before activating another |
| Browser baseline | Current stable Chromium, Firefox and Safari on desktop; Android Chrome and iOS Safari actual-device tests for public release; graceful fallback everywhere else |

Numbers are **proposed engineering targets, not observed Greyhound measurements**. Simon's earlier integrated builder receipt reported runtime 47,767 B gzip, embedded 44,220 B, coreHost 54,552 B and cartridgeTooling 53,130 B. These are separate bundle measurements, not additive measurements of a finished Greyhound package. Establish actual network waterfalls and cold/warm timings before promising any sizes or speeds.

## 2. Reuse and research

### Current project inventory
Pinned starting reference `cd691d4140fa7dc26969cd735cae635b19fe9ba6` on `creative/baby-collection` (fetch the latest accepted integration before implementing). The accepted cartridge API already implements bounded import/inspect, pinned module digests, validated library/capability declarations, clamped resource limits and pure load/check, followed by explicit plan/run. It preserves ordinary Simon source.

Reuse:
- `src/cartridge/{schema,codec,loader}.ts`, and the documented `simon.cartridge.v1` schema, not a parallel cartridge interpreter.
- `exhibit/lib/{bounded-runner,embed,shared-clock,audio-gate,lookahead-scheduler,safe-dom}.ts` and `scripts/build-exhibit.mjs` (esbuild is already a development dependency).
- Existing Baby Graphics descriptors/rendering, Baby Sound bounded synthesis/score rendering, Baby Maths deterministic controls and Baby Connect contracts/adapter identity, if and only if the exhibit needs them. Build-only/node-specific demo pipelines are not browser modules.
- Toolglass currently uses a static export (Next configuration `output: 'export'`, Vinext build and GitHub Pages deploy workflow). Add a small reusable article embed component, not a second frontend application.
- Audit the actual worker runner before reuse: its current response handling casts `msg.value` rather than fully validating a typed response; its payload-size check counts JSON code units rather than UTF-8 bytes and has a smaller 64 KiB cap than the cartridge codec. Preserve bounded cancellation and request identity; qualify a single common typed admission path and explicit limited binary transfer, not a blanket limit increase. Inspect shared-clock capping/seek semantics: refuse out-of-budget timelines rather than silently truncating a piece. Safe DOM limits must apply before any expensive building/rendering.

### Candidate approaches
| Approach | Decision and reason |
|---|---|
| TIC-80/PICO-style cartridge + tiny player | Borrow the developer workflow and explicit limits, not an emulator or asset/code system. TIC-80 provides strong precedent for portable cartridges packaged into a player. |
| Standard JavaScript plus dedicated Web Worker, native Canvas/SVG and Web Audio | **Choose.** Reuses Simon, existing build tooling, transferable buffers, browser scheduling, audio output and accessible HTML controls. Smallest integration risk and easiest independent verification. |
| OffscreenCanvas | Optional measured optimisation for busy animated raster exhibits; feature-detect. Retain simpler bounded main-thread rendering of small scenes; no non-standard commit API. |
| AudioWorklet | Optional later for a proven need for continuous low-latency synthesis. First release uses already-rendered short clips and/or existing bounded scheduler. Never execute the Simon interpreter in audio callback. |
| WASM / bytecode VM | Defer. Measured hot kernel may justify a small WASM module in future; rewriting Simon now adds build/validation/compatibility complexity and no demonstrated startup benefit. |
| Game engine, JS sandbox via eval, generic embedded web app or React player runtime | Reject: unnecessary dependencies, duplicated authority paths and larger payloads. Toolglass existing framework can mount the placeholder; Greyhound remains framework-independent. |
| Pure video/audio/static image | Good fallback and optional precomputed acceleration; not sufficient alone. At least one initial exhibit must execute checked Simon interactively inside Greyhound. |

Research is architectural, not a comparative benchmark or claim of superiority. No external code copied or dependency added.

## 3. Minimal architecture

```text
TOOLGLASS ARTICLE (ordinary HTML, poster, caption, Load / Play)
       │ user activation: acquire exclusive playback lease
       │ bounded same-site fetch, explicit SHA-256 pin
       ▼
GREYHOUND FRAME — isolated public static player origin
    transport/UI ── clock ── safe render ── opt-in audio
       │ typed private MessagePort / bounded messages
       ▼
    Dedicated Worker (one per active instance)
    import/validate → check/link once → planEvent
    deterministic state → bounded output + next state
       │
       └─ optional trusted Baby packs (selected by pinned profile)
```

Separate the **read**, **prepare**, and **run** phases. Poster/description survive no JavaScript, denied permission, unsupported device and local runtime failure. Load only when the reader asks; use viewport observation for cheap pause/disposal, not an excuse to eagerly load. Reuse page-wide static executable URLs keyed by immutable build hash; browser cache may share bytes across exhibits/pages, but no shared mutable execution state.

### Three modes, one semantic contract
1. **Static fallback:** image, accessible description, ordinary audio link or transcript as appropriate. No executable Simon; label accurately.
2. **Live cartridge:** import, validate, check/link once and then execute bounded event plans in the worker; actual user controls can change state and visible output. No parse or full re-check each frame.
3. **Prepared cross-media:** editorial build precomputes expensive audio/geometry/analysis, deposits versioned content-pinned media alongside cartridge; at playback load bounded outputs and use live checked Simon for controls or mathematically driven visuals when required. Changes to a precomputed parameter invalidate affected artifacts; show that recomputation may take time, not fake live response. This is the quickest way to publish high-quality Baby Sound/Baby Graphics pieces without demanding their expensive offline synthesis on every phone.

No separate editor/player format. Future Playground and Simon Says may reuse the same worker/API under different explicit host policy; neither is in 0.1.

## 4. Package / format / mounting contract

Keep existing `simon.cartridge.v1`. Default raw size cap 262,144 bytes, entry source ≤32,768 UTF-8 bytes, ≤16 pinned modules and ≤98,304 total module bytes, ≤16 embedded assets each ≤32,768 and ≤131,072 total asset bytes, initial state ≤32,768 bytes, max capabilities 32 and libraries 16. Effective Greyhound host limits may be tighter; declarations never grant resources or authority. Verify raw bytes before JSON parsing, strict UTF-8, depth/count limits, schema/forbidden keys, module and asset hashes, then trusted library manifest, grants and static checking. Use existing codec's canonical digest; raw file hash and canonical digest are distinct. Hashes verify integrity relative to trusted publication data; they are not signatures or proof of trust.

**Small additional editorial descriptor**, proposed name `greyhound.exhibit.v1` (not a change to cartridge schema):
- title, accessible description, attribution/licence, poster URL and dimensions, caption/fallback;
- pinned player build/profile version, cartridge path + raw SHA-256 and canonical digest, expected content bytes;
- optional prepared media entries: relative approved path, raw digest, UTF-8/binary bytes as appropriate, allowed media type, dimensions/channel/sample count, duration and deterministic derivation identity (cartridge digest, manifest, seed, render settings, input/output pin);
- supported controls drawn from validated types (enum/bounded number/bool, label, initial value, event); no JavaScript, markup or executable URL;
- requested presentation mode and explicit maximum admitted playback dimensions/rate/duration. Host policy caps all fields.

Editorial descriptor lives with article content under version control. Media lives in existing static publish tree and is pinned in descriptor, **not a loophole allowing oversized embedded assets**. Initial prepared-media admission proposed ≤8 MiB total encoded bytes per exhibit, audio ≤30 seconds / two channels / 48 kHz reference; ≤16 MiB logical decoded audio allocation and still/raster output ≤2 million pixels. Check decoded bounds before allocating; reduce complexity or use a qualified streaming profile later, don't raise cartridge limits. Use lossless source WAV for short music where practical, separately measured compressed delivery if appropriate. Distinguish decoded/browser resampled delivery from reproducible source WAV. No remote URL or asset references in guest execution. Explicit build-time derivation record prevents stale media silently disagreeing with source.

Public host API concept: `mount(element, approvedDescriptor, hostPolicy) → PlayerHandle`; operations load/play/pause/stop/reset, supported seek and supported control changes, status/dispose. State: poster → loading → ready → playing ↔ paused → stopped / refused / failed → disposed. Abortable loads, revision/incarnation-tagged responses, bounded single outstanding work item, no automatic catch-up storm, no runtime reinitialisation every frame. Reopening or reset from verified immutable cartridge and initial state; seek is enabled only when actual bounded checkpoint/replay or prepared timeline supports it. Refuse unsupported controls with useful explanation.

## 5. Isolation and authority

The browser is a high-stakes trust boundary; a worker alone is a responsiveness mechanism, not a complete permission sandbox.

- Preferred player deployment is a **separate, credential-free HTTPS static origin** (verify actual final origin after redirects, no magazine credentials/cookies, no other untrusted content served there). Embed with minimal iframe sandbox tokens (scripts; same-origin only on the genuinely distinct origin if required for worker/audio/resource APIs). Never combine scripts and same-origin on the magazine origin. No navigation, popups, forms, downloads, camera, microphone, location, payment or clipboard grants. No ambient parent DOM access.
- Use current static hosting if a genuinely separate origin is available at no incremental recurring charge; verify rather than assume. If not, qualify an opaque sandboxed frame with packaged trusted script and self-contained Blob worker as alternative, including real cross-browser testing. Do not weaken to an unsandboxed same-origin player to meet a deadline. If neither isolation profile works, hold public live mode and use static fallback. No DNS or account changes without authority.
- Strict CSP for trusted player shell: default deny; only pinned local build scripts; no eval/Function/inline guest script; no object/frame/form/navigation from guests; permit only required worker and image/audio blob mechanisms. Prefer HTTP CSP on actual worker/shell responses; where static hosting cannot set headers, use valid meta CSP for supported directives, verify effective limits and Blob worker inheritance. Meta cannot implement frame-ancestors or CSP sandbox; enforce iframe sandbox in host markup. A static URL worker may not inherit the document's network CSP; prove restrictions in the deployed path or use a self-contained trusted Blob worker with qualified inherited policy. Do not claim controls that the actual host cannot implement.
- Fetch descriptor/cartridge/prepared assets only through trusted host loading, allowlisted exact relative paths, bounded streaming byte counts independent of Content-Length, verified MIME, pin checks, final URL/redirect validation, no credentials, no user-specific data. Pass bytes/records, never arbitrary URL privileges. No cartridge-authored JS, eval, worker source, dynamic imports, network, storage or MCP. Optional libraries compile into approved profile bundles; no arbitrary third-party JavaScript library downloads.
- Parent/child handshake: verify exact expected origin and frame/window identity, use versioned MessageChannel; opaque alternative requires exact window identity plus fresh unguessable nonce and transferred private port (initial wildcard only if necessary, never secrets/grants). Bound and validate sent/received message types, sizes, revisions, event order and rate. Reject unexpected responses; stale messages cannot change current playback. Terminate on protocol failure/timeouts.
- Worker produces typed plans, host validates complete plan and all resource/capability checks before effects. Reuse accepted host runner, media registry/domain/expiry/pin validation and explicit grants; do not reimplement with unchecked dispatch. Restrict outputs to known bounded scene/audio/control descriptors. No HTML insertion or active SVG, external href/url, filters, event attrs, foreignObject or arbitrary CSS; raster only from validated declared assets/typed buffers. Use safe-dom allowlist/Canvas commands, text nodes. Abort operation atomically where applicable, stop/dispose side effects on failure; do not promise impossible rollback of already played audio.
- Never execute a cartridge merely because content exists on GitHub. Publish approved pinned inputs only. Reader-submitted cartridges arrive through editorial inspection/qualification; no arbitrary file upload or shared execution service in 0.1.

## 6. Timing, graphics and economy

Use one logical rational/media timeline. At runtime audio output is master during audible playback (correlate AudioContext timing to performance time using getOutputTimestamp when available; explicitly label fallback estimates). Visual frame chosen from that playhead, not an increment-per-frame counter. Silent visual-only mode uses monotonic host time; deterministic Simon event log records logical event timestamps/seed, not wall clock. Keep declared timeline and actual media duration consistent. No full rendering at audio sample rate. For prepared short audio, decode/prepare only on user activation, schedule using native Web Audio, track offset on interruption, resume/seek over same timeline. Use AudioGate for explicit activation inside frame; if browser denies sound, show muted state and retry button. Fade stop/reset cleanly. Protect gain, polyphony and buffers, no clipping promise from master limiter alone.

Use native SVG for small bounded vector scenes where accessibility/scaling matter; for dense engraving/animation use Canvas2D and typed commands/bitmaps. Do not rebuild unchanged SVG trees or transfer whole JSON scenes on every display refresh. Retain only current/latest bounded frame and compact change set where beneficial; transfer owned ArrayBuffers (detachment semantics), reuse buffers, no unbounded history. Feature-detect OffscreenCanvas and use only after measuring a meaningful improvement; main-thread Canvas fallback receives capped data. Device-pixel-ratio cap 2 and overall pixel cap; adaptive render quality affects presentation only, never logical simulation semantics or reproducibility. Do not drop semantic events to improve FPS. If admitted live work cannot keep up, pause/throttle presentation explicitly rather than queue unbounded work.

Start with static/offscreen zero work, one player worker, one animation callback chain and one scheduler. Hidden tab or scrolled-away exhibit pauses both by default; explicit resume. Reduced-motion preference defaults to poster/manual step and no automatic animation. No background polling, intervals on idle exhibits, perpetual animation on pause, hidden audio engine or service worker. Dispose workers, buffer references, ports, observers, timers, audio nodes and object URLs on stop/navigation/removal where no playback is retained; test repeated mount/teardown. No machine-rendered audio on main reading thread, no GC-heavy evaluator in AudioWorklet and no SharedArrayBuffer/COOP/COEP dependency in 0.1.

## 7. Toolglass publishing workflow

Pip authors in existing Simon creative environment → exports cartridge and optional prepared media → validates against Greyhound profile in repeatable local/CI tool → reviews real result → attaches small descriptor to article → checks preview, alt text, mobile, audio opt-in, keyboard/focus, fallback and link to source → normal editorial preflight → publication after approval.

Toolglass article renders native responsive figure and poster with reserved dimensions and explicit Load/Play; if no JS, fallback remains. No change to front-page story layout, no tracking or reader fingerprints introduced. Versioned player asset paths are immutable: publish new build alongside old, test rollback; retain referenced versions by manifest (deprecation/security revocation procedure required). Player-provided errors display concise human-safe text, not generated HTML or private diagnostics. Controls keyboard reachable, visible focus, labelled buttons and sliders, screen-reader status changes on meaningful transitions only; no scroll kidnapping. A text explanation should convey the point without seeing/hearing the exhibit. Cover main article and direct standalone preview.

## 8. Implementation sequence — fastest credible path

**A — establish shell and isolation (one bounded implementation batch):** pin baseline and build only base profile; add a static prototype preview, reuse existing worker/codec/safe output and lifecycle; no new engine. Verify isolation and load/abort/deny in real browsers before further work. Basic example uses actual Simon interaction (e.g. a harmonic orbit with bounded sliders).

**B — integrate one high-quality prepared audiovisual cartridge:** Harmonic Engraving or Velvet Funk, whichever current accepted artifact best fits profile. Render controlled timeline, audio starts with a gesture, pause and reset align, one parameter interaction changes actual output via checked Simon and is not merely a video player. Use validated descriptor and real static bundles. Qualify browser-rendered output vs accepted reference, not identical compressed media bytes where layouts/codecs differ.

**C — Toolglass staging:** add one generic article component + validation/build script for pinned descriptors; preview one article and one standalone cartridge, test no-JS/denials/mobile/accessibility, publication checklist and rollback. No production deploy until Lucy's integration review and Matthew/Pip creative/editorial review. Then use Greyhound routinely with additional articles. Playground/editor, external connectors, real-time synthesis, WebAssembly optimisations and Simon Says come later on actual use evidence.

## 9. Qualification matrix

Publish receipt with exact commits, player/pack asset hashes, executable sizes (raw/gzip/brotli), actual transfer requests and timing waterfall, reference fixture digest, machine/browser/version, throttle settings, p50/p95/maximum and failures, development vs production configuration.
- At least 30 cold + 30 warm starts on reference setup, small live scene and cross-media scene; data/compute separately. Compare baseline article vs same article with unopened, opened and disposed exhibit. Distinguish lab interaction timing from field INP (no tracking introduced).
- Five-minute admitted workload; record main-thread render time, dropped presentations, queue high-water, underruns, audio/visual timing and quality mode. Screen/audio signal capture or suitable loopback mechanism needed for hardware claims; log software-only estimates as such. Real desktop and at least one mid-range Android plus iOS Safari before public launch. If no device access, evidence remains pending, not pass.
- Slow network, denied autoplay, offline, hidden tab, reduced motion, resize/rotation, double activation, multiple embeds, cancellation, 50 mount/dispose cycles and navigation: no leaked active worker/audio, runaway timers or unbounded retained buffers; inspect actual allocations/heap where available.
- Invalid JSON/UTF-8, oversized/deep inputs, unknown profiles, tampered media/modules, incorrect MIME or dimensions, undeclared/denied capabilities, bad SVG/URL injection, forged window/port/revision messages, rate flood, timeout, wrong-origin redirect and hostile input: refuse before affected effects; magazine remains readable. Confirm deployed CSP/iframe/network behaviour rather than claiming based on code alone.
- Correct reproducible state and logical trace for fixed cartridge/seed/event log. Test same supported paths after pause/reset/reopen, pinned asset mutation and changed parameter result; separate logical reproducibility from browser raster/audio approximation.
- Existing full suite and relevant contracts pass; no default bundle growth, no mandatory runtime dependency. Demonstrate usable publication with real editorial preview. Record all limits, failures and remaining unsupported browser cases.

**Acceptance decision:** pass only for explicitly admitted workload and supported browser path; no claims of hard physical memory, guaranteed true real-time, universal portability, or publicly released security until integrated evidence supports them. Do not make the magazine wait on a speculative optimisation.

## 10. Research sources and provenance

Project primary sources: [Simon cartridge API at pinned baseline](https://github.com/matthewjameswatkins1978-cyber/simon/blob/cd691d4140fa7dc26969cd735cae635b19fe9ba6/docs/CARTRIDGE_API.md), [creative console guide](https://github.com/matthewjameswatkins1978-cyber/simon/blob/cd691d4140fa7dc26969cd735cae635b19fe9ba6/docs/CREATIVE-CONSOLE-GUIDE.md), [Toolglass static export configuration](https://github.com/matthewjameswatkins1978-cyber/Toolglass/blob/main/next.config.ts), [Toolglass Pages workflow](https://github.com/matthewjameswatkins1978-cyber/Toolglass/blob/main/.github/workflows/deploy-pages.yml).

External documentation consulted 19 December 2026:
- [TIC-80 cartridge/player and limits](https://tic80.com/learn) — portable artifact and constrained player precedent.
- [MDN iframe sandbox](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe), [postMessage](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage), [CSP worker-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/worker-src), [CSP sandbox](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox), [frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors) — browser isolation limits and messaging.
- [Worker creation](https://developer.mozilla.org/en-US/docs/Web/API/Worker/Worker), [worker termination](https://developer.mozilla.org/en-US/docs/Web/API/Worker/terminate), [transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects), [OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas) — native execution and buffer options.
- [Web Audio autoplay](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay), [AudioContext output timestamps](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/getOutputTimestamp), [AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet) — gesture, audio clock and optional real-time specialist path.
- [Page Visibility](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API), [IntersectionObserver](https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver), [requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame) — lifecycle and rendering.
- [web.dev lazy-loading frames](https://web.dev/learn/performance/lazy-load-images-and-iframe-elements), [script evaluation/long tasks](https://web.dev/articles/script-evaluation-and-long-tasks), [INP](https://web.dev/articles/inp) — preserve reading responsiveness (field good INP benchmark ≤200 ms at p75; Greyhound uses separate stricter lab control targets).
- [GitHub Pages static hosting](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) — current hosting fit; hosting/security constraints must be verified on chosen origin.

**Summary:** Greyhound is a slim, permanently resident player, with Simon doing computation and the browser doing presentation. The magazine is the home, not a dumping ground for exports. Do as little as possible until a reader asks, then do the necessary work quickly and safely.

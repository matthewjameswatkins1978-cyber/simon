# POST-RT-001 · Windows beta evidence and portability

26 December 2026 · application source 9764f3f · First Jam baseline f7070d8 · SIMON 6cec1f392c470d63b6c15aa5dcbab836f19014d6

## Outcome

This is the fixture-based development beta. The authoritative SIMON and Baby code is unchanged. The operator can now disappear while the performance document remains alive. A crash of the entire performance document or browser still stops sound. Neither the WebView2 experiment nor a Pi appliance is part of this release.

The original prototype made operator lifetime equal to show lifetime. In the hosted version, runtime.html owns the module and embeds jam.html, whose bootstrap starts no second graph. Reattaching the view rebinds only the controls and starts a fresh terminal worker. The private mix is a separate numeric work value. The cue snapshots it. Only the Connect parameter registry's applied value reaches program. The two canvases share decoded images and the same rendered pigment source. Independent mutable effect instances and unrelated private clips are outside this slice.

## Windows package

The Windows x64 beta is built from post/desktop. POST.exe uses the installed .NET 8 Windows Desktop and ASP.NET Core runtimes. This machine has both at 8.0.31. It serves embedded, allowlisted, GET-only resources on an ephemeral IPv4 loopback port. There is no remote command API. Headers block capture, cross-origin framing and untrusted resource loading. The preferred browser launch uses a separate local Chrome or Edge app profile and disables extensions. Browser.cmd requests normal browser fallback. App mode is not a hardened kiosk. A dedicated profile reduces shared state but does not provide a general navigation sandbox.

From the repository root, build with `dotnet publish post/desktop/POST.csproj -c Release -o ../POST-Windows`. Copy Browser.cmd, README.txt and the root LICENSE as LICENSE.txt next to the four program files. No WebView2 DLL, Node installation or SIMON checkout is required at playback. The ZIP is unsigned. SHA-256 is CF3C92C8A9B8FD3E8C6D8C3E36BA68BF9FF9AECB1D68276A2C12BD4ED580C95F.

- On the Windows test account, installed WebView2 160.0.4443.35 with cached SDK 1.0.3719.77 hit a controller error using LocalAppData. With a writable temporary profile the renderer reported LaunchFailed 49. post/windows contains that unshipped investigation. Chrome's independent command-line headless launch also hit GPU subprocess access errors. No launch security settings were relaxed in the distributed launcher.
- Tests used installed Chrome 159.0.8154.113 through Playwright. The executable's --test-host switch starts the real embedded server, prints the URL and exits on stdin close or after three minutes. The test driver owns browser launch. Both the package and the extracted copy served the instrument and passed live operator removal, restoration, separate program, stale and unauthorized refusal, terminal arithmetic, independent mute and blackout, and Stop. Running the EXE by double-click, the visible dedicated browser window, moving the output between physical displays and the fallback dialog were not verified under Matthew's interactive login.
- The extracted copy continued for 54 frame submissions and 750 reported audio blocks with the operator detached for approximately 2.21 seconds. Mix stayed at 0.5 and live revision at 2. The audio worklet reports in batches of 375 blocks. This is continuity evidence, not an exact sample count over the detached interval.
- One short post-refactor stress run recorded two render-frame continuity gaps in the worklet. Cause unknown. A separate packaged 105-second run with a second output canvas, control changes and browser offline after preparation observed one skipped source slot, 50 ms p95 submission interval, 98.7 ms maximum, zero worklet gaps and zero fully silent blocks after onset. No DAC xrun telemetry was available. Treat audio qualification as open. A preparation timeout also occurred under concurrent suite load. Twelve subsequent independent preparations completed in 1.67–1.92 seconds on the baseline.

## Controls, receipts and pressure

The local ES module exposes observer.discover(), observer.state() and localOperator.send({version:1,action,expectedRevision,value}). The observer cannot change performance. Only trusted host code should import the operator capability. All code in that same JS realm is trusted. Never load a third-party model into it. Future integrations must receive a narrow grant through a host-owned port and validate origin and session separately. There is no assistant or external device attached here.

The message vocabulary, units, limits and stale-command refusals live in contract.mjs. The operator uses it for performance actions. Stop, cancel, mute-on and blackout-on remain available despite a stale revision. The live revision fences live edits. Work and cue do not yet carry separate durable revision histories. The registry owns post.video.mix. report() adds cache, heap where exposed, clock, output, interval histograms summarized as percentiles and recent bounded receipts. Press Ctrl + Alt with M, B, S or R for mute, blackout, stop or operator reload.

governor.mjs evaluates one bounded sample per second. Inputs include missed slots, timer delay, pending cue count and worklet continuity. Unavailable GPU, CPU, thermal, memory-pressure and physical device counters remain null. The levels deny background and AI admission first, reduce private preview to half dimensions and one third of frame updates, then halve operator program-monitor updates. No AI or background queue currently needs those flags. Five good samples recover one level. The audience source, tempo and audio are unchanged. The monitor is source-paced at 24 fps. The program window has a 1920 × 1080 backing canvas with 640 × 360 source material. No 60 fps, zero-copy or hardware decode claim.

## Native reuse experiment

Run `npm run build`, then `g++ -std=c++17 -O2 post/native-probe.cpp -o ../native-probe.exe` and `node post/native-probe.mjs ../native-probe.exe`. The Windows test fed the pinned Connect live-envelope fixture to Baby Sound createRealtimeEngine at 48 kHz. Sixteen 128-frame stereo blocks passed through Connect HostAudioRingBuffer and an offline C++ single-slot handoff. All 2,048 frames matched byte for byte. Peak was 0.239485. Overflow was refused. Empty pulls emitted zeros. No driver, streaming transport, device timing, concurrency or scheduling result follows from this test.

The existing AudioHostAdapter and AudioHostPort abstractions provide the backend seam. The existing JS ring uses ordinary indices and its pull result is a JS object. Keep it on the producer side. Sound and Connect may prepare blocks against a device sample cursor outside the native callback. Keep the native consumer to preallocated transfers, atomics and fallback silence. Files and stdio in the probe belong only to the test driver. The callback performs no IO, locking, model work or memory allocation. Before connecting hardware, measure producer jitter, prefill latency, clock correlation, epoch fences, starvation and emergency silence. Do not run a second musical scheduler.

## Next comparison on Miss Mangle

1. Use the exact film, four-second WAV and pigment field. On an actively cooled 8 GB Pi 5 record kernel, firmware, display modes, driver and backend. Start with the ordinary 64-bit Linux kernel, the same Wayland compositor and USB interface. Use 48 kHz and 128 frames. Repeat at 64 only if stable.
2. Run the identical local assets under WPE WebKit first and Chromium kiosk as control. Verify actual H.264 decode and frame identity, WAV decoding, AudioWorklet or qualified native bridge, module workers, fonts, keyboard focus, Canvas 2D, WebGL2, display recreation and fullscreen. WebGPU is optional. Record hardware acceleration separately. WPE platform guidance is at https://wpewebkit.org/about/supported-hardware.html. No WPE or Pi execution occurred on this PC.
3. Repeat the 20-minute script, then 1-hour offline and 8-hour sustained trials. Capture p50, p95 and worst presentation interval, dropped slots, device xruns, loopback skew, scheduling latency, memory, CPU, temperature, throttling, boot and idle. Compare operator attached, detached, reconnected and private-preview pressure. Both profiles must preserve sound and the cue boundary.
4. Compare ordinary and PREEMPT_RT kernels with equal settings. Vary affinity, IRQ placement, memory locking and service limits individually. No fixed CPU layout until measured. Qualify HDMI disconnects, USB audio, MIDI and OSC on real devices. Defer installation watchdog, approved-show restoration, boot image, rollback, direct display and any artistic quality reductions.

The current build only exercises the performance profile. Studio and Installation remain future configurations of the same host. No installation, publishing, physical device access or unattended start has been enabled.

## First Jam exit record

The original First Jam profile completed 1,215.015 seconds on the Windows development machine using headless Chrome 159.0.8154.113. The instrument was at f7070d8. The runner was updated to avoid racing the downbeat when testing cancellation. An earlier attempt stopped after 548 seconds when the button disabled before a scripted click. The final run used local assets only, blocked non-loopback requests from the outset and set the browser context offline after the worker and safety checks. No external peer was connected.

| Measurement | Observed |
|---|---|
| Preparation | 2,091 ms for 96 distinct cached frames |
| Program submissions | 29,156, one missed 24 fps source slot |
| Submission interval p50 / p95 / maximum | 34 / 50 / 98.6 ms including startup |
| Successful cue offsets | 27, maximum 11.333 ms after boundary |
| Worklet | 455,250 reported blocks, zero detected continuity gaps, zero all-zero blocks after signal onset |
| JS heap | 32,151,693 bytes highest sampled estimate, excludes media and GPU |
| Separate 240-input timing test | zero mismatches, 0.2 ms p95 dispatch, 17.9 ms p95 next callback, 38 ms p95 source frame age against audio clock |
| Subsequent 60-second short repeat with host changes | 1,438 frames, one missed, zero worklet gaps or silent blocks |

The baseline covers forward, scrub, reverse, retrigger, private cue, cancel, commit, clean output, mute, blackout, rapid changes, worker evaluation and cancellation, view switching and stop. Independent tests refused corrupt MP4 and a deliberately stalled take and prevented cue replay after stop. The CPU/GPU split, actual presentation, thermal state, driver deadline misses, true physical AV skew and hardware underruns were not measured. The new operator-host build has shorter verification only. It requires its own sustained trial before release.

Decision for the next iteration is to keep the host boundary and investigate the unexplained short-run audio gaps before adding cost to the renderer. No deeper page, device qualification or artist approval is implied.

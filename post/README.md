# POST · Current Windows and web beta

**Optical instrument candidate, based on 0.8.0 beta 28 + Ears 0.1.** See [The Optical Instrument](OPTICAL-PRINTER.md) for the new visual-first architecture, five initial warp families and draft qualification. This is not a packaged release. The legacy runtime and its established tempo matcher are retained while the visual-only pivot is qualified.

[Start playing the eight-part Groovebox](GROOVEBOX.md) · [Live VJ controls, research and test sequence](VJ-WORKFLOW.md)

[Acceptance review](SPEC-REVIEW.md)

## Start here

Extract POST-Current.zip and open **POST.exe**. The same folder contains POST-Web.html for offline use. Both use the same performance runtime. Check the version under System & materials and the Git source tree in build.json. For installation requirements, voice commands and controls see [the Windows guide](desktop/README.txt).

The Windows host opens the desk in a dedicated browser profile. Online OpenAI planning is optional. Only the Windows host includes that service. The web build supports local commands. The assistant operates on POST actions and pure SIMON source. It has no general file or OS control.

## Build and test

From a clean checkout with Node, npm dependencies and the .NET 8 Windows SDK installed, run these in PowerShell from the repository root. Use an empty output directory for each build.

```powershell
npm ci
New-Item -ItemType Directory ../release
./post/package.ps1 -Destination ../release
node post/instrument.test.mjs
node post/reader.test.cjs
node post/performance.test.cjs ../release/POST-Current/POST.exe
node post/performance.test.cjs ../release/POST-Current/POST-Web.html
node post/groove.test.mjs
node post/continuous.test.cjs ../release/POST-Current/POST.exe
node post/governor.test.mjs
node post/assistant-pressure.test.mjs
node post/plan-validation.test.mjs
node post/picture-recovery.test.cjs ../release/POST-Current/POST.exe
node post/runtime.test.cjs ../release/POST-Current/POST.exe
node post/planner.test.cjs ../release/POST-Current/POST.exe
node post/offline.test.cjs ../release/POST-Current/POST-Web.html
```

Browser tests need Playwright and installed Chrome. Set PW to the Playwright module path if installed elsewhere. The test host cannot call OpenAI. For source development run `node post/jam-server.mjs` and open http://127.0.0.1:47830/ locally. Restart the server after asset changes.

## Runtime scope

The engine owns the audio source, performance clock, cue and committed state across operator reloads. A failed draw now leaves the clock and cue running. Program retries are paced at 250 ms while normal cue checks continue. The audience holds its previous picture until output resumes. Blackout can hide that canvas even during a drawing failure. The System dock and observer.state().health expose retries through fault and recovery counts.

The Windows host polls system CPU and physical RAM load locally once per second. Browser-only builds leave these sensors unknown. The governor defers new background media imports while playing under pressure, then AI, private preview quality and operator monitor refresh. A normal recovery takes five healthy samples per level. Audio, tempo and committed visual quality remain independent.

A browser process crash still stops playback. No physical xrun, GPU, thermal, WPE, PREEMPT_RT or Pi qualification is claimed. Media is still 640 × 360 at 24 fps on a 1080p audience canvas. HDMI recovery, independent native audio, approved installation restore and sustained hardware testing remain open.

## Reference

- [Assistant contract](ASSISTANT.md)
- [Historical First Jam and platform evidence](RUNTIME.md)
- [Desk](DESK-04.md) and [film performance](RHYTHM-05.md)
- [Archived terminal-only workflow](TERMINAL-A.md)


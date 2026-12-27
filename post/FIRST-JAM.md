# POST · First Jam

For the Windows beta, operator recovery and measured limitations see [RUNTIME.md](RUNTIME.md). The original 20-minute baseline uses port 47825 at f7070d8. The current desktop development server uses 47826.

Local Windows engineering build for POST-AV-001 revision 1.1. Everything runs on loopback. No model, account, installer, external fetch, input capture or physical device is required. Start is deliberate. The audio loop is audible at a conservative gain after Start. The terminal is a separate worker with its own Cancel job button.

## Run

From the repository root with Node 24, run `node post/jam-server.mjs` and open http://127.0.0.1:47826/ in Chrome. The server only serves the named assets on IPv4 loopback. Close it with Ctrl+C. It snapshots those files on startup, so restart after edits. Terminal A and its developer tests still run independently on the original port. The Studio C assistant route is outside this experiment.

1. Press Start. Move the wide live fader from Solar tide to Pigment. The fader operates the program directly.
2. In Private cue select Film, Field or A + B, or choose an intermediate value. Nothing changes on program. Take next bar snapshots that value. Subsequent private edits leave the armed target alone. Cancel, Stop, Mute, Blackout and moving the live fader clear a pending take.
3. Reverse, retrigger and scrub operate on Film only. The soundtrack stays forward. Double-click the separate output canvas for fullscreen. Keep the operator tab visible. Browser background throttling is unqualified.
4. Switch to SIMON terminal and enter `6 * 7`. The shared monitor remains visible. Cancel job replaces the worker and restores definitions as in Terminal A. Undo history can be lost. Return to Private cue without restarting transport.
5. Stop clears the queue, releases the source and resets transport. The still first frame remains visible. Blackout is separate and sticky. Mute does not stop transport. Reloading opens a stopped session.

## Frozen boundary

- Source checkpoint archive/terminal is f5fb593d5bb356317fc8decd9829589f358cc5dc. The eight dirty exhibit paths on the original POST worktree matched a separate clean rebuild byte for byte. No original file was changed. Studio C c5b2004 and Conversation B remain independent.
- Runtime base 6cec1f392c470d63b6c15aa5dcbab836f19014d6 is the named SIMON qualification pin. Terminal A was imported unchanged. No core, framework or dependency manifest edits.
- The only timeline comes from Baby Connect SharedClock driven by AudioContext.currentTime. The original four-second mono WAV runs in a looping AudioBufferSourceNode at 48 kHz. A pass-through AudioWorklet observes nonempty blocks before gain. This is the WAV path allowed in the spike. No alternate instrument or DSP runtime.
- Baby Connect ParamRegistry maps virtual fader desk.mix to post.video.mix, normalized 0–1. PerformanceConsole owns the pending cue and applies it through tick. One target, next four-beat boundary, late tolerance 125 ms. Private controls never write the registry. The host keeps an immutable numeric target for display and rejects a second arm. A late cue is removed without executing it. The last 64 host receipts and last 64 successful cue offsets are retained.
- Baby Graphics materialFieldCreate and materialStep provide a 40 × 23 seeded pigment field. Canvas draws its density as animated contours. A and B share immutable prepared images between preview and program. Only the program canvas is copied to the output window. No second clock, worker or audio source there.
- One authored 640 × 360 H.264 all-keyframe MP4, 24 fps, 96 decoded ImageBitmaps. Admission checks dimensions, duration, audio length and distinct low-quality JPEG fingerprints for this fixture only. The fingerprints are discarded. Duplicate frames are valid in general media and this check must not be applied to arbitrary assets. Cache budget is 88,473,600 bytes at RGBA8 equivalent, excluding decoder, GPU, encoded file and transient fingerprint overhead. Seek uses a five-second timeout per frame. Unsupported or incomplete media leaves Start disabled.
- Host receipt version 1 covers arm, cancel, commit, direct mix, preparation and transport. See evidence/first-jam/fixture.json for the real request, revision and response. The read-only report export returns timing counters and recent receipts. No public command endpoint.

## Rebuild and verify

The checked-in bundles and fixtures are sufficient to run. For rebuilds use the lockfile and `node post/build-jam.mjs`. The build uses the repository's esbuild through a local loader so builds also work below Windows directories which cannot be enumerated. It emits the real exhibit REPL worker and the selective Baby imports. Asset regeneration is optional. Run `node post/media.cjs` to print a new temp directory containing the original RGB frames and PCM loop. From that directory use FFmpeg 9.1 as follows, then compare before replacing the two fixture files.

```
ffmpeg -f image2 -vcodec rawvideo -pix_fmt rgb24 -s 640x360 -framerate 24 -i frame%02d.rgb -c:v libx264 -g 1 -crf 17 -pix_fmt yuv420p tide.mp4
ffmpeg -f s16le -ar 48000 -ac 1 -i loop.pcm pulse.wav
```

With Chrome and Playwright available (PW may point at an existing Playwright installation), leave the loopback server up and run these from the root. Browser tests write diagnostics one directory above the checkout. Run the long test without minimizing or suspending the computer.

```
node post/model.test.mjs
node post/jam-legacy.test.cjs
node post/jam-load.test.cjs
node post/jam-failure.test.cjs
node post/jam-timing.test.cjs
node post/jam.test.cjs 1215
```

For the full inherited suite, use a clean copy of the pin with a readable parent and a writable temp folder below it. Run npm ci, npm run build:exhibit, npm run build:greyhound and npm test. The suite regenerates build artifacts. Keep those out of the POST commits.

## Qualification limits

The frame count measures submitted 24 fps program slots. Browser timestamps do not measure a projector, DAC, hardware underruns or a venue. The worklet checks render-frame continuity and unexpected zero blocks after signal onset before mute. Clock time minus source frame timestamp measures software frame age. No physical synchronization claim. The current profile is fixture-only, fixed tempo, no audio cue bus, no persistence, no artist sign-off. A clean start after a media refusal requires reload. See the evidence record for measured results and outstanding work.


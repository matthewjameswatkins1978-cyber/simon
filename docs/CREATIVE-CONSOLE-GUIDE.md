# Simon Creative Console Guide

The Simon Creative Console turns Simon's transactional REPL into a small, immediate multimedia workbench for humans and AI agents—combining pure scene composition, exact rational musical patterns, multi-track arrangement, and capability-controlled console actions.

## 1. The Five-Second Creative Test

Run the browser console (`exhibit/console.html`) or use `SessionManager` with `profile: "console"` and `withStdlib: true`:

- **Draw a shape:**
  ```simon
  scene.empty("#ffffff") |> scene.add(scene.circle(160, 110, 40, "#38bdf8", "#0f172a"))
  ```
- **Arrange a chord / four voices:**
  ```simon
  pattern.arrange(120, [
    pattern.track("lead", "sine", "12-edo", pattern.chord([0, 4, 7], 1/2r, 0.7))
  ])
  ```
- **Drive graphics & music from one pattern:** See `examples/demo_05_rhythm_made_visible.simon`.

## 2. Optional Creative Vocabulary

### `std.scene` (`src/stdlib/scene.ts`)
Pure, immutable, bounded (`<= 500` elements, `<= 256` points per polyline/polygon, `<= 64` chars text, strict `#rrggbb` or `"none"` colors):
- `scene.empty(background)`
- `scene.circle(cx, cy, r, fill, stroke)`
- `scene.rect(x, y, width, height, fill, stroke)`
- `scene.line(x1, y1, x2, y2, stroke, stroke_width)`
- `scene.polyline(points, stroke, stroke_width)`
- `scene.polygon(points, fill, stroke)`
- `scene.text(x, y, content, fill, size)`
- `scene.style(el, fill, stroke, opacity, stroke_width)`
- `scene.translate(el, dx, dy)`, `scene.rotate(el, deg)`, `scene.scale(el, sx, sy)`
- `scene.add(sc, el)`, `scene.replace(sc, index, el)`, `scene.clear(sc)`, `scene.compose(a, b)`

Note: `type` is a reserved keyword in Simon, so scene elements use `shape` (`"circle"`, `"rect"`, `"line"`, `"polyline"`, `"polygon"`, `"text"`, `"group"`).

### `std.music` & `std.pattern` Additions
- `music.scale_chord(root_step, intervals, edo, degree)` — builds scale-degree triads without hardcoding 12-EDO.
- `music.voice_lead(prev_steps, next_steps)` — nearest-octave minimal-motion voice leading (`{ steps, cost }`).
- `pattern.chord(steps, duration, velocity)` — simultaneous timed note events at onset `0/1r`.
- `pattern.track(name, instrument, tuning, events)` — track record (`instrument`: `"sine" | "triangle" | "square" | "sawtooth" | "noise"`).
- `pattern.arrange(tempo, tracks)` — bounded `musical_pattern` score (`{ kind: "musical_pattern", tempo, tuning, tracks }`).

### `cap.console` Capabilities (`src/host/console-capabilities.ts`)
Explicit capability contracts (`CONSOLE_MANIFEST`):
- `console.draw_circle(cx, cy, r, color)`
- `console.draw_rect(x, y, width, height, color)`
- `console.draw_line(x1, y1, x2, y2, color)`
- `console.play_tone(hz, dur_n, dur_d, waveform, gain)`
- `console.clear()`

## 3. Live Coding & Safety Guarantees

1. **Invalid edits preserve valid state:** Failed `restore` / `define` / `replace` edits display structured diagnostics (`where`, `why`, `suggestedNextSteps`) while leaving the previous committed revision, rendered SVG canvas, and playing score intact.
2. **Bar-boundary replacement:** Valid edits during playback queue a swap in `LookaheadScheduler` (`exhibit/lib/lookahead-scheduler.ts`) at the next 4-beat bar boundary without restarting the audio clock.
3. **Muted by default:** Web Audio `AudioContext` is never created or started until a trusted user click on `Audio: OFF (Enable)`.
4. **Worker cancellation & recovery:** Cancelling or timing out a worker terminates the worker and restores `lastCommittedDefs` cleanly onto a fresh worker session.

## 4. Six Bundled Demonstrations

| Demo | File | Focus |
|---|---|---|
| 01. First Marks | `examples/demo_01_first_marks.simon` | Pure `std.scene` composition |
| 02. First Sounds | `examples/demo_02_first_sounds.simon` | Chords, waveforms & `12-edo` |
| 03. Four Voices | `examples/demo_03_four_voices.simon` | Four-track arrangement & `music.voice_lead` |
| 04. Living Geometry | `examples/demo_04_living_geometry.simon` | Harmonic oscillator orbit |
| 05. Rhythm Made Visible | `examples/demo_05_rhythm_made_visible.simon` | Single Euclidean pattern driving both SVG scene & music score |
| 06. The Moving Machine | `examples/demo_06_moving_machine.simon` | Stateful `step` transition emitting `console.draw_*` actions |

## 5. Toolglass & Glass ’78 Embedding Boundaries

- **Independent sessions:** Each embed instantiates its own `BoundedRunner` worker, `LookaheadScheduler`, and `AudioGate`, with explicit `dispose()` teardown.
- **No ambient globals:** Future Glass ’78 cartridges can mount into the same `SessionManager` / `CapabilityManifest` / `PresentationRegistry` contract without modifying `src/core/` or `src/runtime.ts`.

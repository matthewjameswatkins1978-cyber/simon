# Harmonic Engraving — Integrated Simon Baby Collection Demo

An original audiovisual composition combining all four Simon Baby frameworks on a shared rational `Timebase` (`120 BPM`, `4/4`, `48 kHz`, `24 fps`, `8.0 s` = `192` frames `[0..191]`, `seed = 42`):

- **Baby Maths:** Damped harmonic spiral oscillator (`runOscillator`) + `64` R² low-discrepancy SDF samples (`sampleFieldLowDisc`) + trajectory `AnalysisReport`.
- **Baby Sound:** 4-bar groovebox composition (`buildFourBarDemo` using accepted `std.music_voicing`) + 12-bit sampler drums (`factoryDrumSamples` / `createSamplerBank`) + offline WAV render (`renderBabyScore`) + MIDI export (`encodeMidi`) + Artificial Ears (`analyseScore`, `analyseSamples`).
- **Baby Graphics:** Ink hatching, spiral ribbon, `p6m` wallpaper mandala, R² field marks, and two-plate Riso print (`gfx.ink_hatch`, `gfx.ink_stroke`, `gfx.wallpaper`, `gfx.press_riso`) -> editable SVG (`gfx.art_svg`) + 512×512 PNG (`gfx.render_art_preview_png`) + Artificial Eyes (`gfx.analyse_scene`).
- **Baby Connect:** Typed patchbay with explicit adapter (`bipolar_to_norm`), universal modulation (`bipolar_scale`), deterministic replay (`runConnectDemo`), and `simon.cartridge.v1` save/reopen.

## Run

```powershell
npm run build
node examples/baby/harmonic_engraving/generate.mjs
```

Generated artifacts in `examples/baby/harmonic_engraving/out/`:
- `harmonic_engraving.wav`
- `harmonic_engraving.mid`
- `harmonic_engraving.svg`
- `harmonic_engraving.png`
- `harmonic_engraving.cartridge.json`
- `analysis_bundle.json`

# Third-Party Notices and Provenance — SIMON Sound Reuse 001

This file records the exact third-party source material adapted into Baby Sound
under SIMON-SOUND-REUSE-001 (24 December 2026), the upstream copyright and
permission notices, and the modifications made. SIMON is MIT-licensed
(`LICENSE`, `package.json` `"license": "MIT"`). All imported code below is MIT
or MIT-option licensed and is adapted into SIMON's own interfaces. No legacy
plugin wrappers, proprietary SDKs, binary plugins, trademarks, sample recordings
or external runtime dependencies were imported.

Source supply depot: `F:\Projects\SIMON-Sound-Reuse-001` (curated source-only kit;
verified byte-for-byte against `SOURCE-MANIFEST.json` Git blob SHA-1 + SHA-256).
The manifest supplied tool/SDK sources from fixed Git blobs; it did not include
upstream commit hashes, so the exact content pin is the manifest's Git blob SHA-1
and SHA-256 per file, listed below.

## 1. Files imported / adapted

| Upstream repository & path | Git blob SHA-1 | SHA-256 | Licence | Adapted in |
|---|---|---|---|---|
| `daisyaudio/DaisySP` `LICENSE` | `3b4906d065588b76428767ee806cea9b00dbe160` | `ae36576d…429570` | MIT (DaisySP, Electrosmith; includes Plaits/Soundpipe notices) | Notices retained here and in source headers |
| `daisyaudio/DaisySP` `Source/Effects/phaser.h` / `.cpp` | `9f7279ec…`, `9609652e…` | manifest | MIT | `src/host/baby-sound-effects.ts` (Phaser) |
| `daisyaudio/DaisySP` `Source/Effects/chorus.h` / `.cpp` | `1b317c58…`, `d8052797…` | manifest | MIT | `src/host/baby-sound-effects.ts` (Chorus) |
| `daisyaudio/DaisySP` `Source/Filters/svf.h` / `.cpp` | `e41eef53…`, `9a1d86ae…` | manifest | MIT | `src/host/baby-sound-effects.ts` (SVF) |
| `daisyaudio/DaisySP` `Source/Utility/delayline.h` / `dcblock.h` / `dsp.h` | `56be5a2b…`, `184173bb…`, `619abdb5…` | manifest | MIT | Delay ring, DC blocker pattern, `fclamp`/`fonepole` conventions |
| `el-visio/dattorro-verb` `verb.c` / `.h` / `verb_structs.h` / `README.md` / `LICENSE` | `24ad7254…`, `aafb35ba…`, `5cb36fc4…`, `955a1d98…`, `fc9a6c40…` | manifest | MIT | `src/host/baby-sound-effects.ts` (Reverb) |
| `ngeiswei/mda-VST-plug-ins` `src/mdaDynamics.cpp` / `.h` | `fa54fde6…`, `2e6909a7…` | manifest | MIT option (readme.license; `MIT License.txt`) | `src/host/baby-sound-effects.ts` (Dynamics) |
| `ngeiswei/mda-VST-plug-ins` `src/mdaLeslie.cpp` / `.h` | `a0b80f06…`, `884703dc…` | manifest | MIT option | `src/host/baby-sound-effects.ts` (Leslie) |
| `ngeiswei/mda-VST-plug-ins` `MIT License.txt` / `readme.license` | `54a59813…`, `c46a5cd5…` | manifest | MIT | Notices retained here |
| `airwindows/airwindows` `plugins/WinVST/FromTape/FromTapeProc.cpp` / `.h` | `4756c6b5…`, `48aa9ceb…` | manifest | MIT (root `LICENSE`) | `src/host/baby-sound-effects.ts` (Tape) |
| `pichenettes/eurorack` `plaits/dsp/engine/virtual_analog_engine.*`, `fm_engine.*`, `wavetable_engine.*` | `7098f459…`, `79ef9e5b…`, `44accd70…` (+ headers) | manifest | MIT (source headers; README: STM32F/Plume code MIT) | Ideas/algorithm adaptation in `src/host/baby-sound-oscillators.ts` |
| `pichenettes/eurorack` `clouds/dsp/grain.h`, `granular_sample_player.h`, `granular_processor.*`, `clouds/dsp/fx/diffuser.h` | `778fc618…`, `0e21c60a…`, `2f007bc4…`, `f1914cc8…` | manifest | MIT (source headers) | Ideas/algorithm adaptation in `src/host/baby-sound-granular.ts` |
| `pichenettes/eurorack` `README.md` | `bea52b71…` | manifest | MIT/GPL distinction; MIT for included Plaits/Clouds code | Notices retained here |

## 2. Copyright and permission notices

### Airwindows FromTape

```
FromTape - FromTape.h
Copyright (c) 2016 airwindows, Airwindows uses the MIT license

MIT License

Copyright (c) 2018 Chris Johnson

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### DaisySP (Electrosmith)

```
DaisySP, copyright (c) 2020 Electrosmith, Corp.

Published under the MIT license:

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Plaits, copyright 2016 Emilie Gillet (emilie.o.gillet@gmail.com)
Published under the MIT license (same permission text as above).

Soundpipe, copyright 2015 Paul Batchelor
Published under the MIT license (same permission text as above; note: Soundpipe
itself was NOT imported by SIMON — only DaisySP's bundled notice is preserved).
```

### Mutable Instruments (Plaits / Clouds ideas)

```
Plaits, copyright 2016 Emilie Gillet (emilie.o.gillet@gmail.com)
Clouds, copyright 2014 Emilie Gillet (emilie.o.gillet@gmail.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Mutable Instruments is a registered trademark. SIMON uses its own names and
interfaces; no branding, hardware files, module names or upstream resources are
used.
```

### mda VST plug-ins (Dynamics, Leslie)

```
mda VST plug-ins

Copyright (c) 2008 Paul Kellett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

(readme.license: "The mda VST plug-ins are released under the MIT license or
under the GPL 'either version 2 of the License, or (at your option) any later
version'." SIMON selects the MIT option.)
```

### Dattorro reverb port (el-visio / Pauli Pölkki)

```
MIT License

Copyright (c) 2022 Pauli Pölkki

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Algorithm reference: Jon Dattorro, "Effect Design Part 1: Reverberator and
Other Filters", CCRMA / JAES (link in upstream README).
```

## 3. Adaptations, exclusions and honest differences

- **No legacy plugin wrappers or SDKs:** VST2/3 entry points, `audioeffectx.h`,
  host callbacks, plugin factories, `getProductString`, logo/branding strings and
  every hardware/build wrapper were excluded. Only DSP math was extracted into
  SIMON's typed block interface.
- **DaisySP SVF/phaser/chorus:** process source ported directly; SIMON adds
  stereo per-channel state (two phaser units, one chorus engine pair), bounded
  parameter clamping and block-invariant state. Upstream impulse sums (48 kHz)
  are reproduced in tests (SVF 0.980743809, chorus 0.282522541, phaser
  0.719148925).
- **Dattorro reverb:** chosen as the first reverb over Airwindows MatrixVerb
  (35 KB VST-derived processor with larger state footprint); MatrixVerb was
  inspected/reference only and not imported. Delay lengths are scaled by
  `sampleRate / 48000` with a +32-sample reserve for the ±16-sample modulation
  excursion; pre-delay is normalized from the 100 ms @ 48 kHz reference; output
  is trimmed by an explicit `output` parameter; mono-summed stereo input feeds
  the stereo tank. Raw impulse-response sums match the upstream 48 kHz baseline
  within 2%.
- **mda Dynamics:** core peak detector, compressor/expander/limiter/gate formulas
  retained; internal fx-mix parameter replaced by SIMON's dry/wet wrapper so
  every effect shares one contract.
- **mda Leslie:** crossover, rotating drum/horn Doppler and momentum math
  retained; stereo input is averaged to mono send at 0.5 gain (upstream sums the
  two channels); the 200-sample delay ring is scaled with sample rate; LFO trig
  state persists across blocks for block-partition invariance; the block-start
  LFO recompute from the original implementation is replaced by continuous
  accumulation.
- **Airwindows FromTape:** 26-stage IIR subtract chain, three-phase midroller,
  π/2 bridge rectifier, Soften and gain staging retained. Host VST wrapper and
  `frexpf`-based 32-bit output dither were omitted (offline deterministic
  render); the xorshift state that previously used host `rand()` is seeded
  deterministically (`0x9e3779b9` left, `0x85ebca6b` right) and advances per
  sample. No output dither is added.
- **Plaits / Clouds:** clean-room TypeScript adaptation of ideas (variable-shape
  band-limited analogue pair, 2-op FM/PM with feedback/sub and high-frequency
  taming, wavetable mip playback; grain scheduling/window/overlap-add/freeze
  buffer). No Plaits wavetable resources, LUTs, names, hardware files, firmware
  or Clouds resources were imported; built-in wavetables are generated
  harmonically at runtime and user tables accept only authorised supplied
  buffers. SIMON's implementation is not a drop-in port.
- **Explicit exclusions:** Soundpipe (Csound-derived files unresolved),
  sndkit, Freeverb, Faust, STK, Signalsmith, Surge XT, ChowTape, ZynAddSubFX,
  sample-based piano/epiano, old binaries and arbitrary firmware/resources were
  NOT imported. No sample recordings or original musical demos were added.
- **Dependencies:** zero runtime dependencies added; no external frameworks,
  no WASM/native modules, no model inference in DSP.


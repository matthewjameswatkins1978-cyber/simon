# SOURCES — SIMON-MUSIC-006 (Round 6)

All prototype code in `round6/` is original MIT-compatible research code.
No third-party source code, audio samples, or GPL/AGPL/LGPL implementation was
copied or linked into the prototypes. External sources were consulted as
published mechanisms/theory; where fetch of a PDF failed, only search-indexed
abstract/snippet evidence was used and is labelled accordingly.

## Commission and production direction (read-only)

| Source | Used for | Provenance / licence |
|---|---|---|
| Commission `F:\Projects\simon-research-commissions\music.md` (SIMON-MUSIC-006) | Required scope, seeds, deliverables, restrictions | Local commission document; read first |
| Production snapshot `f8140aefcbdb75988b1be4dae252c891e129b612` (SIMON-TEST-001) | Read-only inspection of `std.music` (14 functions: `scale_chord` fixed triad, sorted-L1 `voice_lead`, explicit `step_to_hz*`), `std.pattern`, `src/repl/presentation.ts` (`musical_pattern` requires `music.tone`), `src/repl/session.ts`, native modules (`LIBRARY-002` receipt), `examples/modules/music_rhythm.simon`, `docs/CREATIVE-CONSOLE-GUIDE.md`, `examples/demo_02_first_sounds.simon` | Project repository at the named commit; no files modified; no build/dist claims for this round |
| Design branch `design/simon-0.1-roadmap` @ `6990a09f9639117236f69eaf77ba16a952e705ba` | Shared commission `docs/SIMON-FRONTIER-AND-FORGOTTEN-RESEARCH.md` | Retrieved read-only via GitHub contents API; branch head, not a merge authority |
| Previous lane work `research/music/round1..round5/` | Exact rational/tuning foundations, Round 5 native vocabulary and dogfood | Own prior research on `research/music`; preserved untouched |
| `docs/CREATIVE-CONSOLE-GUIDE.md` at `f8140ae` | Confirms console host has `console.play_tone` Web Audio action, muted-by-default gate, four-track score/demo constraints; no stdlib DSP oscillator exists | Project docs; read-only |

## Music-theory / voice-leading sources

| Source | Claim/mechanism used | Notes / uncertainty |
|---|---|---|
| Tymoczko, D. (2006). *The Geometry of Musical Chords*. Science 313(5783), 72–74. DOI [10.1126/science.1126287](https://doi.org/10.1126/science.1126287); PubMed [16825563](https://pubmed.ncbi.nlm.nih.gov/16825563/) (seed) | Chord spaces/orbifolds, voice-leading as line segments; motivation for minimal L1 motion and optimal assignment | Abstract/indexed record available; full paper not redistributed. Historical/structural theory, not code. |
| Callender, C., Quinn, I., Tymoczko, D. (2008). *Generalized Voice-Leading Spaces*. Science 320, 346–348. DOI [10.1126/science.1153021](https://doi.org/10.1126/science.1153021); PubMed [18420928](https://pubmed.ncbi.nlm.nih.gov/18420928/) | Continuous chord spaces beyond 12-EDO; supports explicit microtonal step spaces | Indexed record/snippet; used conceptually only. |
| Viterbi, A. J. (1967). *Error bounds for convolutional codes and an asymptotically optimum decoding algorithm*. IEEE Trans. Inf. Theory 13(2), 260–269 | Dynamic-programming (Viterbi) path optimisation over a sequence of discrete states; historical basis for global bounded voice-leading DP | Standard historical algorithm; original implementation here. |
| *An Algorithm for Optimal Guitar Fingering* (2014, DiVA fulltext `diva2:668903`) and *Ergonomic fingerings for guitar chord sequences* (2015, DiVA `diva2:769354`) | Dynamic programming + rule-based biomechanical costs for guitar fingerings; fret-span and hand-position costs | Search snippets read; not peer-reviewed journal claims; original cost model here is simpler (span, sum of frets, hand-position shift). |
| Keating, M. B. *An Algorithmic Approach to Jazz Guitar Voice-Leading Chord Fingerings* (Dartmouth senior thesis, 2020) | Constraint/search formulation of guitar voice-leading fingerings | Search snippet; thesis not fully read; cited as related work only. |
| ISMIR 2023 paper `000086`: *Quantifying the ease of playing song chords on the guitar* (`https://archives.ismir.net/ismir2023/paper/000086.pdf`) | Rubric-based guitar playability; supports fretboard/ergonomic constraints as real musical factors | Search-indexed abstract/snippet; PDF fetch failed during this round; not used for exact numbers. |
| ISMIR 2023 paper `000046`: *Algorithmic harmonization of tonal melodies using weighted pitch context vectors*; `000103`: *Polar Manhattan displacement: measuring tonal distances between chords* | Recent ISMIR context for harmony/voice-leading evaluation | Snippets only; not direct implementation dependencies. |
| Singh, S., Kierat, ? (2025). *Graph-Based Algorithm for Generating Beginner-Friendly Guitar Chord Voicings*. Zenodo DOI [10.5281/zenodo.17067805](https://doi.org/10.5281/zenodo.17067805) | Very recent graph-based guitar voicing work; graph nodes encode fretboard positions, edge weights encode span/string-skip/finger ordering | **Preprint/uncertain peer review**; search snippet only; cited as contemporary context, not relied on for proof. |
| ISMIR 2021 late-breaking `000018`: *Harmonize this melody: automatic four-part harmony generation using neo-Riemannian voice-leading*; Hörnel (2004) *ChordNet* | Historical/modern context for DP/learning harmonisation and voice-leading constraints | Snippets/abstracts; not implemented. |

## Synthesis / DSP sources

| Source | Claim/mechanism used | Notes / uncertainty |
|---|---|---|
| Chowning, J. M. (1973). *The Synthesis of Complex Audio Spectra by Means of Frequency Modulation*. Journal of the Audio Engineering Society 21(7), 526–534. CCRMA page: `https://ccrma.stanford.edu/papers/synthesis-of-complex-audio-spectra-means-of-frequency-modulation` | FM sideband spectra from carrier/modulator; historical low-compute bright timbres; our `fm` waveform with non-negative index and integer ratio | Paper metadata/abstract consulted; original mathematical implementation written here; no code/samples copied. |
| Casio CZ-101 / Phase Distortion (PD) synthesis (1984) — Casio sound-source history `https://music.casio.com/ja/soundsource/vol02.html`, Wikipedia overview `https://en.wikipedia.org/wiki/Phase_distortion_synthesis`, Piano & Synth Magazine history `https://pianoandsynth.com/casio-cz-synth-history-1984-1986/` | Historical phase-warp waveform generation with piecewise distortion of a sine phase; our `pd` waveform with explicit breakpoint and DC-mean removal | Historical/consumer sources; no Casio code, ROM tables, or samples copied; our warp is a simple original piecewise map, not a Casio emulation. |
| Karplus, K., Strong, A. (1983). *Digital Synthesis of Plucked-String and Drum Timbres*. Computer Music Journal 7(2), 43–55. DOI [10.2307/3680062](https://doi.org/10.2307/3680062); author page `https://users.soe.ucsc.edu/~karplus/digitar.html` | Historical delay-line plucked-string synthesis with very little computation; shortlisted/deferred | Abstract/author note read; not prototyped this round. |
| Jaffe, D. A., Smith, J. O. (1983). *Extensions of the Karplus-Strong Plucked-String Algorithm*. Computer Music Journal 7(2), 56–69. DOI [10.2307/3680063](https://doi.org/10.2307/3680063); PDF `https://musicweb.ucsd.edu/~trsmyth/papers/KSExtensions.pdf` | Fractional delay/allpass tuning, pick-direction/position, damping/stiffness extensions; shortlisted/deferred | Search-indexed snippets plus CCRMA selected-extensions page; full PDF fetch timed out; cited with that uncertainty. |
| Smith, J. O. *The Extended Karplus-Strong Algorithm* / EKS (Jaffe–Smith 1983), CCRMA `https://ccrma.stanford.edu/~jos/lumped/Extended_Karplus_Strong_Algorithm.html` and `https://ccrma.stanford.edu/%7ejos/Mohonk05/Extended_Karplus_Strong_EKS_Algorithm.html` | Historical/standard physical-modelling reference equations and extension list | Online reference read via search snippets; not implemented here. |
| Parker, J. D., Zavalishin, V., Le Bivic, E. (2016). *Reducing the aliasing of nonlinear waveshaping using continuous-time convolution*. DAFx-16, Brno. PDF `https://dafx.de/paper-archive/2016/dafxpapers/20-DAFx-16_paper_41-PN.pdf` | Origin of first-order antiderivative antialiasing (ADAA): divided difference of the antiderivative of a memoryless nonlinearity | Search-indexed abstract/PDF metadata; formula derived/implemented independently; no code copied. |
| Bilbao, S., Esqueda, F., Parker, J. D., Välimäki, V. (2017). *Antiderivative Antialiasing for Memoryless Nonlinearities*. IEEE Signal Processing Letters 24(4). DOI [10.1109/lsp.2017.2675541](https://doi.org/10.1109/lsp.2017.2675541) | Higher-order/analytical ADAA formulation context | Indexed record/snippet; implementation here uses LUT-derived first/second antiderivatives. |
| Gabrielli, L., D'Angelo, S., La Pastina, P. P., et al. (2022). *Antiderivative Antialiasing for Arbitrary Waveform Generation*. IEEE/ACM TASLP. DOI [10.1109/taslp.2022.3198007](https://doi.org/10.1109/taslp.2022.3198007) | Applying ADAA to arbitrary waveform generation (sawtooth/phasor input); conceptual basis for arbitrary phase waveform LUT approach | Indexed record only; formula cross-checked against DAFx 2025 snippet. |
| Werner, K. J., Azelborn, E. (2023). *Antialiasing Piecewise Polynomial Waveshapers*. DAFx-23, Copenhagen. PDF `https://dafx.de/paper-archive/2023/DAFx23_paper_61.pdf` | Modern DAFx context for antialiasing nonlinear/piecewise waveshapers; our `pd` waveform is piecewise in phase | Search snippet; not directly used as a formula source. |
| Zheleznov, V., Bilbao, S. (2024). *Interpolation Filters for Antiderivative Antialiasing*. DAFx-24, Guildford. PDF `https://www.dafx.de/paper-archive/2024/papers/DAFx24_paper_33.pdf` | Modern ADAA interpolation filter research; motivates reporting table/interpolation size trade-offs | Search snippet; our prototype uses linear table interpolation, not their cubic kernels. |
| Gabrielli, L., Squartini, S. (2025). *Simplifying Antiderivative Antialiasing with Lookup Table Integration*. DAFx-25, Ancona. Abstract/PDF `https://www.dafx.de/paper-archive/2025/DAFx25_paper_30.pdf`; archive page `https://www.dafx.de/paper-archive/details/RwSEHYmiyYoDh3yJkkIiWw` (seed) | LUT integration of f(x) to obtain F(x) without closed-form symbolic antiderivative; central mechanism of prototype 2 | Search-indexed abstract/text snippets (PDF fetch failed); equations/implementation independently derived and verified against independent oracle. Paper lists three authors in one snippet but archive metadata gives Gabrielli & Squartini; cite with this metadata uncertainty. |
| Välimäki, V., Huovilainen, A. (2007). *Antialiasing Oscillators in Subtractive Synthesis*. IEEE Signal Processing Magazine 24(2). DOI [10.1109/msp.2007.323276](https://doi.org/10.1109/msp.2007.323276) | PolyBLEP/BLEP context; shortlisted comparator | Search snippet; not used in prototype. |
| Lehtonen, H.-M., Pekonen, J., Välimäki, V. (2012). *Audibility of aliasing distortion in sawtooth signals and its implications for oscillator algorithm design*. JASA 132(3). DOI [10.1121/1.4748964](https://doi.org/10.1121/1.4748964) | Perceptual audibility of aliasing motivates separating measured alias dB from human audition | Search snippet; no listening tests in this round. |
| FAUST (Functional AUdio STreams), `https://faust.grame.fr/` (seed); compiler/licence files `https://github.com/grame-cncm/faust/blob/master-dev/COPYING.txt` | Seed for future DSP-language/architecture inspiration: declarative signal graph → compiled inner loop, no runtime interpreter in callback | FAUST is GPL/LGPL-family software (COPYING.txt shows GNU Lesser General Public License v2.1 or later for compiler; Fedora notes mixed GPL/LGPL/BSD/MIT components). **No FAUST code or compiler output was copied or linked.** Used as conceptual seed only. |

## Other contemporary context (not evidence)

- arXiv [2503.11956](https://arxiv.org/abs/2503.11956) (2025 preprint), *Computational Extraction of Intonation and Tuning Systems from Multiple Microtonal Monophonic Vocal Recordings with Diverse Modes* — cited only as an uncertain defer candidate; no code/data used.
- Wikipedia pages on Tymoczko, neo-Riemannian theory, phase distortion, Karplus–Strong were consulted only for orientation; primary papers above own the claims.

## Evidence hygiene

- Search snippets were obtained via the workspace `web_search` tool; PDF fetch
  failed for several URLs, so those citations rely on indexed abstract/text
  snippets and are marked accordingly. No novelty claim is made from abstracts.
- Nothing in `F:\Projects\simon` was modified; snapshot inspection used
  `git show`/`git grep`/GitHub raw API read-only. Round 6 code imports no
  production modules and adds no dependencies.

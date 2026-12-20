# Annotated bibliography and provenance notes

Access dates: 2026-12-20. This is a mathematical/provenance list, not a complete
historical canon; Graphics owns the full historical bibliography. "Verified"
means the cited page/abstract was actually fetched or searched in this session;
"metadata" means bibliographic record/abstract only, full text not accessed.
No third-party code was copied; implementations are original from definitions.

## Primary historical / artist statements

- **[W1] John Whitney, *Digital Harmony: On the Complementarity of Music and
  Visual Art* (Peterborough, NH: Byte Books/McGraw-Hill, 1980).** Internet
  Archive full text: https://archive.org/stream/DigitalHarmony_201611/Digital%20Harmony_djvu.txt.
  Verified passages: ch. VI "The Idea of Differential Dynamics — Pythagoras
  Revisited" describes element rates 1X, 2X, 3X, 4X; instrument parameters RD
  (radius differential) and TD (theta differential) distribute elements.
  Used for harmonic rotor bank and independent motion streams.
- **[W2] John Whitney Sr., "Notes on Permutations", *Film Culture* 53–54–55
  (Spring 1972), p. 78.** Online at Center for Visual Music:
  https://www.centerforvisualmusic.org/WhitneyNotesPerm.htm. Verified: 281
  points in independent orbits; ordered rose/symmetrical figures appear when
  parameters reach whole-number ratios; consonance/dissonance analogy.
  Historical note: this is artist testimony, not a formal algorithm listing.
- **[M1] Vera Molnár, "Toward Aesthetic Guidelines for Paintings with the Aid
  of a Computer", *Leonardo* 8(3) (1975): 185–189.** DOI
  https://doi.org/10.2307/1573236. Cited/verified via GART's sourced article
  "Vera Molnár and the 1% of disorder", which quotes and summarizes the
  grid-perturbation and omission rules. Original article itself was not
  downloaded; historical attribution should be treated as secondary evidence
  until full text is checked.
- **[M2] Vera Molnár, "1% de désordre" documentation and 1986 interview context.**
  GART article (fetched): https://www.gartbook.com/stories/molnar-one-percent-disorder.
  Verified secondary account of hand-executed *machine imaginaire* (from 1959),
  Sorbonne/Orsay FORTRAN/plotter work (from 1968), `Interruptions` and
  `(Des)Ordres`, and bounded disorder. Good source for GART's mathematical
  restatement, not a substitute for the artist's original manuscript.
- **[S1] Zdeněk Sýkora, interview with Vítek Čapek (1986).** Official artist
  site: https://www.zdeneksykora.cz?language=en&s=156. Verified: collaboration
  with mathematician Jaroslav Blažek from 1960s; structured grids, tangents,
  lines and randomness. Cites their detailed system description in *Leonardo*
  3 (1970): 409–413. Used for structured grid/randomness lineage; exact 1970
  paper not independently fetched here.
- **[K1] Yoichiro Kawaguchi, "A morphological study of the form of nature",
  *ACM SIGGRAPH Computer Graphics* 16(3) (1982).** DOI
  https://doi.org/10.1145/965145.801284 (also 800064.801284). Metadata and
  abstract verified: shells, horns, tusks, claws, spiral plants generated through
  algorithmic spiral/ramification structure rather than measured object data;
  SIGGRAPH archive entry confirms 1982 presentation. Full paper was paywalled/
  403 via archive page, so specific formulas are **not** claimed as verified.
- **[L1] Aristid Lindenmayer, "Mathematical models for cellular interactions in
  development I. Filaments with one-sided inputs", *Journal of Theoretical
  Biology* 18(3) (1968): 280–299.** DOI
  https://doi.org/10.1016/0022-5193(68)90079-9. Verified abstract/metadata;
  original PDF indexed at UCL teaching page. Used for parallel rewriting model.
- **[B1] Nestor Burtnyk and Marceli Wein, "Computer-Generated Key-Frame
  Animation", *Journal of the SMPTE* 80(3) (1971): 149–153.** DOI
  https://doi.org/10.5594/j07698. Full HTML transcription fetched at
  https://content-animation.org.uk/animation_systems/burtnyk_smpte.htm.
  Verified: in-between frames computed by interpolating between key frames;
  separate interpolation laws and frame counts per cel; stroke-to-stroke mapping
  subdivides/concatenates strokes to equalize point counts; acceleration/
  deceleration laws can differ by axis. Basis for correspondence-first morphing.
- **[T1] Alan M. Turing, "The Chemical Basis of Morphogenesis", *Philosophical
  Transactions of the Royal Society B* 237(641) (1952): 37–72.** DOI
  https://doi.org/10.1098/rstb.1952.0012. Established foundational
  reaction–diffusion model; abstract-level confirmation via search results.
- **[P1] John E. Pearson, "Complex Patterns in a Simple System", *Science*
  261(5118) (1993): 189–192.** DOI https://doi.org/10.1126/science.261.5118.189;
  arXiv https://arxiv.org/abs/patt-sol/9304003. Abstract fetched: Gray–Scott
  variant produces spots/stripes/irregular patterns from finite perturbations.
  Used as motivation for Gray–Scott reference step, not as a claim that all
  parameter regions produce patterns quickly.
- **[Lz1] Edward N. Lorenz, "Deterministic Nonperiodic Flow", *Journal of the
  Atmospheric Sciences* 20(2) (1963): 130–141.** DOI
  https://doi.org/10.1175/1520-0469(1963)020<0130:DNF>2.0.CO;2. Verified
  metadata/abstract: deterministic ODEs with bounded nonperiodic solutions.
  Mentioned as canonical chaos provenance; not implemented in this round.
- **[G1] Branko Grünbaum and G. C. Shephard, *Tilings and Patterns* (New York:
  W. H. Freeman, 1987), ISBN 0-7167-1193-1.** Bibliographic metadata verified;
  standard mathematical source for symmetry/tilings. Used for dihedral and
  tessellation background, not for copied code.
- **[C1] John Conway's Game of Life, popularized in Martin Gardner,
  "Mathematical Games", *Scientific American* 223(4) (1970): 120–123.**
  Standard B3/S23 rule used; historical citation is canonical, exact original
  column not fetched in full here.
- **[R7] Internal prior research lane, SIMON-MATH-007 (Round 7).**
  `research/mathematics/round7/FINDINGS.md`, `SOURCES.md` at base `dcc314b`.
  Verified here: exact rotation/spiral cells with Buneman/Chin–Scuro lineage;
  Weyl/Roberts low-discrepancy; Neumaier summation; CORDIC negative result.
  Reused conceptually and extended to visual projection/feedback/morphing.

## Mathematical background and secondary sources

- **Jules Antoine Lissajous (1850s).** Lissajous/oscillographic curves named for
  his optical vibration studies; standard equation used here is
  `x=sin(a t+φ), y=sin(b t+ψ)`. Original memoir bibliographic details were not
  independently fetched in this session; treat the historical attribution as
  standard background while the equation is established mathematics.
- **Hermann Weyl, "Über die Gleichverteilung von Zahlen mod. eins", *Mathematische
  Annalen* 77 (1916): 313–352.** Canonical additive equidistribution result;
  used in prior Round 7 and referenced there; this mission reused low-discrepancy
  concepts but did not add a new claim.
- **[R3] SIMON mathematics research Round 3 field trees** and **[R7]** above,
  verified in this checkout: stateless scalar/vector field expression, SSA tape,
  forward dual gradients; informs audit distinction between field evaluation
  and stateful CA/RD evolution.
- **Brent Roberts, "The Unreasonable Effectiveness of Quasirandom Sequences"
  (2018), extremelearning.com.au.** Secondary source for R² plastic-constant
  sampling; claims were re-measured in Round 7 with independent discrepancy/
  integration oracles (documented honest wrinkle at N=1000). Not re-measured in
  this mission.
- **Release source (repository truth).** `v0.1.0` tag merged at `9794085`;
  inspected `src/core/builtins.ts`, `src/stdlib/{math,rand,time,pattern,gfx,scene}.ts`,
  `src/baby/maths/*`, `src/baby/graphics/README.md`, `src/baby/sound/README.md`,
  `docs/RELEASE_NOTES_0.1.md`, `docs/MULTIMEDIA_ARCHITECTURE.md`. Release code
  and docs are the authoritative capability evidence.

## Limitations of historical evidence

1. Kawaguchi full paper not accessed; do not attribute a specific growth equation
   to him without reading the paper or a reliable technical account.
2. Molnár's 1975 *Leonardo* article was not downloaded; GART's secondary
   account supplies the explicit grid/omission equations. Distinguish her
   documented principles from modern restatements.
3. Sýkora's 1970 *Leonardo* article is cited through the artist interview; the
   original PDF/page was not independently retrieved.
4. Lorenz/Turing references are canonical provenance, not algorithm audits for
   this round; implementations here are original educational reference kernels.
5. Video feedback and analogue oscillographic hardware history are left to the
   Graphics historical workstream; this dossier supplies the point-map model and
   explicitly warns that raster feedback is not mathematically identical to it.

## Internal references

- Graphics mission contract: `job-20261220-df6ebc69` (SIMON-VISUAL-RESEARCH-001).
- Intercom message IDs: `0f13ef6b-f5ab-41a9-a2c2-275a63a3e438` (Maths ack/split),
  `e4219925-a038-4e2f-9a91-b83ead950757` and
  `af444981-abd3-4642-b409-73d22013e672` (Graphics contract/priority list).
- Lantern Keeper: unavailable in this session; repository/Git truth used.

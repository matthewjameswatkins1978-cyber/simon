# The Lost Languages of Computer Art — Historical & Technical Dossier

**Contract:** SIMON-VISUAL-RESEARCH-001 · **Lane:** `research/graphics/lost-languages/`
**Baseline:** SIMON v0.1.0 (`9794085`) · **Date:** 2026-12-20

This dossier investigates computer graphics and electronic art from roughly
1950–1995 (extending outside that window where a technique demands it) as
**expressive instruments** rather than simulations of physical reality. It
separates documented history from modern reconstruction and speculation.

Evidence labels used throughout this collection:

| Label | Meaning |
|---|---|
| **[DOC]** | Documented in a source fetched and read during this research (`BIBLIOGRAPHY.md` marks fetched vs search-verified). |
| **[LIT]** | Established literature / art-historical consensus cited from stable knowledge; **not** independently fetched this session. Treat as a research lead needing archival confirmation. |
| **[INF]** | Reasonable inference from documented mechanisms or implementation constraints. |
| **[REC]** | Modern reconstruction / prototype in this collection; explicitly not a claim about historical implementation. |
| **[HYP]** | Hypothesis or design conjecture. |

## 0. Scope, method, and missing dependency

Method: bounded web/archival research (public sources, mostly museum, artist,
and technical-history pages), then careful separation of what was *documented*
from what is *our reconstruction*. Prior graphics research in this lane
(`research/graphics/` Rounds 1–7, `d654d40`) was reused rather than repeated;
the released v0.1.0 implementation was inspected read-only and audited in
`SIMON-AUDIT.md`.

**Missing dependency recorded:** the related Toolglass dossier
`Before-Computers-Learned-to-Look-Real-Research-Dossier.md` was **not located**
in the accessible workshop trees (`F:\Projects`, `D:\Projects`, including the
Toolglass repositories; filename search returned no match) and Google Drive was
not mounted in this session. Lantern Keeper was unavailable (`studio_context`
reported no registered context tool and a stale mirror, 113647 minutes old).
Research continued independently. This collection is not claimed to extend that
dossier's exact contents; it overlaps thematically and should be reconciled by
Lucy/Pip when the dossier is available. No Toolglass article was written or
published.

---

## 1. Oscillographic origins: light as mathematical curve

### Ben Laposky (1914–2000), *Oscillons* / *Electronic Abstractions*, 1950–1960 **[DOC]**

Laposky, a mathematician and sign-painter in Cherokee, Iowa, manipulated
electronic waveforms on an analogue cathode-ray oscilloscope and photographed
them onto high-speed film. He called the results *Oscillons* or *Electronic
Abstractions*; the first exhibition (Sanford Museum, 1953) toured to over 200
US institutions. The V&A's collection record describes the works as
"Lissajous-figures displayed on an Oscilloscope on photographic paper" and dates
composite colour photographs to 1960. Laposky is reported to have produced
around 10,000 negatives, of which few survive. **[DOC]** (V&A collection record;
Laposky's own *Electronic Abstractions* paper is indexed at Monoskop and
*Leonardo*).

The expressive lesson is not "oscilloscope effect". It is that a **two-channel
signal plotted against itself** turns frequency ratio, relative amplitude and
phase into a spatial figure; slight parameter changes reshape the entire image.
The CRT's phosphor persistence is part of the instrument (see also vector
displays and display hacks, §2).

### Vector and point displays; display hacks **[DOC]**

The DEC PDP-1 Type 30 display was a **point-plotting** CRT — not a raster and
not a line-drawing vector display — 1024×1024 addressable locations at 8
intensities (about 512 visibly distinguishable per axis), with long-sustain P7
phosphor. Programs refreshed points; brightness and spot overlap were part of
the look. Minsky's *Minskytron* ("Tri-Pos: Three-Position Display", early
1960s) coupled three "oscillators" using an integer-only circle update:

```
x := x - (y >> 4)
y := y + (x >> 4)      // note: new x is fed straight back
plot(x, y)
```

Minsky noted this produces a very round, stable ellipse whose size depends on
the initial point and whose angular velocity depends on epsilon = 1/16; if
epsilon is a power of two no multiplication, roots, sines or cosines are
needed. This is a **two-register linear recurrence** (a rotation matrix with
determinant slightly below 1) — the same algebra as harmonic oscillators and
the Duffing/symplectic steppers in modern SIMON `std.math`. **[DOC]** (masswerk
Minskytron archive / HAKMEM 149).

Other display hacks (e.g. *Munching Squares*, ca. 1962) used XOR/periodic
integer functions to produce evolving patterns from almost no memory. The
PDP-1 had no framebuffer; the image was a **trajectory in time**, not a stored
image. This is a core "lost language": **visual form as a compact recurrence**.

---

## 2. Harmonic motion and visual music

### John Whitney Sr. (1917–1995) **[DOC]**

Whitney's pre-digital machinery was built from surplus wartime hardware: an
analogue computer derived from an anti-aircraft gun director, used for films
including *Catalog* (1961). From 1966 to 1969 he was artist-in-residence at
IBM, with Jack Citron writing IBM 360 programs; films include *Homage to
Rameau* (after Rameau's 1722 *Treatise on Harmony*), *Permutations* (1968),
*Matrix I–III* (1971–72) and *Arabesque* (1975). His 1980 book *Digital
Harmony* states the principle: give every element its own speed in
**whole-number ratios** — the second twice the first, the third three times,
and so on — so that all elements realign whenever the slowest completes one
cycle. Intermediate alignments form stars, spirals and straight lines; the same
ratio structures underlie Lissajous figures and musical consonance. **[DOC]**
(JAEV note on *Digital Harmony*, with references; primary book text is on the
Internet Archive).

### James Whitney (1921–1982) and the cautionary attribution **[DOC]**

James Whitney's *Yantra* (1950–57) is often called a "computer film" but was
made by meticulous hand-drawing: punched holes / dot stencils, solarisation,
colour filters, mattes, optical printing, multiple exposure and mirror effects
over roughly ten years. The Center for Visual Music errata explicitly rejects
the claim that *Yantra* was made with John's analogue computer ("rotating
tables"); his later *Lapis* (1963–66) is the one sometimes described as
computer-like. **[DOC]** (CVM errata, *Articulated Light*, Moritz retrospective)

**Method note:** this is exactly the kind of claim we must not repeat
casually. *Yantra* is a documented example of **hand-made pseudo-computational
imagery** — a precursor to the British pseudo-CGI tradition (§7) — not evidence
of early computer animation. Its actual principle (point-lattice symmetry,
slow growth, long-form meditative rhythm) remains interesting as an expressive
target, while its production history must be described accurately.

### Mary Ellen Bute (1906–1983) **[LIT]**

Bute's "seeing sound" films (e.g. *Synchromy No. 4*, *Escape*, *Spook
Sport)* and her oscilloscope-based experiments are standard references for
visual music; she worked with electronic television and oscilloscope imagery
and with Leon Theremin on early visual-music instruments. Her abstract cinema
predates practical digital computers and establishes the **screen as a
time-based visual instrument** whose phrasing follows musical form. The
specifics of her oscilloscope patents/instruments should be checked in the
BFI/archival record before technical claims are treated as [DOC]. **[LIT]**

**Reading:** Whitney's harmonic series and Bonačić's finite fields (§5) are the
two clearest historical cases of **one mathematical law generating both image
and sound independently**. Whitney's is continuous/harmonic; Bonačić's is
discrete/algebraic.

---

## 3. Algorithmic plotter drawing and controlled disorder

The plotter generation (c. 1965–1975) is the ancestor of modern generative art
and the cleanest historical precedent for SIMON's "program as data + host
produces output" architecture: a program computes a list of pen movements, a
mechanical plotter draws them slowly. **[INF]**

- **Georg Nees (1926–2016)** — mathematician at Siemens, Erlangen; built/used a
  Zuse Graphomat Z64 flatbed drawing machine from 1964 and wrote ALGOL programs.
  His *Locken* (1965) connects circle segments whose radius and length come from
  random numbers; *Rot* issue 19 (Feb 1965) published statements by Max Bense
  and Nees's computer drawings — among the first publicly exhibited programmed
  artistic images. **[DOC]** (DAM artist page, search-verified; *Computer
  Graphic Re-Visited*).
- **Frieder Nake (b. 1938)** — Stuttgart 1965 exhibition; *Quadrate werden rot*
  (1966 plotter drawing): an algorithm introducing random variables so the
  outcome cannot be fully predicted. Nake described the pipeline as program on
  punch card → plotter translation into drawing. **[DOC]** (V&A collection
  record, search-verified).
- **Vera Molnár (1924–2023)** — developed the *machine imaginaire* for ten years
  before touching a computer, writing and executing step-by-step instructions
  by hand; in 1968 she used a Sorbonne plotter and FORTRAN. Her principle:
  a **tiny dose of disorder** (often described as ~1%) brings geometric order
  to life; systematic transformations of a small motif across grids. **[DOC]**
  (GART, V&A exhibition coverage, search-verified).
- **Manfred Mohr (b. 1938)** — plots algorithmic transformations of cubes and
  higher-dimensional forms; P-021 (1969–70) rotates a cube and extends its
  edges to a surrounding square, alternating fixed extensions and rotation.
  **[DOC]** (emohr.com cube pages, V&A P-197, search-verified).
- **Zdeněk Sýkora (1920–2011)** — with mathematician Jaroslav Blažek from 1964;
  first computer-aided *Lines* structures 1965. Randomness is used for **all**
  line parameters (position, direction, width, colour) while rules isolate
  boundary lines and select clusters; the result balances mathematical
  exactness with chance. **[DOC]** (zdeneksykora.cz, Monoskop, Spalter
  collection, search-verified).
- **New Tendencies / Zagreb (1961–1973)** — international movement in Zagreb
  with *Tendencies 4* (1968–69) focused on "Computer and Visual Research" and
  *Bit international* (1968–73); it connected artists, engineers and theorists
  across East and West. **[DOC]** (ZKM, Darko Fritz, search-verified).

**Expressive lesson:** the plotter's constraint (pen up/down, straight
segments, one ink, long execution) made **procedure and permutation** the
subject. Disorder was not noise for its own sake; it was bounded, seeded or
probability-weighted variation inside an exact geometric rule. This is already
closely aligned with SIMON's deterministic, data-shaped composition model.

---

## 4. Hybrid electronic imagery, colour, and early raster painting

### Bell Labs and Lillian Schwartz (1927–2025) **[DOC]**

Schwartz joined Bell Laboratories as one of its first resident artists in 1968.
*Pixillation* (1970) combined computer-generated patterns made with Ken
Knowlton's **EXPLOR** language (rectangular arrays of black/white/twinkling
dots, internally alphanumeric characters; 240×340 arrays) with hand-painted
film, crystal-growth microphotography and post-production colour. Bell Labs'
S-C 4020 microfilm recorder was a key output device; *UFOs* (1971), *Mutations*
(1972), *Enigma* (1972) followed, with music by F. Richard Moore. **[DOC]**
(CHM, transmediale, Knowlton/EXPLOR abstract, search-verified).

EXPLOR's idea — **explicit patterns + local operations + randomness on a
bounded character grid** — is a direct ancestor of cellular-automata art,
stipple/halftone fields and SIMON's bounded scene/grid recipes.

### Quantel Paintbox and David Hockney **[DOC]**

Quantel's **DPB-7001 Digital Paint Box** launched at NAB 1981 (production model
NAB 1982), priced about $250,000, first customer The Weather Channel. It was a
24-bit real-colour, real-time broadcast graphics computer with a
pressure-sensitive stylus and drawing tablet (described as the first such
stylus/tablet UI in this context), pop-up menus, and painting functions
implemented in specialised hardware ICs (effectively "a giant accelerated
graphics card"); storage was a >100 lb, 335 MB Fujitsu drive. **[DOC]** (TV Tech
40th-anniversary history; Powerhouse collection; search-verified).

David Hockney tried the Paintbox in 1985 at BBC producer Michael Deakin's
invitation; *Painting with Light* was broadcast in 1986/87 (BBC2, Griffin
Productions), featuring Hockney, Larry Rivers, Jennifer Bartlett and Howard
Hodgkin. Hockney described the activity as "painting with light on glass":
direct electronic mark-making where the surface is luminous and the erase/undo
model differs from paint. **[DOC]** (Hockney Foundation chronology, BBC
listing, Open Culture, search-verified).

**Two lessons:** (1) the Paintbox's influence came from **direct manipulation
and colour** — an artist's instrument, not a 3D renderer; (2) the 1980s
"Paintbox look" (saturated colour, glow, airbrush gradients) is itself a
recognisable visual language that later became a cliché. Revival value lies in
its **parameters** (pressure/stylus velocity, palette, layer/undo, video
keying), not in copying its gloss. **[INF]**

### Peter Foldes (1924–2001) and key-frame interpolation **[DOC]**

*Hunger* (1974, Oscar-nominated) used the NRC Canada **key-frame animation**
system by Nestor Burtnyk and Marceli Wein (SMPTE paper 1971; skeleton technique
1976): the animator draws key line drawings and the computer interpolates
in-between frames, producing the film's rubbery metamorphic flow of figures and
objects. **[DOC]** (SMPTE 1971, content-animation archive, Computer History
Museum, search-verified).

Mechanically, early "morphing" is **correspondence + interpolation**: matching
stroke/vertex order between key drawings, then applying separate interpolation
laws per cel/line. This is shape interpolation as data, not a raster warp.

### Lillian Schwartz / colour; David Hockney / electronic colour

Both extend the "colour as instrument" line: Schwartz's layered film colour and
Hockney's luminous palette on Paintbox show colour chosen in a **screen
emissive space**, not matched to pigment. SIMON's `baby.graphics` already has
OKLab/OKLCH conversion, harmony palettes, mixing, WCAG contrast and transparent
glaze/bleed/print recipes (`SIMON-AUDIT.md`).

---

## 5. Finite fields, cybernetic objects and shared audio-visual law

### Vladimir Bonačić (1935–1999), Zagreb, 1968–1971 **[DOC — primary discovery of this study]**

Bonačić worked at the Ruđer Bošković Institute in Zagreb (head of the
Laboratory of Cybernetics 1969–73; PhD 1967 on pattern recognition). From 1968
under New Tendencies he built **custom-hardware dynamic objects** based on
**Galois fields** — finite-field polynomial pattern generators.

Documented specifics (Darko Fritz, *Vladimir Bonacic – the early works, Zagreb
1968–1971*):

- *G.F.E 32-S* (1969–70): a screen of 1,024 white light pixels driven by a
  special-purpose field generator computing Galois fields; four consecutive
  symmetrical patterns; a clock variable between 0.1 s and 5 s per step; at 2 s
  a pattern repeats in approximately **274 years**. On the back were 32 light
  indicators and 32 push buttons allowing any pattern in the sequence to be read
  or set in binary. **[DOC]**
- *GF.E (16,4)* (1969–71): 178×178×20 cm, 1,024 light fields in 16 colours,
  **three Galois field generators** driving the grid, interacting with
  generators controlling sound through **four loudspeakers**. The observer could
  influence sound (e.g. exclude tones) and visual speed/looping; the total
  audio-visual composition comprised **1,048,576 different visual patterns and
  64 sound oscillators**, playable in 6 seconds or stretched to 24 days. **[DOC]**
- *Random 63* (1969): 63 independent true random-generator bulbs — his only
  work using true randomness. He explicitly criticised randomness in computer
  art, preferring **pseudo-randomness whose mathematical law can be observed**
  and criticised computer art that merely simulates existing art ("do not paint
  like Mondrian or compose like Beethoven"). **[DOC]**

**Why this matters for SIMON:** Bonačić anticipated by decades a practical
**shared deterministic generator** driving both a visual lattice and a sonic
score, with an enormous period from a tiny state. An 8-bit maximal-length LFSR
has period 255; a 20-bit polynomial already gives 1,048,575 states. This is
cheaper and more structurally coherent than "audio visualisation" and fits
SIMON's exact, seeded, no-ambient-randomness philosophy. It directly inspired
original Study 08 (`08-galois-counterpoint`). **[REC]**

### Edward Zajec (1938–2021) and Analívia Cordeiro **[DOC / LIT]**

- **Edward Zajec**, Slovenian/Italian artist active in Zagreb and later
  Buffalo, is associated with early algorithmic visual composition and
  computer-generated films/installations under New Tendencies; his work belongs
  to the same programme of systematic visual research. Specific software/works
  should be verified in the ZKM/Ars Electronica archives before citation as
  [DOC]. **[LIT]**
- **Analívia Cordeiro (b. 1954)**, Brazilian artist/dancer, created *M3×3*
  (1973), documented as one of the first dance choreographies made specifically
  for video using computer image processing, developed with her father
  Waldemar Cordeiro's circle in São Paulo. Her later *The Programming
  Choreographer* (1977) articulates dance notation as computation. **[DOC]**
  (Shanken paper, Cordeiro archive, Right Click Save interview, search-verified)
- **Waldemar Cordeiro (1925–1973)** coined *Arteônica* (1968–73) and organised
  the 1971 Arteônica exhibition at FAAP, São Paulo; used an IBM 360/44 at
  USP/Campinas for computer-aided works, explicitly linking Concrete art's
  constructive programme to computation and criticising imitation of
  reality. **[DOC]** (ISEA archive, waldemarcordeiro.com, search-verified)

---

## 6. Overlooked international developments

### Japan: Computer Technique Group (CTG), 1966–1969 **[DOC]**

Founded in Tokyo in December 1966 by Masao Kohmura, Haruki Tsuchiya, Kunio
Yamanaka and Jun'ichirō Kakizaki (later ~10 members), CTG used an IBM 7090 at
the Scientific Data Center. Works included *Running Cola is Africa!* and
early **shape interpolation / morphing** works, plus distortion studies of
portraits (Kennedy, Monroe), and they were the only Japanese participants in
*Cybernetic Serendipity* (ICA London, 1968). Their stated position was neither
praising nor cursing machine civilisation but examining the human–machine
relationship. **[DOC]** (ragnardigital.art CTG history/timeline, systemken,
artscape, DADA, search-verified). CTG is a major omission from many Western
canons and a direct link between concrete design and algorithmic image
transformation.

### Eastern Europe beyond Zagreb **[DOC/LIT]**

- **New Tendencies** (Zagreb) and *Bit international* connected experimental
  artists across the socialist and Western spheres; Bonačić and colleagues
  (Ivan Picelj, Aleksandar Srnec, etc.) are central. **[DOC]**
- **Czechoslovakia:** Zdeněk Sýkora and Jaroslav Blažek (Lines, 1965 onward)
  built an early sustained computer-aided structural-painting practice. **[DOC]**

### Latin America **[DOC]**

- Brazil: Waldemar Cordeiro's *Arteônica* and Analívia Cordeiro's
  computational choreography (see §5). Argentina/Mexico had parallel
  cybernetic/kinetic scenes (e.g. *Arte y Cibernética*, CAYC Buenos Aires 1969
  — further research lead; not independently verified this session). **[LIT]**

### Continental Europe **[DOC]**

- Germany: Nees (Siemens/Erlangen), Nake (Stuttgart), Max Bense's information
  aesthetics at Stuttgart (the *Rot* 19 publication). **[DOC]**
- France/Hungary: Vera Molnár (Budapestborn, Paris) and Manfred Mohr (Paris from
  1968, first solo computer-art show at ARC/Musée d'Art Moderne 1971). **[DOC/LIT]**
- Japan: CTG (§ above), plus later Kawaguchi procedural growth (§7).

### Britain: production techniques and pseudo-CGI

Britain's distinctive contribution was often **hybrid and pragmatic**, and
critically important for a graphics framework that expects to live on modest
hardware:

- **Rod Lord / Pearce Studios — *The Hitchhiker's Guide to the Galaxy* (BBC
  TV, 1981): NOT computer graphics [DOC].** BBC Graphics had studied computer
  animation and rejected it as impractical/expensive. Pearce Studios hand-inked
  key drawings on cels, Letraset text line by line, contact-printed black-on-
  clear tracings onto **photographic lith film** to reverse them into clear
  lines/text on opaque black, punched 35 mm film sprocket holes into strips and
  registered them to sheets with cellotape, cut **coloured lighting gels** to
  stick behind liths, painted separate mattes for multiple exposures, and shot
  on a single-frame Newman-Sinclair camera with a double-register pin gate at
  about 2 frames/second, slipping gels/masks letter by letter to make text and
  lines appear. Rod Lord's own detailed account documents every step. **[DOC]**
  (rodlord.com H2G2 Background; BBC Cult page confirms "not computer
  generated").
- **Terrahawks (1983–86) title sequence — "hand-drawn CGI" [DOC].** Kevin
  Davies and Rod Lord were involved; Kevin Davies used hand-drawn cel animation
  to imitate computer graphics for the opening/closing titles; Rod Lord and
  John Percy produced animation on a computer that was plotted out on paper by
  Davies for parts of the sequence. The exact division of techniques is
  described in Davies's documentary *Hand Drawn CGI*; treat line-level details
  as [DOC] at summary level, [LIT] for finer claims. **[DOC/LIT]**
- **Knightmare (1987–94) — hybrid painted bluestage + digital compositing
  [DOC].** Blue-screen chromakey voids; original dungeon rooms hand-painted by
  David Rowe matching the void dimensions; **The Travelling Matte Company**
  used a **Spaceward Supernova** computer to composite backdrops and add
  lighting/effects. A **luminescence-sensitive** key transferred subtle
  brightness variations from set shadows to the graphics. Later series
  photographed real locations and digitally enhanced/mapped them against the
  void; final series moved to fully CGI. **[DOC]** (knightmare.com chromakey
  page).
- **Digital Pictures (London)** — British post-production/VFX house; associated
  with *Max Headroom* (1985–87) whose look mixed hand-painted animation cels,
  prosthetics and early computer graphics; BAFTA best graphics 1986 awarded to
  **Rod Lord and Peter Tupy**; Paintbox used extensively for graphics. Exact
  technical credits for Digital Pictures' internal systems are less clearly
  documented in fetched sources; record as **[DOC/LIT]** (AIGA, Cartoon Brew,
  search-verified; needs archive confirmation). **[DOC/LIT]**
- **Quantel Paintbox** as British broadcast instrument (§4). **[DOC]**
- **BBC and independent experimental graphics**: BBC Graphics (Douglas Burd
  consulted on H2G2), BBC *Painting with Light* (1986/87), BBC Micro / Acorn
  graphics ecosystems, and teletext/Ceefax/Oracle constrained character
  graphics are leads; not all verified in depth this session. **[LIT]**

**Synthesis of the British lesson:** the most memorable British screen
graphics of the period often achieved a "digital" look through **constraint and
craft** — reversed-out line on black, gel colours, motion-control repetition,
text compositing, blue-screen luma key — rather than through a general-purpose
renderer. This is a design resource for SIMON: **a constrained, imperfect medium
can read as more distinctive than a general realistic one.** **[INF]**

---

## 7. Procedural organic growth

- **Yoichiro Kawaguchi (b. 1952)** presented his **growth model** at SIGGRAPH
  1982: a self-organising algorithm simulating growth/division of organisms in
  3D, producing fleshy, continuously transforming forms (e.g. *Growth*,
  *Morphogenesis*). His work moved procedural organic modelling into mainstream
  computer animation. **[DOC]** (DAM, Le Random, search-verified; technical
  papers should be consulted for equations — the summary here is [DOC] at the
  level of method and [LIT] for exact recurrence). Modern SIMON analogues exist
  in `baby.graphics`: `gfx.field_dla` (Witten–Sander diffusion-limited
  aggregation), `gfx.field_phyllotaxis` (Vogel spiral), `gfx.vector_lsystem`,
  `gfx.ink_spirograph/guilloche` etc. (`SIMON-AUDIT.md`).
- **Reaction–diffusion / Turing patterns** (Turing 1952; Gray–Scott): a
  standard formal model for organic marking and morphogenesis; historically
  tied to biological modelling and later generative art. Iterative solvers are
  parameter-sensitive and expensive to converge; in SIMON they belong host-side
  with a fixed budget, not in pure planning. **[DOC/LIT]**

---

## 8. Electronic video feedback and scan processing (1950s–1980s) **[DOC]**

Video feedback's visual language — recursive zoom, vortex, colour cycling,
self-similar tunnels — was explored by Nam June Paik, Steina and Woody Vasulka
and others from the late 1960s. The **Rutt/Etra Scan Processor** (Steve Rutt
and Bill Etra, prototyped 1972–73 with WNET TV Lab support, commercialised
1975 by Rutt Electrophysics) was an analogue scan processor: it took the
incoming video raster and allowed its scanning/deflection to be modulated,
turning the image into a field of displaced scanlines and re-timing the frame
relative to sync ("a machine that manipulates images in time"). **Dan Sandin's
Image Processor** (1971–73, inspired by Moog modular synthesis) treated video
as a patchable signal-processing instrument; the **Vasulkas'** video
synthesizers and the **Chicago Circle** (Sandin/Phil Morton) and **Stephen
Beck's** Video Synthesiser pursued "playing images as music". **[DOC]**
(Fondation Langlois, Video History Project, Monoskop/Furlong 1983, Vasulka
archive, search-verified).

Mechanically, analogue feedback is a recurrence:
`frame_{n+1}(x) = f(frame_n(Ax + b), feedback parameters)` with phosphor lag,
camera/CRT gain and geometric transform A (zoom/rotate/translate). The visual
consequences are the same as our raster feedback reconstruction in Study 05:
accumulation, decay, trails, symmetry breaking, non-linear saturation. Scan
processors add **per-row/per-column spatial displacement** driven by the video
luminance itself — an analogue predecessor of shader displacement.

---

## 9. Raster displacement, palette cycling, indexed colour

- **Indexed colour / palette cycling [DOC/LIT]:** early framebuffers stored an
  index per pixel into a colour look-up table; changing the table changes image
  colours without touching pixel memory. Cycling palette indices (e.g. shifting
  LUT entries) produces motion (water, fire, plasma) at almost no compute cost —
  popular in 1980s/90s demoscene and paint programs; documented in systems such
  as Shoup's SuperPaint and the Kajiya–Sutherland–Cheadle framebuffer (256 RGB
  palette). **[DOC]** (open wiki/indexed color references, search-verified).
  In SIMON, palette-as-data is straightforward (`std.gfx.hsl_hex`,
  `baby.graphics` OKLCH helpers, `palette_harmony`), and cycling is a pure list
  rotation (`rotate`/`cycle`); applying it to raster pixels needs a host
  framebuffer.
- **Raster/scanline manipulation and early glitch [DOC/LIT]:** Jamie Fenton's
  *Digital TV Dinner* (1978) manipulated a Bally game console's video output to
  frame a crash screen as image; 1970s experiments with hardware bugs and
  signal breakdown laid groundwork for glitch art. **[DOC]** (Glitchology
  history, search-verified; primary sources to verify). The Rutt/Etra scan
  processor (§8) is the systematic analogue version of raster displacement.
- **Colour interference / optical mixing:** halftone screens, misregistration,
  duotone, and gel/lith overlays produce colour through spatial/optical mixture
  rather than RGB averaging; these are visible in print and Paintbox-era TV
  graphics and are already well supported by `baby.graphics` press/optics/pixel
  recipes (`SIMON-AUDIT.md`). **[INF/DOC]**

---

## 10. From the history to the research question

**What might computer graphics have become if it had prioritised distinctive
visual expression alongside realism?**

The historical record suggests at least six alternative centres of gravity,
each with a compact mathematical core:

1. **Motion as harmony** (Whitney, Lissajous, Minskytron): visual form as a
   low-dimensional recurrence in phase/time; beauty from ratio and symmetry
   breaking rather than geometry complexity.
2. **Procedure as authorship** (Molnár, Nake, Nees, Mohr, Sýkora): a small
   program plus bounded chance; the artist designs the system and its
   constraints, not every mark.
3. **Constraint as style** (Rod Lord, Terrahawks, Knightmare, Paintbox):
   hardware/medium limits (line-only lith, gel colour, chromakey, 24-bit
   framebuffer) produce a recognisable visual voice; deliberate imperfection
   and hybrid craft beat generic realism.
4. **Shared generative law** (Whitney ratios, Bonačić Galois fields, Cordeiro
   choreography): one structure yields image, sound and movement independently,
   without audio-visualisation.
5. **Memory as medium** (video feedback, Rutt/Etra, phosphor persistence,
   palette cycling): the screen as a time-integrating instrument where decay
   and accumulation are expressive parameters.
6. **Everyday hybrid production** (Schwartz/Knowlton EXPLOR, Foldes/NRC
   interpolation, CTG morphing, CTG/Bell Labs microfilm): mixing hand-made and
   computed imagery, with the seams visible and meaningful.

**Which historical techniques are most promising when combined with musical
structures, mathematical composition and live performance?** The strongest
candidates are those whose state is a small mathematical object that can be
touched live: harmonic ratio/phase sets (Whitney), bounded stochastic rules
(Molnár/Sýkora), finite-field/LFSR state (Bonačić), feedback recurrence
(video/scan processing), bounded rewriting/growth (L-systems/Kawaguchi), and
time-parameterised transforms/scores (Cordeiro). All are cheap enough for
modest hardware and deterministic enough for reproducible performance; all can
be driven by the same exact rational clock as music (`std.time`,
`std.pattern`), and each yields **a different kind of visual voice** rather
than one monolithic effect. [HYP — to be tested in future studies]

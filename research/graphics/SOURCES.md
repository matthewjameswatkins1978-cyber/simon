# SOURCES — research/graphics (SIMON-GRAPHICS-001)

Accessed 2026-12-17. Verification method per entry: **fetched** = page content
retrieved and read this session; **search-verified** = surfaced with URL and
summary in this session's web searches; **numerically verified** = constants or
behaviour reproduced by this lane's tests; **book/paper** = established
literature cited from stable bibliographic knowledge.

## Colour mathematics

1. Björn Ottosson, *A perceptual color space for image processing* (OKLab),
   2020 — https://bottosson.github.io/posts/oklab/
   (**fetched**; **numerically verified**: OKLab matrices in `geom.js` reproduce
   the published red value L=0.6279553606, a=0.2248630610, b=0.1258462983 to
   1e-4 and round-trip sRGB↔OKLab to 2e-6). Supports: colour-as-3-numbers,
   OKLCH gradient interpolation (mechanism 7).
2. CSS Color Module Level 4 (W3C) — OKLab/OKLCH in the CSS standard, gamut
   mapping (**search-verified**; design glossary/colortable references). Supports:
   interoperability of the proposed colour representation with the web platform.

## Signed distance fields

3. Inigo Quilez, *The Smooth-Minimum operator (Smooth-Union)* —
   https://iquilezles.org/articles/smin/ (**fetched**). Supports: polynomial
   `smin` blend used in `geom.js` and demo 02 (mechanism 4).
4. Inigo Quilez, *2D distance functions* —
   https://iquilezles.org/articles/distfunctions2d/ (**fetched**; note
   `/articles/2dfunctions/` is a 404). Supports: exact 2D primitives
   (sdCircle/sdBox/sdSegment reproduced in `geom.js`).
5. Charles Loop & Jim Blinn, *Resolution Independent Curve Rendering using
   Programmable Graphics Hardware*, SIGGRAPH 2005 —
   https://www.microsoft.com/en-us/research/wp-content/uploads/2005/01/p1000-loop.pdf
   (**search-verified**). Supports: implicit-curve rendering on GPU as the
   vector-quality path behind SDF/raster strategies (efficiency finding).

## Grammars and procedural generation

6. Przemyslaw Prusinkiewicz & Aristid Lindenmayer, *The Algorithmic Beauty of
   Plants*, Springer 1990 — free electronic edition:
   https://algorithmicbotany.org/papers/abop/ (**search-verified**, chapter PDFs
   surfaced). Supports: L-systems, turtle interpretation, branching structures
   (mechanism 5; demo 01's rules are from this tradition).
7. A. R. Smith III / Lindenmayer lineage; algae system (L-system origin,
   Lindenmayer 1968) — **numerically verified**: tests reproduce the Fibonacci
   word sequence A, AB, ABA, ABAAB, …
8. A. M. Turing, *The Chemical Basis of Morphogenesis*, Phil. Trans. R. Soc. B
   1952 (**book/paper**); Gray–Scott model usage in contemporary generative art
   (**search-verified**, e.g. interactive reaction–diffusion studies). Supports:
   field-based procedural pattern formation as a Round 2 candidate.

## Geometry and transforms

9. Gerald Farin, *Curves and Surfaces for CAGD: A Practical Guide* — de
   Casteljau subdivision, Bézier properties (**book/paper**). Supports: mechanism
   3; the flattening tolerance test in `geom.test.js` is this lane's own.
10. Alan Borning, Greg Badros et al., *Cassowary* constraint solver (UIST 2000 /
    ACM TOCHI) — https://www.badros.com/greg/papers/cassowary-tr.pdf and
    https://github.com/gjbadros/cassowary (**search-verified**). Supports:
    constraint-based layout assessment (mechanism 9).
11. David Hestenes & Garret Sobczyk, *Clifford Algebra to Geometric Calculus*,
    1984; Leo Dorst, Daniel Fontijne & Stephen Mann, *Geometric Algebra for
    Computer Science*, 2007 (**book/paper**, publisher listing search-verified).
    Supports: rotor/versor assessment (rejected-as-primary, see
    RECOMMENDATIONS.md).
12. Branko Grünbaum & G. C. Shephard, *Tilings and Patterns*, W. H. Freeman
    1987; John Conway et al., *The Symmetry of Things* 2008 (**book/paper**).
    Supports: the 17 wallpaper groups theorem (mechanism 8). Live implementations
    cross-checked (**search-verified**): integer lattice-coordinate operation
    recipes for all 17 groups.

## Language, creative coding and human/AI representations

13. Harold Abelson & Andrea A. diSessa, *Turtle Geometry*, MIT Press 1981;
    Seymour Papert, *Mindstorms*, 1980; Logo (Feurzeig, Papert, Solomon, 1967–69)
    (**book/paper**, history search-verified). Supports: turtle-as-pedagogy and
    turtle-as-fold lineage (mechanism 1).
14. Casey Reas & Ben Fry, *Processing: A Programming Handbook*, MIT Press 2007;
    processing.org overview and Processing Foundation oral history
    (**search-verified**). Supports: "sketching with code", immediate-mode
    drawing API shape, beginner-simple design intent.
15. LLM4SVG (semantic SVG tokens), SVGen (arXiv 2508.09168), Chat2SVG (CVPR
    2025) (**search-verified**). Supports: current frontier of LLM-generated
    vector graphics — evidence that structured, semantic, editable vector code
    beats raw raster-ish paths for model generation (motivates machine-oriented
    path records over raw SVG strings).
16. Tzu-Mao Li et al., *Differentiable Vector Graphics Rasterization for Editing
    and Learning* (diffvg), SIGGRAPH Asia 2020 — https://github.com/BachiLi/diffvg
    (**search-verified**). Supports: frontier note and rejection rationale
    (nondeterministic/learning-dependent — not Simon-core material).

## Generative art practice

17. Vera Molnár, Sol LeWitt, Manfred Mohr — algorithmic/instruction art
    tradition (**book/paper**, e.g. LeWitt's "paragraphs on conceptual art";
    generative-design literature). Supports: "program as artwork specification"
    framing for Simon's human-writable recipes.
18. Casey Reas / Ben Fry lineage and p5.js; "How Wallpaper was made" integer
    matrix walkthrough (**search-verified**). Supports: demo 03 implementation
    shape (ops as integer 2×3 matrices in lattice coordinates).

## Verification policy

Only claims backed by the tests in `prototypes/lib/geom.test.js`, the measured
demo statistics in `evidence/`, or the fetched/search-verified entries above are
stated as established in `FINDINGS.md`. Everything else is labelled hypothesis or
speculation. No large downloads were made; all fetches were page-sized.

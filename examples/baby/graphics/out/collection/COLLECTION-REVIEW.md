# Collection Review — eight artworks and the programmable study

Measurements below are machine output (Artificial Eyes over committed
analysis records). Artistic notes are judgement, kept separate by design.

## Measurements

| Piece | neg.space | symmetry | textObs | textPairs | contrastMin | focalQ | clipped | warnings |
|---|---|---|---|---|---|---|---|---|
| Harmonic Engraving sleeve (front) | 0.406 | 0.921 | 0 | 0 | 8.93 | 4 | 75 | bbox overlaps are numerous (expected for layered texture); unintended occlusion shows up in textObstructions |
| Constructive Interference No. 1 | 0.5 | 0.77 | 0 | 0 | 0 | 2 | 167 | bbox overlaps are numerous (expected for layered texture); unintended occlusion shows up in textObstructions |
| Growth Study (specimen sheet) | 0.693 | 0.426 | 0 | 0 | 5.66 | 1 | 0 | none |
| The Quiet Machine (editorial plate) | 0.286 | 0.815 | 0 | 0 | 5.87 | 1 | 0 | bbox overlaps are numerous (expected for layered texture); unintended occlusion shows up in textObstructions |
| Velvet Funk (printed groove) | 0.362 | 0.973 | 0 | 0 | 5.41 | 3 | 0 | bbox overlaps are numerous (expected for layered texture); unintended occlusion shows up in textObstructions |
| Velvet Spiral (three lanes) | 0.506 | 0.891 | 0 | 0 | 5.61 | 2 | 2 | bbox overlaps are numerous (expected for layered texture); unintended occlusion shows up in textObstructions |
| The Expressive Machine (data score) | 0.096 | 0.897 | 11 | 0 | 5.22 | 1 | 0 | bbox overlaps are numerous (expected for layered texture); unintended occlusion shows up in textObstructions; text is crossed by 11 other element(s); check legibility |
| A Grammar of Weather (programmable plate) | 0.151 | 0.902 | 6 | 0 | 5.1 | 3 | 0 | bbox overlaps are numerous (expected for layered texture); unintended occlusion shows up in textObstructions; text is crossed by 6 other element(s); check legibility |

## Artistic notes (judgement, not measurement)

- **Harmonic Engraving sleeve (front)** — Strong title lockup over deliberate negative space; the p6m lattice bleed is intentional (recorded as informed art direction). Woodcut colophon on the back reads as carved block after tuning.
- **Constructive Interference No. 1** — Deliberate asymmetry with golden-section horizon; weighted symmetry metric correctly avoids the near-symmetric mislabel. Corner-bleed hatch anchors the composition after the look-fix.
- **Growth Study (specimen sheet)** — Family variation is the subject; airy negative space is intentional for a specimen plate. Two render bugs (blank specimens, soil collision) were found and fixed by looking.
- **The Quiet Machine (editorial plate)** — Technical-diagram hierarchy works; the footer/body collision was caught by eye and later became the textObstructions metric. Densest page in the collection — appropriate for a mechanism feature.
- **Velvet Funk (printed groove)** — The 1/80 house push is visible in the mark clustering — the music's fingerprint preserved as image. Value-driven frames (01/04 identical) are by design.
- **Velvet Spiral (three lanes)** — Sound+Maths+Graphics on one grid; the spiral draws itself in over beats 0-24; field-verified interop (cartridge gradient probe checked at build).
- **The Expressive Machine (data score)** — The dense machine bed is intentional: velocity, bend and articulation remain visible as separate marks rather than being normalised into a generic visualiser. Its analysis record uses the report envelope.
- **A Grammar of Weather (programmable plate)** — Blue-noise weather, three pressure fronts and a Sound-fold staff share one seeded field. The staff is an opaque reading plate, so Artificial Eyes bbox obstruction count includes its own backing and the pressure geometry behind it; the rendered text remains clear. Small-text contrast was darkened after measurement.

## Recommended improvements (from the two sections above)

- The quiet-machine's density, the sleeve front's intended bleed and the
  Grammar of Weather staff/backing overlap are deliberate and documented.
  The programmable plate also ships with a 24-frame spring study, a
  nine-frame non-looping showreel and representative editable frame SVGs.
- Weight balance (quadrants) is recorded per piece in
  collection-review.json for future composition tuning.

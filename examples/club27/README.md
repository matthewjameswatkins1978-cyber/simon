# Club 27 · Straight Lines

[Original Toolglass article and reference workshop](https://toolglass.co.uk/articles/club-27-straight-lines/)

Open [the offline figure](published/figure/figure.html) locally or inspect [the plate](published/plate/artwork.svg). The angle advances in 15° steps and tilt selects −30°, 0° or 30°. Use the publisher's layer proofs to isolate the sections, registration, legend and three line families.

## Rebuild

From the repository root, with the normal development dependencies installed, run

```sh
npm run build
node examples/club27/build.mjs club-output
```

The wrapper writes geometry.json for inspection and invokes the existing publisher on two independent SIMON sources. It never feeds the JSON back into SIMON. Either source works directly.

```sh
node dist/src/cli.js render examples/club27/plate.simon --out my-plate
node dist/src/cli.js render examples/club27/figure.simon --interactive --out my-figure
node dist/src/cli.js render --describe print.project3
```

## How the geometry works

Baby Maths works in the hyperplane Σxᵢ = 0 in five coordinates, with Σxᵢ³ = 0. Pair opposite coordinates and set one to zero to obtain 15 lines. Permute the five Fourier phases, orthonormalise each two-column span and compare projectors within 1e−8. This leaves 12 more lines split by permutation parity. A cubic restricted to each span is checked at four distinct parameter values. The plate keeps the original chart and camera axes as fixed design inputs. No published endpoints or contour vertices are production inputs.

The algorithm intersects each plane with the affine chart and clips the resulting line to a common ball. The contours use 21 masked slices of 111 × 111 samples and linear edge interpolation. Orient each path with positive field values on the left, then retain up to 16 vertices. This reproduces the original print sampling, including its approximation error. The line residual is separate from contour interpolation error.

## Reuse and limits

- The print profile exposes print.dot, print.cross, print.matrix_product, print.qr, print.null_space, print.solve, print.factor_square, print.clip_ball and print.project3. Use render --describe for executable examples. Matrix inputs are row-major, up to 12 × 12. QR returns Q as columns. The least-squares solver requires full column rank. At numerical singularity factor_square returns determinant zero and an empty inverse.
- Projection takes degrees in SIMON and radians in the TypeScript camera. Focal distance zero in SIMON selects orthographic projection. Clip before projecting points at or behind the camera.
- Baby Maths exports spatial, euclidean and implicit for custom equations. The author supplies pure callbacks. Dense arrays are bounded at 64, bisection at 100 steps and adaptive midpoint subdivision at 8,192 visits. Subdivide oscillatory intervals before sampling. Marching squares allows 512 cells per side, face-connected marching cubes 48 and 120,000 triangles. Zero crossings use linear interpolation and centre signs resolve ambiguous faces. The mesh is for drawing and does not guarantee manifold topology or consistent winding.
- Baby Graphics exports spatial and plot for grids, vector fields, wireframes, surface triangles, projection, clipping and named scene expressions. clipFaceBall approximates the circular boundary with an inscribed polygon of 4–512 sides. plot returns each layer's mark count even when hidden. The publisher still enforces its own source, fuel and mark limits.
- The fixed construction charges 80,000 fuel for lines and 1,120,000 for sections. See published/plate/budget.json for measured totals. The interactive publisher bakes 72 states. Reader playback performs no field sampling.

## Independent verification

Download workshop.zip from the article. In a separate Python environment install Playwright and its Chromium browser, or set CHROME_PATH to an existing Chrome executable.

```sh
python examples/club27/verify.py workshop.zip club-output
```

The verifier uses only the archive's original SVG and segments as references. It compares the multiset of marks including geometry, text and style, ignoring internal element indices and draw order. It then opens the new offline HTML and independently projects all 7,776 coordinates, checking family colours and a maximum allowed error of 0.00051 drawing units. Python is only needed for this check.

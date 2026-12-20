/**
 * Optional host-side typed-array helper for exact unsigned squared Euclidean
 * distance transforms on larger sprite and distance-field atlases.
 *
 * Browser + Node pure (zero node:*, eval, or Function).
 * Excluded from embedded/runtime profiles.
 *
 * NOTE: Computes UNSIGNED squared Euclidean distance (dist2). Do NOT treat
 * unsigned EDT values as signed distance fields (SDF) without a separate
 * signed-contour contract.
 */

export const EDT_ATLAS_DEFAULTS = Object.freeze({
  defaultMaxCells: 1_048_576, // 1024 x 1024
  hardMaxCells: 4_194_304, // 2048 x 2048
});

export interface EdtAtlasInput {
  readonly width: number;
  readonly height: number;
  readonly mask: readonly (boolean | number)[] | Uint8Array;
  readonly maxCells?: number;
}

export type EdtAtlasResult =
  | {
      readonly ok: true;
      readonly kind: "unsigned_squared_euclidean";
      readonly width: number;
      readonly height: number;
      readonly dist2: Float64Array;
      readonly bytes: number;
    }
  | {
      readonly ok: false;
      readonly code:
        | "GRID_DIMENSIONS"
        | "GRID_TOO_LARGE"
        | "GRID_MASK_LENGTH"
        | "GRID_SEED_INVALID"
        | "GRID_EMPTY";
      readonly message: string;
    };

function dt1d(f: Float64Array, n: number, out: Float64Array): void {
  const INF = Number.POSITIVE_INFINITY;
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = 0;
    for (;;) {
      const p = v[k]!;
      s = (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
      if (s <= z[k]!) {
        k -= 1;
        if (k < 0) {
          k = 0;
          break;
        }
        continue;
      }
      break;
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k += 1;
    const p = v[k]!;
    const dq = q - p;
    out[q] = dq * dq + f[p]!;
  }
}

export function computeSquaredEdtAtlas(input: EdtAtlasInput): EdtAtlasResult {
  const { width, height, mask } = input;
  const cap = input.maxCells ?? EDT_ATLAS_DEFAULTS.defaultMaxCells;
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    !Number.isSafeInteger(cap) ||
    cap < 1 ||
    cap > EDT_ATLAS_DEFAULTS.hardMaxCells
  ) {
    return {
      ok: false,
      code: "GRID_DIMENSIONS",
      message: `Invalid EDT atlas dimensions (${String(width)}x${String(height)}) or cap (${String(cap)})`,
    };
  }
  const cells = width * height;
  if (!Number.isSafeInteger(cells) || cells > cap) {
    return {
      ok: false,
      code: "GRID_TOO_LARGE",
      message: `EDT atlas cell count (${cells}) exceeds cap (${cap})`,
    };
  }
  if (!mask || mask.length !== cells) {
    return {
      ok: false,
      code: "GRID_MASK_LENGTH",
      message: `Mask length (${mask ? mask.length : 0}) must equal width*height (${cells})`,
    };
  }

  // Validate seeds before allocating Float64Array
  let anySeed = false;
  for (let i = 0; i < cells; i++) {
    const v = mask[i];
    if (v === true || v === 1) {
      anySeed = true;
    } else if (v !== false && v !== 0) {
      return {
        ok: false,
        code: "GRID_SEED_INVALID",
        message: `Mask entry at index ${i} must be boolean or 0/1`,
      };
    }
  }
  if (!anySeed) {
    return {
      ok: false,
      code: "GRID_EMPTY",
      message: "EDT atlas requires at least one true/1 seed cell",
    };
  }

  const INF = (width + height) * (width + height) + 1;
  const f = new Float64Array(cells);
  for (let i = 0; i < cells; i++) {
    const v = mask[i];
    f[i] = v === true || v === 1 ? 0 : INF;
  }

  const col = new Float64Array(Math.max(width, height));
  const out = new Float64Array(Math.max(width, height));

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) col[y] = f[y * width + x]!;
    dt1d(col, height, out);
    for (let y = 0; y < height; y++) f[y * width + x] = out[y]!;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) col[x] = f[y * width + x]!;
    dt1d(col, width, out);
    for (let x = 0; x < width; x++) f[y * width + x] = out[x]!;
  }

  return {
    ok: true,
    kind: "unsigned_squared_euclidean",
    width,
    height,
    dist2: f,
    bytes: f.byteLength,
  };
}

export function sampleEdtAtlas(atlas: Extract<EdtAtlasResult, { ok: true }>, x: number, y: number): number {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || x >= atlas.width || y < 0 || y >= atlas.height) {
    throw new RangeError(`sampleEdtAtlas (${x}, ${y}) out of bounds for ${atlas.width}x${atlas.height}`);
  }
  return atlas.dist2[y * atlas.width + x]!;
}

export function edtAtlasToEuclidean(
  atlas: Extract<EdtAtlasResult, { ok: true }>
): { readonly kind: "unsigned_euclidean"; readonly width: number; readonly height: number; readonly dist: Float64Array } {
  const dist = new Float64Array(atlas.dist2.length);
  for (let i = 0; i < dist.length; i++) {
    dist[i] = Math.sqrt(atlas.dist2[i]!);
  }
  return {
    kind: "unsigned_euclidean",
    width: atlas.width,
    height: atlas.height,
    dist,
  };
}

// Independent oracle/checker for Round 6 synthesis prototype.
// Deliberately imports nothing from synth.mjs.

export function oracleWaveValue(wave, phase) {
  const u = phase - Math.floor(phase);
  if (wave.kind === "sine") return Math.sin(2 * Math.PI * u);
  if (wave.kind === "pd") {
    const b = wave.break;
    const w = u < b ? u / (2 * b) : 0.5 + (u - b) / (2 * (1 - b));
    const mean = (4 * b - 2) / Math.PI;
    return Math.sin(2 * Math.PI * w) - mean;
  }
  if (wave.kind === "fm") {
    return Math.sin(2 * Math.PI * u + wave.index * Math.sin(2 * Math.PI * wave.ratio * u));
  }
  throw new Error("oracle: unknown wave");
}

// Exact antiderivative for sine and piecewise phase distortion; for FM use
// composite Simpson quadrature in phase.
function pdIntegral(phase) {
  // integral_0^phase sin(2*pi*PD(u)) du for phase in [0,1]
  return null;
}

export function oracleWaveIntegral(wave, phase, { quadratureSteps = 4096 } = {}) {
  // Periodic function with zero mean; integrate from 0 to phase in [0,1],
  // mapping phase into [0,1] via periodic shift if outside.
  const u = phase - Math.floor(phase);
  if (wave.kind === "sine") return -(Math.cos(2 * Math.PI * u) - 1) / (2 * Math.PI);
  if (wave.kind === "pd") {
    const b = wave.break;
    const mean = (4 * b - 2) / Math.PI;
    const inner = (x) => {
      if (x <= b) {
        return -(b / Math.PI) * (Math.cos(2 * Math.PI * (x / (2 * b))) - 1) - mean * x;
      }
      const first = -(b / Math.PI) * (Math.cos(Math.PI) - 1) - mean * b;
      const y = 0.5 + (x - b) / (2 * (1 - b));
      const second = -((1 - b) / Math.PI) * (Math.cos(2 * Math.PI * y) - Math.cos(Math.PI));
      return first + second - mean * (x - b);
    };
    return inner(u);
  }
  if (wave.kind === "fm") {
    if (u === 0) return 0;
    const n = quadratureSteps;
    const h = u / n;
    let sum = oracleWaveValue(wave, 0) + oracleWaveValue(wave, u);
    for (let i = 1; i < n; i++) sum += (i % 2 === 1 ? 4 : 2) * oracleWaveValue(wave, i * h);
    return (h / 3) * sum;
  }
  throw new Error("oracle: unknown wave");
}

export function oracleAdaaLutOutput(wave, freq, sr, frames, tableSize = 2048) {
  // Independent implementation: high-resolution midpoint integration into a
  // table of antiderivative values, then ADAA1 divided differences.
  const K = tableSize;
  const samples = new Float64Array(K);
  let mean = 0;
  for (let k = 0; k < K; k++) {
    const v = oracleWaveValue(wave, k / K);
    samples[k] = v;
    mean += v;
  }
  mean /= K;
  const F = new Float64Array(K);
  for (let k = 1; k < K; k++) {
    F[k] = F[k - 1] + ((samples[k - 1] - mean) + (samples[k] - mean)) / (2 * K);
  }
  const evalF = (phase) => {
    const u = phase - Math.floor(phase);
    const pos = u * K;
    const i = Math.min(K - 1, Math.floor(pos));
    const frac = pos - i;
    const a = F[i];
    const b = i + 1 === K ? 0 : F[i + 1];
    return a + frac * (b - a);
  };
  const d = freq / sr;
  const out = new Float64Array(frames);
  let prev = startPhase0();
  function startPhase0() { return -d; }
  let prevF = evalF(prev);
  for (let n = 0; n < frames; n++) {
    const x = n * d;
    const curF = evalF(x);
    out[n] = Math.abs(d) < 1e-12 ? oracleWaveValue(wave, x - d / 2) : (curF - prevF) / d;
    prevF = curF;
  }
  return out;
}

export function oracleDftPowerMetrics(signal, sampleRate, freq, { marginBins = 4 } = {}) {
  const N = signal.length;
  const a0 = 0.35875, a1 = 0.48829, a2 = 0.14128, a3 = 0.01168;
  const win = new Float64Array(N);
  for (let n = 0; n < N; n++) {
    const t = (2 * Math.PI * n) / (N - 1);
    win[n] = a0 - a1 * Math.cos(t) + a2 * Math.cos(2 * t) - a3 * Math.cos(3 * t);
  }
  const half = N / 2;
  const powers = new Float64Array(half + 1);
  for (let k = 1; k <= half; k++) {
    let re = 0;
    let im = 0;
    for (let n = 0; n < N; n++) {
      const x = signal[n] * win[n];
      const ang = (-2 * Math.PI * k * n) / N;
      re += x * Math.cos(ang);
      im += x * Math.sin(ang);
    }
    powers[k] = re * re + im * im;
  }
  const df = sampleRate / N;
  const mask = new Uint8Array(half + 1);
  const maxH = Math.floor((sampleRate / 2) / freq);
  for (let k = 1; k <= maxH; k++) {
    const bin = Math.round((k * freq) / df);
    if (bin < 1 || bin > half) continue;
    for (let b = Math.max(1, bin - marginBins); b <= Math.min(half, bin + marginBins); b++) mask[b] = 1;
  }
  let total = 0, harm = 0, alias = 0;
  for (let k = 1; k <= half; k++) {
    total += powers[k];
    if (mask[k]) harm += powers[k];
    else alias += powers[k];
  }
  return {
    aliasDb: 10 * Math.log10(Math.max(alias, 1e-30) / Math.max(harm, 1e-30)),
    total,
    harm,
    alias,
  };
}

export function oracleSignalStats(signal) {
  let peak = 0, sumSq = 0, sum = 0;
  for (let i = 0; i < signal.length; i++) {
    const v = signal[i];
    if (Math.abs(v) > peak) peak = Math.abs(v);
    sumSq += v * v;
    sum += v;
  }
  return { frames: signal.length, peak, rms: Math.sqrt(sumSq / signal.length), dc: sum / signal.length };
}

export function oracleMaxAbsDiff(a, b) {
  if (a.length !== b.length) throw new Error("oracle: length mismatch");
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > max) max = d;
  }
  return max;
}

export { pdIntegral };

// Additional mechanism (justified): additive spectral synthesis renders the phase
// world's exact-rational score to actual audio, making regimes perceptually distinct
// in fact, not just in data. Sine partials + exponential decay; deterministic; WAV out.
// This also closes Round 4's open wavelet question in miniature: smooth tones are
// synthesised spectrally (where they belong), not via Haar (see Round 4 negative result).

export const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Render events [{onset:[n,d], midi, velocity}] to a 16-bit mono WAV Buffer. Bounded duration. */
export function renderScoreWav(events, { maxSeconds = 10, sampleRate = 22050 } = {}) {
  const nSamples = Math.floor(maxSeconds * sampleRate);
  const mix = new Float32Array(nSamples);
  for (const e of events) {
    const onsetSec = e.onset[0] / e.onset[1]; if (onsetSec >= maxSeconds) continue;
    const start = Math.floor(onsetSec * sampleRate), freq = midiHz(e.midi), gain = 0.25 * (e.velocity ?? 0.8);
    const dur = Math.min(nSamples - start, Math.floor(sampleRate * (e.midi < 40 ? 0.9 : 0.45)));
    for (let i = 0; i < dur; i++) {
      const t = i / sampleRate;
      mix[start + i] += gain * Math.exp(-t * 6) * (Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(4 * Math.PI * freq * t));
    }
  }
  let peak = 0; for (const v of mix) peak = Math.max(peak, Math.abs(v));
  const norm = peak > 0.95 ? 0.95 / peak : 1;
  const pcm = Buffer.alloc(44 + nSamples * 2);
  pcm.write("RIFF", 0); pcm.writeUInt32LE(36 + nSamples * 2, 4); pcm.write("WAVEfmt ", 8);
  pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(sampleRate, 24); pcm.writeUInt32LE(sampleRate * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34);
  pcm.write("data", 36); pcm.writeUInt32LE(nSamples * 2, 40);
  for (let i = 0; i < nSamples; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix[i] * norm)) * 32767), 44 + i * 2);
  return pcm;
}
export const wavPeak = (buf) => { let p = 0; for (let o = 44; o + 1 < buf.length; o += 2) p = Math.max(p, Math.abs(buf.readInt16LE(o)) / 32767); return p; };

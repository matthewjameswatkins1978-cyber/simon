import { check, plan } from "../src/core/index.js";
import { createExhibitHost } from "../src/host/exhibit-capabilities.js";
import { run } from "../src/host/runner.js";
import { ALL_STD_LIBRARIES } from "../src/stdlib/index.js";

const DEFAULT_SOURCE = `// SIMON-004 Cross-Media Exhibit
type Config = {
  hits: num,
  steps: num,
  rotate_k: num,
  reverse_pat: bool,
  invert_pitch: bool,
  tuning: text,
  seed: num
}
type PulseCtx = {
  hits: num, steps: num, invert_pitch: bool, tuning: text, seed: num, hue_base: num
}

fn pulse_to_cmd(active: bool, idx: num) -> { kind: text, val: num } {
  if active { { kind: "fwd", val: 26 + (idx % 3) * 8 } } else { { kind: "turn", val: 45 } }
}
fn pulse_pair(active: bool, idx: num) -> list<{ kind: text, val: num }> {
  [pulse_to_cmd(active, idx), { kind: "turn", val: if active { 135 } else { 30 } }]
}
fn idx_to_cmd(idx: num, pat: list<bool>) -> list<{ kind: text, val: num }> {
  pulse_pair(at_or(pat, idx, false), idx)
}
fn seg_to_action(seg: { x1: num, y1: num, x2: num, y2: num }, color: text) -> action {
  gfx.segment(seg.x1, seg.y1, seg.x2, seg.y2, color, 2.2)
}
fn step_event(idx: num, ctx: PulseCtx) -> list<action> {
  let beat_dur = time.rat(1, 2)
  let t_start = time.mul(time.rat(idx, 1), beat_dur)
  let base_step = music.scale_degree(0, [0, 2, 4, 7, 9], idx * 2 - 2)
  let pitch_step = if ctx.invert_pitch { music.invert(base_step, 4) } else { base_step }
  let hz = music.step_to_hz(pitch_step, ctx.tuning)
  let color = gfx.hsl_hex(math.mod(ctx.hue_base + idx * 28, 360), 0.78, 0.62)
  let angle = idx * (360 / ctx.steps)
  let rad = angle * math.pi() / 180
  [
    music.tone(hz, t_start.n, t_start.d, beat_dur.n, beat_dur.d, 0.82, pitch_step, ctx.tuning),
    anim.keyframe(t_start.n, t_start.d, cos(rad) * 42, sin(rad) * 42, 1 + (idx % 3) * 0.25, angle, color)
  ]
}
on compose(e: Config) -> list<action> {
  let rot_pat = euclid(e.hits, e.steps) |> rotate(e.rotate_k)
  let pat = if e.reverse_pat { rot_pat |> reverse() } else { rot_pat }
  let indices = range(0, e.steps)
  let cmds = indices |> map_ctx(pat, idx_to_cmd) |> flatten()
  let segs = gfx.turtle_path(cmds, gfx.mat_rotate(e.rotate_k * 22.5))
  let hue_base = floor(rand.next(e.seed).value * 360)
  let gfx_actions = segs |> map_ctx(gfx.hsl_hex(hue_base, 0.8, 0.64), seg_to_action)
  let pctx = { hits: e.hits, steps: e.steps, invert_pitch: e.invert_pitch, tuning: e.tuning, seed: e.seed, hue_base }
  concat(gfx_actions, indices |> map_ctx(pctx, step_event) |> flatten())
}`;

export function runExhibitRender(
  svgContainer: HTMLElement,
  statusEl: HTMLElement,
  config: { hits: number; steps: number; rotate_k: number; reverse_pat: boolean; invert_pitch: boolean; tuning: string; seed: number }
) {
  const host = createExhibitHost();
  const checked = check(DEFAULT_SOURCE, { manifest: host.manifest, libraries: ALL_STD_LIBRARIES });
  if (checked.status !== "valid") {
    statusEl.textContent = `Check failed: ${JSON.stringify(checked.diagnostics)}`;
    return null;
  }
  const planned = plan(checked, "compose", config, null);
  if (!planned.ok) {
    statusEl.textContent = `Plan failed: ${planned.error.code} ${planned.error.message}`;
    return null;
  }
  const outcome = run(planned, host.manifest, host.grants, host.executors);
  svgContainer.innerHTML = host.toSvg();
  statusEl.textContent = `status=${outcome.status} | segments=${host.segments.length} | tones=${host.tones.length} | keyframes=${host.keyframes.length} | fuel=${planned.metrics.fuelUsed}`;
  return host;
}

if (typeof document !== "undefined") {
  const svgEl = document.getElementById("svg-stage")!;
  const statusEl = document.getElementById("status")!;
  const rotEl = document.getElementById("rotate_k") as HTMLInputElement;
  const revEl = document.getElementById("reverse_pat") as HTMLInputElement;
  const invEl = document.getElementById("invert_pitch") as HTMLInputElement;
  const tuningEl = document.getElementById("tuning") as HTMLSelectElement;
  const seedEl = document.getElementById("seed") as HTMLInputElement;
  const playBtn = document.getElementById("play-btn") as HTMLButtonElement;

  let latestHost: ReturnType<typeof createExhibitHost> | null = null;
  const refresh = () => {
    latestHost = runExhibitRender(svgEl, statusEl, {
      hits: 5,
      steps: 8,
      rotate_k: Number(rotEl.value),
      reverse_pat: revEl.checked,
      invert_pitch: invEl.checked,
      tuning: tuningEl.value,
      seed: Number(seedEl.value),
    });
  };
  for (const el of [rotEl, revEl, invEl, tuningEl, seedEl]) el.addEventListener("change", refresh);
  playBtn.addEventListener("click", () => {
    if (!latestHost) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new AudioCtx();
    const now = ac.currentTime + 0.05;
    for (const t of latestHost.tones) {
      const startSec = (t.startN / t.startD) * 0.5;
      const durSec = (t.durN / t.durD) * 0.45;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(t.hz, now + startSec);
      gain.gain.setValueAtTime(0.001, now + startSec);
      gain.gain.exponentialRampToValueAtTime(t.velocity * 0.18, now + startSec + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startSec + durSec);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + startSec);
      osc.stop(now + startSec + durSec + 0.02);
    }
  });
  refresh();
}

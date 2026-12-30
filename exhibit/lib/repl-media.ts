import type { RatValue } from "../../src/core/rational.js";
import type { LookaheadAudioEngine, ScheduledNoteEvent, Waveform } from "./lookahead-scheduler.js";
import type { SvgSceneElement } from "./safe-dom.js";

function asRat(v: unknown, fallbackN = 0, fallbackD = 1): RatValue {
  if (v && typeof v === "object") {
    const r = v as { readonly n?: unknown; readonly d?: unknown; readonly num?: unknown; readonly den?: unknown };
    const n = typeof r.n === "number" ? r.n : r.num;
    const d = typeof r.d === "number" ? r.d : r.den;
    if (typeof n === "number" && typeof d === "number" && d > 0) {
      return { n: Math.trunc(n), d: Math.trunc(d) };
    }
  }
  return { n: fallbackN, d: fallbackD };
}

function normalizeWaveform(w: unknown): Waveform {
  if (w === "sine" || w === "triangle" || w === "square" || w === "sawtooth" || w === "noise") return w;
  return "triangle";
}

export function extractScore(val: unknown): { readonly bpm: number; readonly totalBeats: number; readonly notes: ScheduledNoteEvent[] } | null {
  if (!val || typeof val !== "object") return null;
  const obj = val as Record<string, unknown>;
  const score = obj.score && typeof obj.score === "object" ? (obj.score as Record<string, unknown>) : obj;
  if (!Array.isArray(score.tracks)) return null;

  const rawTempo = typeof score.tempo === "number" ? score.tempo : score.tempo_bpm;
  const bpm = typeof rawTempo === "number" && Number.isFinite(rawTempo) ? Math.max(20, Math.min(400, rawTempo)) : 120;
  const notes: ScheduledNoteEvent[] = [];
  let maxEndBeat = 4;

  for (const tr of score.tracks) {
    if (!tr || typeof tr !== "object") continue;
    const t = tr as Record<string, unknown>;
    const waveform = normalizeWaveform(t.instrument);
    const evs = Array.isArray(t.events) ? t.events : [];
    for (const ev of evs) {
      if (!ev || typeof ev !== "object") continue;
      const e = ev as Record<string, unknown>;
      const valRec = e.value && typeof e.value === "object" ? (e.value as Record<string, unknown>) : null;
      const hz =
        typeof e.hz === "number" && Number.isFinite(e.hz)
          ? e.hz
          : valRec && typeof valRec.step === "number" && Number.isFinite(valRec.step)
            ? 440 * Math.pow(2, valRec.step / 12)
            : 0;
      const rawVel =
        typeof e.vel === "number" && Number.isFinite(e.vel)
          ? e.vel
          : valRec && typeof valRec.value === "number" && Number.isFinite(valRec.value)
            ? valRec.value
            : 0.6;
      if (hz <= 0 || rawVel <= 0) continue;
      const onset = asRat(e.onset ?? e.at, 0, 1);
      const dur = asRat(e.duration ?? e.dur, 1, 4);
      const endBeat = onset.n / onset.d + dur.n / dur.d;
      if (endBeat > maxEndBeat) maxEndBeat = Math.ceil(endBeat);
      notes.push({
        hz,
        onsetBeat: onset,
        durBeat: dur,
        gain: Math.max(0.01, Math.min(0.45, rawVel * 0.28)),
        waveform,
      });
    }
  }
  return { bpm, totalBeats: Math.max(4, maxEndBeat), notes };
}

function toSvgElements(rawList: unknown[]): SvgSceneElement[] {
  const out: SvgSceneElement[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const rawShape = (r.shape ?? r.type) as string | undefined;
    if (!rawShape) continue;
    const shape = (rawShape === "group" ? "g" : rawShape) as SvgSceneElement["type"];
    const fill = typeof r.fill === "string" && r.fill ? r.fill : undefined;
    const stroke = typeof r.stroke === "string" && r.stroke ? r.stroke : undefined;
    const sw = typeof r.strokeWidth === "number" ? r.strokeWidth : typeof r["stroke-width"] === "number" ? (r["stroke-width"] as number) : undefined;
    const fo = typeof r.opacity === "number" ? r.opacity : typeof r["fill-opacity"] === "number" ? (r["fill-opacity"] as number) : undefined;
    const tr = typeof r.transform === "string" && r.transform.trim().length > 0 ? r.transform.trim() : undefined;

    if (shape === "circle") {
      out.push({
        type: "circle",
        cx: Number(r.cx ?? 0),
        cy: Number(r.cy ?? 0),
        r: Number(r.r ?? 1),
        ...(fill ? { fill } : {}),
        ...(stroke ? { stroke } : {}),
        ...(sw !== undefined ? { "stroke-width": sw } : {}),
        ...(fo !== undefined ? { "fill-opacity": fo } : {}),
      });
    } else if (shape === "rect") {
      out.push({
        type: "rect",
        x: Number(r.x ?? 0),
        y: Number(r.y ?? 0),
        width: Number(r.width ?? 1),
        height: Number(r.height ?? 1),
        ...(fill ? { fill } : {}),
        ...(stroke ? { stroke } : {}),
        ...(sw !== undefined ? { "stroke-width": sw } : {}),
        ...(fo !== undefined ? { "fill-opacity": fo } : {}),
      });
    } else if (shape === "line") {
      out.push({
        type: "line",
        x1: Number(r.x1 ?? 0),
        y1: Number(r.y1 ?? 0),
        x2: Number(r.x2 ?? 0),
        y2: Number(r.y2 ?? 0),
        ...(stroke ? { stroke } : {}),
        ...(sw !== undefined ? { "stroke-width": sw } : {}),
      });
    } else if (shape === "polyline") {
      out.push({
        type: "polyline",
        points: Array.isArray(r.points) ? (r.points as SvgSceneElement["points"]) : [],
        ...(fill ? { fill } : {}),
        ...(stroke ? { stroke } : {}),
        ...(sw !== undefined ? { "stroke-width": sw } : {}),
      });
    } else if (shape === "polygon") {
      out.push({
        type: "polygon",
        points: Array.isArray(r.points) ? (r.points as SvgSceneElement["points"]) : [],
        ...(fill ? { fill } : {}),
        ...(stroke ? { stroke } : {}),
        ...(sw !== undefined ? { "stroke-width": sw } : {}),
        ...(tr ? { transform: tr } : {}),
      });
    } else if (shape === "text") {
      out.push({
        type: "text",
        x: Number(r.x ?? 0),
        y: Number(r.y ?? 0),
        content: String(r.content ?? ""),
        ...(fill ? { fill } : {}),
        ...(typeof r.size === "number" ? { "font-size": r.size } : typeof r["font-size"] === "number" ? { "font-size": r["font-size"] as number } : {}),
      });
    }
  }
  return out;
}

export function extractSceneFromValueAndActions(
  val: unknown,
  actions: readonly { readonly capability: string; readonly args: readonly unknown[] }[] | undefined,
  priorElements: readonly SvgSceneElement[]
): { readonly elements: SvgSceneElement[]; readonly width: number; readonly height: number; readonly background: string } | null {
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    const sceneObj = obj.scene && typeof obj.scene === "object" ? (obj.scene as Record<string, unknown>) : obj;
    if (Array.isArray(sceneObj.elements)) {
      return {
        elements: toSvgElements(sceneObj.elements),
        width: typeof sceneObj.width === "number" ? sceneObj.width : 320,
        height: typeof sceneObj.height === "number" ? sceneObj.height : 220,
        background: typeof sceneObj.background === "string" && sceneObj.background ? sceneObj.background : "#ffffff",
      };
    }
  }
  if (actions && actions.length > 0) {
    const acc = [...priorElements];
    for (const act of actions) {
      const args = act.args;
      if (act.capability === "console.clear") {
        acc.length = 0;
      } else if (act.capability === "console.draw_circle") {
        acc.push({
          type: "circle",
          cx: Number(args[0]),
          cy: Number(args[1]),
          r: Number(args[2]),
          fill: String(args[3] ?? "#38bdf8"),
          stroke: "#0f172a",
          "stroke-width": 1.5,
        });
      } else if (act.capability === "console.draw_rect") {
        acc.push({
          type: "rect",
          x: Number(args[0]),
          y: Number(args[1]),
          width: Number(args[2]),
          height: Number(args[3]),
          fill: String(args[4] ?? "#38bdf8"),
          stroke: "#0f172a",
          "stroke-width": 1.5,
        });
      } else if (act.capability === "console.draw_line") {
        acc.push({
          type: "line",
          x1: Number(args[0]),
          y1: Number(args[1]),
          x2: Number(args[2]),
          y2: Number(args[3]),
          stroke: String(args[4] ?? "#f59e0b"),
          "stroke-width": 2.5,
        });
      }
    }
    if (acc.length > 0) {
      return { elements: acc.slice(-200), width: 320, height: 220, background: "#ffffff" };
    }
  }
  return null;
}

export function createWebAudioEngine(getCtx: () => AudioContext | null): LookaheadAudioEngine {
  const activeNodes = new Set<{
    readonly node: AudioScheduledSourceNode;
    readonly startSec: number;
    readonly endSec: number;
    readonly gainNode: GainNode;
    readonly sessionId: string;
    readonly gen: number;
  }>();
  return {
    scheduleNoteAt(note) {
      const ctx = getCtx();
      if (!ctx || ctx.state !== "running") return;
      const start = Math.max(ctx.currentTime, note.atSec);
      const dur = Math.max(0.02, Math.min(4, note.durSec));
      const endSec = start + dur;
      const sessionId = note.sessionId ?? "default";
      const gen = note.gen ?? 1;
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, start);
      gainNode.gain.linearRampToValueAtTime(note.gain, start + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, endSec);
      gainNode.connect(ctx.destination);

      if (note.waveform === "noise") {
        const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * Math.min(dur, 0.25)));
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.sin(i * 12.9898) * 0.5;
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(gainNode);
        const entry = { node: src, startSec: start, endSec, gainNode, sessionId, gen };
        activeNodes.add(entry);
        src.onended = () => {
          activeNodes.delete(entry);
          gainNode.disconnect();
        };
        src.start(start);
        src.stop(endSec);
        return;
      }

      const osc = ctx.createOscillator();
      osc.type = note.waveform;
      osc.frequency.setValueAtTime(note.hz, start);
      osc.connect(gainNode);
      const entry = { node: osc, startSec: start, endSec, gainNode, sessionId, gen };
      activeNodes.add(entry);
      osc.onended = () => {
        activeNodes.delete(entry);
        gainNode.disconnect();
      };
      osc.start(start);
      osc.stop(endSec);
    },
    cancelAfter(boundarySec, opts) {
      const ctx = getCtx();
      const nowSec = ctx ? ctx.currentTime : boundarySec;
      const stopAt = Math.max(nowSec, boundarySec);
      let cancelled = 0;
      for (const entry of Array.from(activeNodes)) {
        if (opts?.sessionId !== undefined && entry.sessionId !== opts.sessionId) continue;
        if (opts?.genBelow !== undefined && entry.gen >= opts.genBelow) continue;
        if (entry.startSec >= boundarySec) {
          try {
            entry.node.stop(stopAt);
          } catch {
            // ignore already stopped
          }
          entry.gainNode.disconnect();
          activeNodes.delete(entry);
          cancelled++;
        } else if (opts?.truncateActive && entry.endSec > boundarySec) {
          try {
            entry.gainNode.gain.cancelScheduledValues(stopAt);
            entry.gainNode.gain.setValueAtTime(0.0001, stopAt);
            entry.node.stop(stopAt);
          } catch {
            // ignore already stopped
          }
          cancelled++;
        }
      }
      return cancelled;
    },
    stopAll() {
      for (const entry of activeNodes) {
        try {
          entry.node.stop();
        } catch {
          // ignore already stopped
        }
        entry.gainNode.disconnect();
      }
      activeNodes.clear();
    },
  };
}

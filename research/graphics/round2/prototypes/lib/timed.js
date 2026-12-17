/*
 * timed.js — SIMON-GRAPHICS-002 reference mechanisms (research prototype).
 *
 * Plain script: browser <script src> (file:// safe) and Node side-effect import
 * (`import './timed.js'` then globalThis.SimonTimed). Zero dependencies.
 * All code original to this lane (provenance: RECEIPT.md).
 *
 * Contents:
 *   1. Exact rational arithmetic on safe integers (conservative overflow
 *      rejection — never a wrong answer, always a loud refusal).
 *   2. Finite typed patterns {value, duration}: validation, exact prefix-sum
 *      onsets, rotate/reverse transforms where duration travels with value.
 *   3. Keyframe tracks with named value selectors (data-driven, no closures in
 *      the contract), linear + ease-in-out interpolation at exact times.
 *   4. Playback lifecycle: one bounded pre-synthesised frame plan, host-clock
 *      driven, single-session + cancel/restart contract. NO ambient clock and
 *      NO ambient randomness in this file (asserted by test).
 *   5. Fail-closed SVG emission: strict #rrggbb colour schema, element and
 *      attribute allowlists, escaped text, preflight caps, and zero output on
 *      any violation (the F05 repair contract).
 *
 * Status: EXPERIMENTAL reference implementation, not Simon core. Public API
 * returns fail-closed result records { ok:true, ... } | { ok:false, error }.
 */
(function (g) {
  'use strict';

  const T = {};
  const MAX_SAFE = Number.MAX_SAFE_INTEGER;

  const err = (code, message) => ({ ok: false, error: { code: code, message: message || code } });
  const overflow = () => { throw new RangeError('RATIONAL_OVERFLOW'); };

  /* ---------------- 1. exact rationals (safe integers) ---------------- */

  function gcd(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { const t = a % b; a = b; b = t; }
    return a;
  }

  /* rat(n, d): d > 0, both safe integers, gcd-normalised. Throws on bad shape. */
  T.rat = (n, d) => {
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) throw new RangeError('RATIONAL_NOT_SAFE_INT');
    if (d <= 0) throw new RangeError('RATIONAL_BAD_DENOMINATOR');
    const g0 = gcd(n, d) || 1;
    return { n: n / g0, d: d / g0 };
  };

  T.ratAdd = (a, b) => {
    const g0 = gcd(a.d, b.d);
    const x = a.n * (b.d / g0), y = b.n * (a.d / g0), dd = (a.d / g0) * b.d;
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || !Number.isSafeInteger(dd)) overflow();
    return T.rat(x + y, dd);
  };

  T.ratSub = (a, b) => T.ratAdd(a, { n: -b.n, d: b.d });

  T.ratMul = (a, b) => {
    const g1 = gcd(a.n, b.d), g2 = gcd(b.n, a.d);
    const n = (a.n / g1) * (b.n / g2), d = (a.d / g2) * (b.d / g1);
    if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) overflow();
    return T.rat(n, d);
  };

  T.ratCmp = (a, b) => {
    const l = a.n * b.d, r = b.n * a.d;
    if (!Number.isSafeInteger(l) || !Number.isSafeInteger(r)) overflow();
    return l < r ? -1 : l > r ? 1 : 0;
  };

  T.ratEq = (a, b) => T.ratCmp(a, b) === 0;
  T.ratToNumber = (a) => a.n / a.d;
  T.ratToString = (a) => (a.d === 1 ? String(a.n) : a.n + '/' + a.d);
  T.ratFromPair = (p) => {
    if (!p || typeof p !== 'object') throw new RangeError('RATIONAL_SHAPE');
    return T.rat(p.n, p.d);
  };

  /* ---------------- 2. finite typed patterns ---------------- */

  const CAPS = T.CAPS = {
    maxSegments: 256,
    maxKeys: 512,
    maxFrames: 240,
    maxElements: 500,
    maxPathPoints: 256,
    maxTextLength: 64,
    maxOutputBytes: 65536,
    maxDuration: 1000,
    maxAbsValue: 10000,
  };

  /* makePattern(segments) -> { ok:true, pattern } | { ok:false, error }
   * segment = { value: plain record of 1..8 finite nums, duration: {n, d>0} }
   * pattern = frozen { segments, onsets, total } with exact prefix-sum onsets. */
  T.makePattern = (segments) => {
    if (!Array.isArray(segments) || segments.length === 0) return err('PATTERN_EMPTY');
    if (segments.length > CAPS.maxSegments) return err('PATTERN_TOO_MANY_SEGMENTS');
    const out = [];
    for (const s of segments) {
      if (!s || typeof s !== 'object' || Array.isArray(s)) return err('SEGMENT_SHAPE');
      if (!s.duration || typeof s.duration !== 'object' || Array.isArray(s.duration)) return err('SEGMENT_DURATION_SHAPE');
      let dur;
      try { dur = T.ratFromPair(s.duration); } catch (e) { return err('SEGMENT_DURATION_INVALID'); }
      if (dur.n <= 0) return err('SEGMENT_DURATION_NOT_POSITIVE');
      if (!s.value || typeof s.value !== 'object' || Array.isArray(s.value)) return err('SEGMENT_VALUE_SHAPE');
      const keys = Object.keys(s.value);
      if (keys.length === 0 || keys.length > 8) return err('SEGMENT_VALUE_FIELDS');
      const value = {};
      for (const k of keys) {
        const v = s.value[k];
        if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > CAPS.maxAbsValue) {
          return err('SEGMENT_VALUE_NOT_FINITE');
        }
        value[k] = v;
      }
      out.push({ value: Object.freeze(value), duration: Object.freeze(dur) });
    }
    const onsets = [];
    let t = T.rat(0, 1);
    for (const s of out) {
      onsets.push(Object.freeze(t));
      t = T.ratAdd(t, s.duration);
    }
    if (T.ratToNumber(t) > CAPS.maxDuration) return err('PATTERN_DURATION_TOO_LONG');
    return {
      ok: true,
      pattern: Object.freeze({
        segments: Object.freeze(out),
        onsets: Object.freeze(onsets),
        total: Object.freeze(t),
      }),
    };
  };

  function rebuild(segs) {
    return T.makePattern(segs.map(s => ({ value: s.value, duration: { n: s.duration.n, d: s.duration.d } })));
  }

  /* rotateLeft(pattern, k): cyclic rotation; duration travels with value. */
  T.rotateLeft = (pattern, k) => {
    if (!Number.isSafeInteger(k) || k < 0) return err('ROTATE_BAD_K');
    const n = pattern.segments.length;
    const m = k % n;
    return rebuild(pattern.segments.slice(m).concat(pattern.segments.slice(0, m)));
  };

  /* reverse(pattern): retrograde; duration travels with value. */
  T.reverse = (pattern) => rebuild(pattern.segments.slice().reverse());

  /* Isolated-transformation helper: the ONLY difference between variant and
   * baseline is pattern data. Renderers take the pattern and nothing else. */
  T.patternEquals = (a, b) => {
    if (a.segments.length !== b.segments.length) return false;
    for (let i = 0; i < a.segments.length; i++) {
      const sa = a.segments[i], sb = b.segments[i];
      if (sa.duration.n !== sb.duration.n || sa.duration.d !== sb.duration.d) return false;
      const ka = Object.keys(sa.value), kb = Object.keys(sb.value);
      if (ka.length !== kb.length) return false;
      for (const k of ka) if (sa.value[k] !== sb.value[k]) return false;
    }
    return true;
  };

  /* ---------------- 3. keyframe tracks ---------------- */

  /* Named value selectors — data, not closures (Simon-expressible). */
  T.VALUE_SELECTORS = Object.freeze({
    'value.length': (v) => (Number.isFinite(v.length) ? v.length : 0),
    'value.tilt': (v) => (Number.isFinite(v.tilt) ? v.tilt : 0),
  });

  /* deriveTrack(pattern, property, selectorName, base) -> track of keys
   * [onset: pick(value), onset+duration: base] — the envelope shape shared
   * with the Music lane's timed patterns. */
  T.deriveTrack = (pattern, property, selectorName, base) => {
    if (typeof property !== 'string' || property.length === 0 || property.length > 32) {
      return err('TRACK_PROPERTY_INVALID');
    }
    const pick = Object.prototype.hasOwnProperty.call(T.VALUE_SELECTORS, selectorName)
      ? T.VALUE_SELECTORS[selectorName] : null;
    if (!pick) return err('TRACK_SELECTOR_UNKNOWN');
    if (typeof base !== 'number' || !Number.isFinite(base) || Math.abs(base) > CAPS.maxAbsValue) {
      return err('TRACK_BASE_INVALID');
    }
    const keys = [];
    for (let i = 0; i < pattern.segments.length; i++) {
      keys.push({ t: pattern.onsets[i], value: pick(pattern.segments[i].value) });
      keys.push({ t: T.ratAdd(pattern.onsets[i], pattern.segments[i].duration), value: base });
    }
    if (keys.length > CAPS.maxKeys) return err('TRACK_TOO_MANY_KEYS');
    return { ok: true, track: Object.freeze({ property: property, keys: Object.freeze(keys) }) };
  };

  const EASINGS = Object.freeze({
    'linear': (u) => u,
    'ease-in-out': (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u)),
  });

  /* sampleTrack(track, tRat, easingName) -> { ok:true, value } (finite num). */
  T.sampleTrack = (track, tRat, easingName) => {
    const ease = Object.prototype.hasOwnProperty.call(EASINGS, easingName) ? EASINGS[easingName] : null;
    if (!ease) return err('EASING_UNKNOWN');
    const keys = track.keys;
    if (T.ratCmp(tRat, keys[0].t) <= 0) return { ok: true, value: keys[0].value };
    const last = keys[keys.length - 1];
    if (T.ratCmp(tRat, last.t) >= 0) return { ok: true, value: last.value };
    let i = 0;
    while (i + 2 < keys.length && T.ratCmp(keys[i + 2].t, tRat) <= 0) i++;
    const k0 = keys[i], k1 = keys[i + 1];
    const span = T.ratSub(k1.t, k0.t);
    const u = T.ratToNumber(span) === 0 ? 0 : T.ratToNumber(T.ratSub(tRat, k0.t)) / T.ratToNumber(span);
    const v = k0.value + (k1.value - k0.value) * ease(u);
    if (!Number.isFinite(v)) return err('SAMPLE_NOT_FINITE');
    return { ok: true, value: v };
  };

  /* ---------------- 4. playback lifecycle ---------------- */

  let sessionSeq = 0;
  let activeSession = null;

  /* openPlayback({ total, fps }) — THE single-session entry point.
   * Opening a new session cancels the previous live one (visible in the
   * returned record) — the repeated-click / no-leak contract.
   * The frame plan is finite and pre-synthesised; tick() only indexes it. */
  T.openPlayback = (opts) => {
    if (!opts || typeof opts !== 'object') return err('PLAYBACK_OPTS');
    let total;
    try { total = T.ratFromPair(opts.total); } catch (e) { return err('PLAYBACK_TOTAL_INVALID'); }
    const fps = opts.fps;
    if (!Number.isSafeInteger(fps) || fps <= 0 || fps > 120) return err('PLAYBACK_FPS_INVALID');
    const spanSeconds = T.ratToNumber(total);
    if (!(spanSeconds > 0) || spanSeconds > CAPS.maxDuration) return err('PLAYBACK_TOTAL_RANGE');

    let cancelledPrevious = null;
    if (activeSession && (activeSession.state === 'running' || activeSession.state === 'paused' || activeSession.state === 'ready')) {
      cancelledPrevious = activeSession.id;
      activeSession.cancel();
    }

    const frameCount = Math.min(Math.ceil(spanSeconds * fps) + 1, CAPS.maxFrames);
    const framePlan = [];
    for (let k = 0; k < frameCount; k++) {
      const t = T.rat(k, fps);
      framePlan.push(T.ratCmp(t, total) <= 0 ? t : total);
    }

    sessionSeq += 1;
    const id = sessionSeq;
    const session = {
      id: id,
      state: 'ready',
      fps: fps,
      total: total,
      framePlan: Object.freeze(framePlan),
      cancelledPrevious: cancelledPrevious,
      _startMs: null,
      _pauseMs: null,
      start(hostMs) {
        if (this.state !== 'ready' && this.state !== 'paused') return err('PLAYBACK_STATE_START');
        if (!Number.isFinite(hostMs)) return err('PLAYBACK_CLOCK_INVALID');
        if (this.state === 'paused') {
          this._startMs += hostMs - this._pauseMs;
          this._pauseMs = null;
        } else {
          this._startMs = hostMs;
        }
        this.state = 'running';
        activeSession = this;
        return { ok: true, state: this.state };
      },
      pause() {
        if (this.state !== 'running') return err('PLAYBACK_STATE_PAUSE');
        this.state = 'paused';
        return { ok: true, state: this.state };
      },
      cancel() {
        if (this.state === 'finished' || this.state === 'cancelled') return { ok: true, state: this.state };
        this.state = 'cancelled';
        if (activeSession === this) activeSession = null;
        return { ok: true, state: this.state };
      },
      restart(hostMs) {
        this.state = 'ready';
        this._startMs = null;
        this._pauseMs = null;
        return this.start(hostMs);
      },
      /* tick(hostMs) -> bounded frame sample. Never synthesises beyond plan. */
      tick(hostMs) {
        if (this.state === 'cancelled') return { ok: false, error: { code: 'PLAYBACK_CANCELLED', message: 'session cancelled' } };
        if (this.state === 'finished') return { ok: true, state: 'finished', frameIndex: this.framePlan.length - 1, t: this.total, finished: true };
        if (this.state !== 'running') return err('PLAYBACK_STATE_TICK');
        if (!Number.isFinite(hostMs)) return err('PLAYBACK_CLOCK_INVALID');
        const ms = Math.round(hostMs - this._startMs);
        const tRat = T.rat(Math.max(0, ms), 1000);
        if (T.ratCmp(tRat, this.total) >= 0) {
          this.state = 'finished';
          if (activeSession === this) activeSession = null;
          return { ok: true, state: 'finished', frameIndex: this.framePlan.length - 1, t: this.total, finished: true };
        }
        const idx = Math.min(Math.floor(T.ratToNumber(tRat) * this.fps), this.framePlan.length - 1);
        return { ok: true, state: this.state, frameIndex: idx, t: this.framePlan[idx], finished: false };
      },
    };
    activeSession = session;
    return {
      ok: true,
      session: session,
      cancelledPrevious: cancelledPrevious,
      frameCount: frameCount,
    };
  };

  T.activeSessionId = () => (activeSession ? activeSession.id : null);

  /* ---------------- 5. fail-closed SVG emission ---------------- */

  const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const NUM_BOUNDS = {
    x1: [-4000, 4000], y1: [-4000, 4000], x2: [-4000, 4000], y2: [-4000, 4000],
    cx: [-4000, 4000], cy: [-4000, 4000], r: [0.01, 4000], x: [-4000, 4000], y: [-4000, 4000],
    'stroke-width': [0.01, 200], 'font-size': [4, 400], width: [1, 2000], height: [1, 2000],
  };
  const COLOR_ATTRS = ['stroke', 'fill', 'background'];
  const ELEMENT_ATTRS = {
    line: ['x1', 'y1', 'x2', 'y2', 'stroke', 'stroke-width'],
    circle: ['cx', 'cy', 'r', 'fill', 'stroke', 'stroke-width'],
    polyline: ['points', 'stroke', 'stroke-width', 'fill'],
    path: ['segments', 'stroke', 'stroke-width', 'fill'],
    text: ['x', 'y', 'content', 'fill', 'font-size'],
  };

  T.checkColor = (c) => {
    if (c === 'none') return { ok: true, value: 'none' };
    if (typeof c !== 'string' || !COLOR_RE.test(c)) return err('COLOR_INVALID');
    return { ok: true, value: c.toLowerCase() };
  };

  T.escapeText = (s) => {
    if (typeof s !== 'string') return err('TEXT_INVALID');
    if (s.length > CAPS.maxTextLength) return err('TEXT_TOO_LONG');
    return {
      ok: true,
      value: s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&apos;'),
    };
  };

  function fmtNum(name, v) {
    const b = NUM_BOUNDS[name];
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    if (b && (v < b[0] || v > b[1])) return null;
    return v.toFixed(2);
  }

  /* Point lists (polyline/path): arrays of {x, y}, finite and bounded — raw
   * `d` strings are NEVER accepted from scene data. */
  function pointList(v, max) {
    if (!Array.isArray(v) || v.length < 2 || v.length > max) return null;
    const pts = [];
    for (const p of v) {
      if (!p || typeof p !== 'object') return null;
      const x = fmtNum('x', p.x), y = fmtNum('y', p.y);
      if (x === null || y === null) return null;
      pts.push(x + ',' + y);
    }
    return pts;
  }

  /* buildSvg(scene) -> { ok:true, svg } | { ok:false, error }
   * Fail-closed: on ANY violation no output is produced at all.
   * scene = { width, height, background: '#rrggbb', elements: [...] } */
  T.buildSvg = (scene) => {
    if (!scene || typeof scene !== 'object' || Array.isArray(scene)) return err('SCENE_SHAPE');
    const w = fmtNum('width', scene.width), h = fmtNum('height', scene.height);
    if (w === null || h === null) return err('SCENE_SIZE_INVALID');
    const bg = T.checkColor(scene.background);
    if (!bg.ok) return bg;
    if (!Array.isArray(scene.elements)) return err('SCENE_ELEMENTS_SHAPE');
    if (scene.elements.length > CAPS.maxElements) return err('SCENE_TOO_MANY_ELEMENTS');

    const body = [];
    for (const el of scene.elements) {
      if (!el || typeof el !== 'object' || Array.isArray(el)) return err('ELEMENT_SHAPE');
      const type = el.type;
      if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(ELEMENT_ATTRS, type)) {
        return err('ELEMENT_TYPE_NOT_ALLOWED');
      }
      const allowed = ELEMENT_ATTRS[type];
      for (const k of Object.keys(el)) {
        if (k !== 'type' && allowed.indexOf(k) === -1) return err('ATTR_NOT_ALLOWED');
      }
      const parts = [];
      let pointAttr = null;
      for (const name of allowed) {
        if (!Object.prototype.hasOwnProperty.call(el, name)) continue;
        const v = el[name];
        if (COLOR_ATTRS.indexOf(name) !== -1) {
          const c = T.checkColor(v);
          if (!c.ok) return c;
          parts.push(name + '="' + c.value + '"');
        } else if (name === 'content') {
          const t = T.escapeText(v);
          if (!t.ok) return t;
          parts.push(name + '="' + t.value + '"');
        } else if (name === 'points' || name === 'segments') {
          const pts = pointList(v, CAPS.maxPathPoints);
          if (pts === null) return err('POINTS_INVALID');
          pointAttr = { kind: name, value: pts };
        } else {
          const rendered = fmtNum(name, v);
          if (rendered === null) return err('NUM_ATTR_INVALID:' + name);
          parts.push(name + '="' + rendered + '"');
        }
      }
      if (type === 'polyline') {
        if (!pointAttr || pointAttr.kind !== 'points') return err('POINTS_MISSING');
        body.push('<polyline points="' + pointAttr.value.join(' ') + '" ' + parts.join(' ') + '/>');
      } else if (type === 'path') {
        if (!pointAttr || pointAttr.kind !== 'segments') return err('POINTS_MISSING');
        body.push('<path d="M' + pointAttr.value.join('L') + '" ' + parts.join(' ') + '/>');
      } else {
        body.push('<' + type + ' ' + parts.join(' ') + '/>');
      }
    }
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" ' +
      'viewBox="0 0 ' + w + ' ' + h + '">' +
      '<rect x="0" y="0" width="' + w + '" height="' + h + '" fill="' + bg.value + '"/>' +
      body.join('') + '</svg>';
    if (svg.length > CAPS.maxOutputBytes) return err('OUTPUT_TOO_LARGE');
    return { ok: true, svg: svg };
  };

  /* ---------------- motif mapping (shared by demos) ---------------- */

  const PALETTE = Object.freeze([
    '#e4572e', '#f3a712', '#a8c686', '#669bbc',
    '#b2967d', '#c1666b', '#8d6a9f', '#e6b89c',
  ]);

  T.PALETTE = PALETTE;

  /* Deterministic integer hash (seed is a value). */
  T.hashInt = (x, seed) => {
    let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  /* motifScene(pattern, seed, tRatOrNull) -> scene descriptor for buildSvg.
   * Pure function of (pattern, seed, t): transformations reach the picture
   * ONLY through pattern data. Frozen time renders the static motif plus a
   * playhead; null time renders the bare motif. */
  T.motifScene = (pattern, seed, tRat) => {
    const W = 420, H = 420, CX = 210, CY = 210;
    const total = T.ratToNumber(pattern.total) || 1;
    const elements = [];
    for (let i = 0; i < pattern.segments.length; i++) {
      const onset = T.ratToNumber(pattern.onsets[i]);
      const span = T.ratToNumber(pattern.segments[i].duration);
      const a0 = (onset / total) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((onset + span) / total) * Math.PI * 2 - Math.PI / 2;
      const col = PALETTE[(i + (seed | 0)) % PALETTE.length];
      // arc at radius 150 approximated by polyline (bounded)
      const pts = [];
      const steps = Math.min(16, Math.max(2, Math.ceil((a1 - a0) / 0.15)));
      for (let s = 0; s <= steps; s++) {
        const a = a0 + (a1 - a0) * (s / steps);
        pts.push({ x: CX + Math.cos(a) * 150, y: CY + Math.sin(a) * 150 });
      }
      elements.push({ type: 'polyline', points: pts, stroke: col, 'stroke-width': 6, fill: 'none' });
      // petal: line from r=60 to 60+length*1.6 at mid-angle, tilted
      const v = pattern.segments[i].value;
      const len = 60 + (Number.isFinite(v.length) ? v.length : 20) * 1.6;
      const tilt = ((Number.isFinite(v.tilt) ? v.tilt : 0) * Math.PI) / 180;
      const am = (a0 + a1) / 2 + tilt;
      elements.push({
        type: 'line', x1: CX + Math.cos(am) * 60, y1: CY + Math.sin(am) * 60,
        x2: CX + Math.cos(am) * len, y2: CY + Math.sin(am) * len,
        stroke: col, 'stroke-width': 3,
      });
    }
    if (tRat) {
      const tN = T.ratToNumber(tRat);
      const pa = (Math.min(tN, total) / total) * Math.PI * 2 - Math.PI / 2;
      elements.push({
        type: 'line', x1: CX, y1: CY,
        x2: CX + Math.cos(pa) * 168, y2: CY + Math.sin(pa) * 168,
        stroke: '#ffffff', 'stroke-width': 2,
      });
    }
    return { width: W, height: H, background: '#101418', elements: elements };
  };

  g.SimonTimed = T;
})(typeof globalThis !== 'undefined' ? globalThis : window);

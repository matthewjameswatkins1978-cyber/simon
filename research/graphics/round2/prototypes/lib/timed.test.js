/*
 * timed.test.js — SIMON-GRAPHICS-002 reproducible evidence.
 * Run: node --test research/graphics/round2/prototypes/lib/timed.test.js
 * Pure Node (node:test), zero dependencies.
 *
 * Oracles: fixtures/timeline-fixture.js `expected` block, derived by hand
 * independently of prototypes/lib. The library is compared against the
 * fixture, never against itself.
 */
import './timed.js';
import '../../fixtures/timeline-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const T = globalThis.SimonTimed;
const F = globalThis.SIMON_R2_FIXTURE;
const ratEq = (a, b, label) => assert.ok(T.ratEq(a, b),
  `${label || 'rats'}: ${T.ratToString(a)} !== ${T.ratToString(b)}`);

/* ---------------- rationals ---------------- */

test('rat: normalisation and sign handling', () => {
  assert.deepEqual(T.rat(2, 4), { n: 1, d: 2 });
  assert.deepEqual(T.rat(0, 5), { n: 0, d: 1 });
  assert.deepEqual(T.rat(-3, 6), { n: -1, d: 2 });
  assert.equal(T.ratToString(T.rat(9, 4)), '9/4');
  assert.equal(T.ratToString(T.rat(6, 3)), '2');
});

test('rat: thirds sum exactly to 1 (the load-bearing identity)', () => {
  const third = T.rat(1, 3);
  const sum = T.ratAdd(T.ratAdd(third, third), third);
  ratEq(sum, T.rat(1, 1), '1/3+1/3+1/3');
});

test('rat: ordering and subtraction', () => {
  assert.equal(T.ratCmp(T.rat(1, 3), T.rat(1, 2)), -1);
  ratEq(T.ratSub(T.rat(1, 2), T.rat(1, 3)), T.rat(1, 6), '1/2-1/3');
});

test('rat: conservative overflow rejection (never a wrong answer)', () => {
  const big = T.rat(Number.MAX_SAFE_INTEGER, 1);
  assert.throws(() => T.ratAdd(big, T.rat(1, 2)), /RATIONAL_OVERFLOW/);
  assert.throws(() => T.ratCmp(big, T.rat(1, Number.MAX_SAFE_INTEGER)), /RATIONAL_OVERFLOW/);
  assert.throws(() => T.rat(1, 0), /RATIONAL_BAD_DENOMINATOR/);
  assert.throws(() => T.rat(1.5, 2), /RATIONAL_NOT_SAFE_INT/);
  assert.throws(() => T.rat(1, -2), /RATIONAL_BAD_DENOMINATOR/);
});

test('exact onsets beat float accumulation (measured drift)', () => {
  let f = 0;
  for (let i = 0; i < 10; i++) f += 0.1;
  assert.notEqual(f, 1, 'ten float tenths must drift (this is the point)');
  let r = T.rat(0, 1);
  for (let i = 0; i < 10; i++) r = T.ratAdd(r, T.rat(1, 10));
  ratEq(r, T.rat(1, 1), 'ten rational tenths');
});

test('cross-media coincidence: thirds grid and quarters grid meet exactly at t=1', () => {
  const thirds = T.ratAdd(T.ratAdd(T.rat(1, 3), T.rat(1, 3)), T.rat(1, 3));
  const quarters = T.ratAdd(T.ratAdd(T.ratAdd(T.rat(1, 4), T.rat(1, 4)), T.rat(1, 4)), T.rat(1, 4));
  ratEq(thirds, quarters, '3:4 coincidence');
  ratEq(thirds, T.rat(F.expected.coincidenceAt.n, F.expected.coincidenceAt.d), 'fixture coincidence');
});

/* ---------------- patterns ---------------- */

function buildFixturePattern() {
  const r = T.makePattern(F.segments);
  assert.equal(r.ok, true);
  return r.pattern;
}

test('pattern: baseline onsets and total match the hand-derived oracle', () => {
  const p = buildFixturePattern();
  ratEq(p.total, T.rat(F.expected.total.n, F.expected.total.d), 'total');
  assert.equal(p.onsets.length, F.expected.onsets.length);
  for (let i = 0; i < p.onsets.length; i++) {
    ratEq(p.onsets[i], T.rat(F.expected.onsets[i].n, F.expected.onsets[i].d), `onset[${i}]`);
  }
});

test('pattern: onsets strictly increasing (ordering invariant)', () => {
  const p = buildFixturePattern();
  for (let i = 1; i < p.onsets.length; i++) {
    assert.equal(T.ratCmp(p.onsets[i - 1], p.onsets[i]), -1, `onset ${i - 1} < ${i}`);
  }
});

test('pattern: fail-closed validation of malformed segments', () => {
  const bad = [
    [[], 'PATTERN_EMPTY'],
    [[{ value: { a: 1 }, duration: { n: 0, d: 1 } }], 'SEGMENT_DURATION_NOT_POSITIVE'],
    [[{ value: { a: 1 }, duration: { n: -1, d: 2 } }], 'SEGMENT_DURATION_NOT_POSITIVE'],
    [[{ value: { a: NaN }, duration: { n: 1, d: 2 } }], 'SEGMENT_VALUE_NOT_FINITE'],
    [[{ value: { a: 1e9 }, duration: { n: 1, d: 2 } }], 'SEGMENT_VALUE_NOT_FINITE'],
    [[{ value: { a: 1 }, duration: { n: 1, d: 0 } }], 'SEGMENT_DURATION_INVALID'],
    [[{ value: 5, duration: { n: 1, d: 2 } }], 'SEGMENT_VALUE_SHAPE'],
    [[{ value: {}, duration: { n: 1, d: 2 } }], 'SEGMENT_VALUE_FIELDS'],
    [[{ value: { a: 1 }, duration: { n: 1.5, d: 2 } }], 'SEGMENT_DURATION_INVALID'],
  ];
  for (const [segs, code] of bad) {
    const r = T.makePattern(segs);
    assert.equal(r.ok, false, `expected refusal for ${code}`);
    assert.equal(r.error.code, code);
    assert.equal('svg' in r, false, 'fail-closed: no partial output');
  }
});

test('transforms: rotateLeft(2) matches the hand-derived oracle exactly', () => {
  const p = buildFixturePattern();
  const r = T.rotateLeft(p, 2);
  assert.equal(r.ok, true);
  const q = r.pattern;
  const exp = F.expected.rotateLeft2;
  for (let i = 0; i < q.segments.length; i++) {
    assert.equal(q.segments[i].value.length, exp.segments[i].value.length, `rotated value[${i}]`);
    ratEq(q.segments[i].duration, T.rat(exp.segments[i].duration.n, exp.segments[i].duration.d), `rotated dur[${i}]`);
    ratEq(q.onsets[i], T.rat(exp.onsets[i].n, exp.onsets[i].d), `rotated onset[${i}]`);
  }
});

test('transforms: reverse matches the hand-derived oracle exactly', () => {
  const p = buildFixturePattern();
  const r = T.reverse(p);
  assert.equal(r.ok, true);
  const q = r.pattern;
  const exp = F.expected.reversed;
  for (let i = 0; i < q.segments.length; i++) {
    assert.equal(q.segments[i].value.length, exp.segments[i].value.length, `reversed value[${i}]`);
    ratEq(q.onsets[i], T.rat(exp.onsets[i].n, exp.onsets[i].d), `reversed onset[${i}]`);
  }
});

test('transforms: duration-travels-with-value invariants', () => {
  const p = buildFixturePattern();
  for (const q of [T.rotateLeft(p, 2).pattern, T.reverse(p).pattern]) {
    ratEq(q.total, p.total, 'total preserved');
    const bags = (x) => x.segments.map(s => `${s.value.length}@${s.value.tilt}:${s.duration.n}/${s.duration.d}`).sort();
    assert.deepEqual(bags(q), bags(p), 'multiset of (value,duration) preserved');
  }
  assert.ok(T.patternEquals(T.rotateLeft(p, 9).pattern, p), 'rotate by n = identity');
  assert.ok(T.patternEquals(T.reverse(T.reverse(p).pattern).pattern, p), 'reverse∘reverse = identity');
});

test('F04 isolated transformation: ONLY pattern data changes, and outputs follow', () => {
  const p = buildFixturePattern();
  const rot = T.rotateLeft(p, 2).pattern;
  const rev = T.reverse(p).pattern;
  const lens = (x) => x.segments.map(s => s.value.length);
  const baseLens = lens(p);
  assert.deepEqual(lens(rot), baseLens.slice(2).concat(baseLens.slice(0, 2)),
    'rotated motif values are the rotated pattern values — no fake visual transform');
  assert.deepEqual(lens(rev), baseLens.slice().reverse(), 'reversed motif values follow pattern data');
  // same renderer, same seed, same shape: scene element count is pattern-determined
  const a = T.motifScene(p, F.seed, null), b = T.motifScene(rot, F.seed, null);
  assert.equal(a.elements.length, b.elements.length, 'same renderer cost');
  assert.notDeepEqual(a.elements, b.elements, 'visual output differs when pattern differs');
});

/* ---------------- tracks and interpolation ---------------- */

test('tracks: deriveTrack keys sit on exact onsets and segment ends', () => {
  const p = buildFixturePattern();
  const r = T.deriveTrack(p, 'pulse', 'value.length', 0);
  assert.equal(r.ok, true);
  assert.equal(r.track.keys.length, 18);
  ratEq(r.track.keys[0].t, T.rat(0, 1), 'first key');
  assert.equal(r.track.keys[0].value, 34);
  ratEq(r.track.keys[1].t, T.rat(1, 3), 'first segment end');
  assert.equal(r.track.keys[1].value, 0, 'base at segment end');
  assert.equal(T.deriveTrack(p, 'pulse', 'value.nope', 0).ok, false, 'unknown selector refused');
  assert.equal(T.deriveTrack(p, '', 'value.length', 0).ok, false, 'bad property refused');
});

test('interpolation: linear exact at endpoints and midpoint', () => {
  const p = buildFixturePattern();
  const track = T.deriveTrack(p, 'pulse', 'value.length', 0).track;
  // first pair: t=0 v=34 -> t=1/3 v=0
  assert.equal(T.sampleTrack(track, T.rat(0, 1), 'linear').value, 34);
  assert.equal(T.sampleTrack(track, T.rat(1, 3), 'linear').value, 0);
  assert.equal(T.sampleTrack(track, T.rat(1, 6), 'linear').value, 17, 'linear midpoint');
});

test('interpolation: ease-in-out keeps endpoints, is monotone, agrees at midpoint', () => {
  const p = buildFixturePattern();
  const track = T.deriveTrack(p, 'pulse', 'value.length', 0).track;
  const at = (n, d) => T.sampleTrack(track, T.rat(n, d), 'ease-in-out').value;
  assert.equal(at(0, 1), 34);
  assert.equal(at(1, 3), 0);
  assert.equal(at(1, 6), T.sampleTrack(track, T.rat(1, 6), 'linear').value, 'ease midpoint = linear midpoint');
  let prev = at(0, 1);
  for (let k = 1; k <= 8; k++) {
    const v = at(k, 24); // 1/24 steps across [0, 1/3]
    assert.ok(v <= prev + 1e-12, 'monotone decreasing toward base');
    prev = v;
  }
  assert.equal(T.sampleTrack(track, T.rat(1, 6), 'nope').ok, false, 'unknown easing refused');
});

test('interpolation: clamps outside the key range', () => {
  const p = buildFixturePattern();
  const track = T.deriveTrack(p, 'pulse', 'value.length', 0).track;
  assert.equal(T.sampleTrack(track, T.rat(-1, 2), 'linear').value, 34, 'before first key');
  assert.equal(T.sampleTrack(track, T.rat(5, 1), 'linear').value, 0, 'after last key');
});

/* ---------------- playback lifecycle ---------------- */

test('playback: finite pre-synthesised frame plan matches arithmetic', () => {
  const total = T.rat(F.expected.total.n, F.expected.total.d); // 9/4 s
  const r = T.openPlayback({ total, fps: 12 });
  assert.equal(r.ok, true);
  assert.equal(r.frameCount, 28, 'ceil(9/4*12)+1 = 28');
  assert.equal(r.session.framePlan.length, 28, 'plan is finite and fixed');
  for (let i = 1; i < r.session.framePlan.length; i++) {
    assert.equal(T.ratCmp(r.session.framePlan[i - 1], r.session.framePlan[i]), -1, 'plan strictly increasing');
  }
  ratEq(r.session.framePlan[27], total, 'last frame = total');
  r.session.cancel();
});

test('playback: bounded ticks, finish, and no synthesis after finish', () => {
  const r = T.openPlayback({ total: T.rat(9, 4), fps: 12 });
  const s = r.session;
  s.start(1000);
  let trace = [];
  for (const ms of [1000, 1100, 1250, 1500, 2000, 3250, 4000, 5000]) {
    const t = s.tick(ms);
    assert.equal(t.ok, true, `tick at ${ms}`);
    trace.push(t.frameIndex);
    if (t.finished) break;
  }
  assert.equal(s.state, 'finished');
  assert.ok(trace.every((v, i) => i === 0 || v >= trace[i - 1]), 'frameIndex monotone');
  assert.ok(Math.max(...trace) < 28, 'never beyond plan');
  const after = s.tick(9000);
  assert.equal(after.ok, true);
  assert.equal(after.state, 'finished', 'no new synthesis after finish');
  assert.equal(after.frameIndex, 27);
});

test('playback: cancel stops synthesis immediately', () => {
  const r = T.openPlayback({ total: T.rat(9, 4), fps: 12 });
  const s = r.session;
  s.start(0);
  assert.equal(s.tick(100).ok, true);
  assert.equal(s.cancel().state, 'cancelled');
  const t = s.tick(200);
  assert.equal(t.ok, false);
  assert.equal(t.error.code, 'PLAYBACK_CANCELLED');
  assert.equal(s.state, 'cancelled', 'cancelled is terminal');
});

test('playback: restart replays deterministically (same trace for same clock)', () => {
  const r = T.openPlayback({ total: T.rat(9, 4), fps: 12 });
  const s = r.session;
  const run = (start) => {
    s.restart(start);
    const out = [];
    for (let ms = start; ms <= start + 3000; ms += 125) {
      const t = s.tick(ms);
      out.push([t.frameIndex, T.ratToString(t.t)]);
      if (t.finished) break;
    }
    s.cancel();
    return out;
  };
  assert.deepEqual(run(0), run(0), 'identical replay for identical clock');
});

test('playback: single-session contract — opening cancels the previous session', () => {
  const a = T.openPlayback({ total: T.rat(9, 4), fps: 12 });
  assert.equal(a.cancelledPrevious, null);
  a.session.start(0);
  const b = T.openPlayback({ total: T.rat(1, 1), fps: 12 });
  assert.equal(b.cancelledPrevious, a.session.id, 'previous session cancelled and reported');
  assert.equal(a.session.state, 'cancelled', 'old session cannot leak');
  assert.equal(T.activeSessionId(), b.session.id);
  b.session.cancel();
});

test('playback: fail-closed options and clock validation', () => {
  assert.equal(T.openPlayback({ total: T.rat(9, 4), fps: 0 }).ok, false);
  assert.equal(T.openPlayback({ total: T.rat(9, 4), fps: 1.5 }).ok, false);
  assert.equal(T.openPlayback({ total: T.rat(9, 4), fps: 1000 }).ok, false);
  assert.equal(T.openPlayback({ total: T.rat(-1, 1), fps: 12 }).ok, false);
  assert.equal(T.openPlayback({ total: { n: 1, d: 0 }, fps: 12 }).ok, false, 'raw bad pair fails closed');
  const r = T.openPlayback({ total: T.rat(9, 4), fps: 12 });
  assert.equal(r.session.tick(NaN).ok, false, 'non-finite clock refused');
  assert.equal(r.session.start(Infinity).ok, false);
  r.session.cancel();
});

/* ---------------- safe SVG emission (F05) ---------------- */

function baseScene() {
  return {
    width: 200, height: 100, background: '#101418',
    elements: [{ type: 'line', x1: 1, y1: 2, x2: 3, y2: 4, stroke: '#ff0000', 'stroke-width': 2 }],
  };
}

function assertWellFormedXml(svg) {
  // minimal stack-based well-formedness check for our own serializer output
  const stack = [];
  const tagRe = /<(\/?)([a-z]+)((?:\s+[a-zA-Z0-9-]+="[^"<]*")*)\s*(\/?)>/g;
  let m, last = 0;
  while ((m = tagRe.exec(svg)) !== null) {
    assert.equal(svg.slice(last, m.index), '', 'no stray text outside tags/attrs');
    last = tagRe.lastIndex;
    const [, close, name, , self] = m;
    if (close) {
      assert.equal(stack.pop(), name, `closing ${name} matches`);
    } else if (!self) {
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], 'all non-self-closing tags closed');
}

test('SVG: valid scene emits well-formed, allowlisted markup', () => {
  const r = T.buildSvg(baseScene());
  assert.equal(r.ok, true);
  assertWellFormedXml(r.svg);
  assert.match(r.svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(r.svg, /<line x1="1\.00" y1="2\.00" x2="3\.00" y2="4\.00" stroke="#ff0000" stroke-width="2\.00"\/>/);
});

test('SVG F05 probe: hostile colour a" b="c is refused, zero output', () => {
  const s = baseScene();
  s.elements[0].stroke = 'a" b="c';
  const r = T.buildSvg(s);
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'COLOR_INVALID');
  assert.equal('svg' in r, false, 'fail-closed: no partial output ever');
  assert.ok(!JSON.stringify(r).includes('<svg'), 'nothing renderable leaks');
});

test('SVG F05 probe: quote/angle payloads in text are escaped, markup cannot break out', () => {
  const s = baseScene();
  s.elements.push({ type: 'text', x: 5, y: 6, content: '<script>alert(1)</script>', fill: '#ffffff', 'font-size': 12 });
  const r = T.buildSvg(s);
  assert.equal(r.ok, true);
  assert.ok(!r.svg.includes('<script'), 'no raw script tag can appear');
  assert.ok(r.svg.includes('content="&lt;script&gt;alert(1)&lt;/script&gt;"'), 'escaped text');
  assertWellFormedXml(r.svg);
});

test('SVG: attribute smuggle attempts are refused (strict allowlist)', () => {
  const s1 = baseScene();
  s1.elements[0].onclick = 'steal()';
  assert.equal(T.buildSvg(s1).error.code, 'ATTR_NOT_ALLOWED');
  const s2 = baseScene();
  s2.elements[0].type = 'iframe';
  assert.equal(T.buildSvg(s2).error.code, 'ELEMENT_TYPE_NOT_ALLOWED');
  const s3 = baseScene();
  s3.elements[0].d = 'M0 0';
  assert.equal(T.buildSvg(s3).error.code, 'ATTR_NOT_ALLOWED', 'raw path data is never accepted');
});

test('SVG: numeric validation refuses NaN, negatives and out-of-bounds', () => {
  for (const [patch, code] of [
    [{ x1: NaN }, 'NUM_ATTR_INVALID:x1'],
    [{ 'stroke-width': -3 }, 'NUM_ATTR_INVALID:stroke-width'],
    [{ x2: 5000 }, 'NUM_ATTR_INVALID:x2'],
  ]) {
    const s = baseScene();
    Object.assign(s.elements[0], patch);
    const r = T.buildSvg(s);
    assert.equal(r.ok, false);
    assert.equal(r.error.code, code);
    assert.equal('svg' in r, false);
  }
  const s = baseScene();
  s.background = 'red';
  assert.equal(T.buildSvg(s).error.code, 'COLOR_INVALID', 'strict #rrggbb schema');
});

test('SVG: preflight caps refuse oversized input', () => {
  const many = baseScene();
  for (let i = 0; i < 501; i++) many.elements.push({ type: 'circle', cx: 1, cy: 1, r: 1, fill: '#ffffff' });
  assert.equal(T.buildSvg(many).error.code, 'SCENE_TOO_MANY_ELEMENTS');
  const long = baseScene();
  long.elements.push({ type: 'text', x: 1, y: 1, content: 'x'.repeat(65), fill: '#ffffff', 'font-size': 10 });
  assert.equal(T.buildSvg(long).error.code, 'TEXT_TOO_LONG');
  const pts = baseScene();
  pts.elements.push({ type: 'polyline', points: Array.from({ length: 300 }, () => ({ x: 1, y: 1 })), stroke: '#ffffff', 'stroke-width': 1 });
  assert.equal(T.buildSvg(pts).error.code, 'POINTS_INVALID');
});

test('SVG: the full motif scene (all elements, all variants) serialises well-formed', () => {
  const p = buildFixturePattern();
  for (const pat of [p, T.rotateLeft(p, 2).pattern, T.reverse(p).pattern]) {
    for (const t of [null, T.rat(7, 10)]) {
      const r = T.buildSvg(T.motifScene(pat, F.seed, t));
      assert.equal(r.ok, true);
      assertWellFormedXml(r.svg);
    }
  }
});

test('SVG: hostile batch — every result is either clean refusal or clean escaped output', () => {
  const hostileValues = ['a" b="c', '<script>x</script>', "onload='x'", 'javascript:alert(1)', '#ff0000" onload="y', 'none;'];
  for (const v of hostileValues) {
    const s = baseScene();
    s.elements[0].stroke = v;
    const r = T.buildSvg(s);
    if (r.ok) {
      assertWellFormedXml(r.svg);
      assert.ok(!r.svg.includes('onload') && !r.svg.includes('<script'), 'no payload survives');
    } else {
      assert.equal('svg' in r, false, 'refusal carries no output');
    }
    // 'none;': fails strict hex; 'none' keyword alone is valid
    const s2 = baseScene();
    s2.elements[0].stroke = v === 'none;' ? 'none' : v;
    const r2 = T.buildSvg(s2);
    if (r2.ok) assertWellFormedXml(r2.svg);
  }
});

/* ---------------- no ambient authority in the library ---------------- */

test('timed.js contains no ambient clock, randomness or I/O', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, 'timed.js'), 'utf8');
  for (const banned of ['Date.now', 'performance.now', 'Math.random', 'new Date', 'require(', 'fetch(', 'localStorage']) {
    assert.ok(!src.includes(banned), `library must not reference ${banned}`);
  }
});

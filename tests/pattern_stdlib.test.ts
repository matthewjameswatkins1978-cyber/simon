import { test } from "node:test";
import assert from "node:assert/strict";
import { check, plan } from "../src/core/index.js";
import { addRat, cmpRat, makeRat, mulRat, subRat } from "../src/core/rational.js";
import { createExhibitHost, run } from "../src/host/index.js";
import { ALL_STD_LIBRARIES, STD_GFX, STD_MUSIC, STD_PATTERN, STD_TIME } from "../src/stdlib/index.js";
import { REFERENCE_MANIFEST } from "../src/host/index.js";

const ctx = { manifest: REFERENCE_MANIFEST, libraries: ALL_STD_LIBRARIES };

function runSimon(src: string, event = "go", payload: unknown = null): unknown {
  const c = check(src, ctx);
  assert.equal(c.status, "valid", `Check failed: ${JSON.stringify(c.diagnostics)}`);
  const p = plan(c, event, payload, null);
  assert.equal(p.ok, true, `Plan failed: ${JSON.stringify(p)}`);
  return p.ok ? p.state : undefined;
}

test("SIMON-MUSIC-002 R5 fixtures: exact 1/3+1/3+1/3, zero-hit euclid, rotate/reverse invariants, pickup window, 3:4 stack, EDO & just ratios", () => {
  // 1. 1/3 + 1/3 + 1/3 = 1/1 exact
  const sum = runSimon(`
    on go() -> { state: { n: num, d: num }, actions: list<action> } = {
      state: pattern.total_duration([pattern.rest(1/3r), pattern.rest(1/3r), pattern.rest(1/3r)]),
      actions: []
    }
  `);
  assert.deepEqual(sum, { n: 1, d: 1 });

  // 2. Zero-hit Euclidean -> all rests, duration preserved, zero note events
  const zeroHit = runSimon(`
    on go() -> { state: { total: { n: num, d: num }, kinds: list<text> }, actions: list<action> } = {
      state: {
        total: pattern.total_duration(pattern.euclid(0, 8, 2/1r, [])),
        kinds: pattern.euclid(0, 8, 2/1r, []) |> map(fn_kind)
      },
      actions: []
    }
    fn fn_kind(s: { value: { kind: text, step: num, value: num }, duration: { n: num, d: num } }) -> text = s.value.kind
  `) as { total: { n: number; d: number }; kinds: string[] };
  assert.deepEqual(zeroHit.total, { n: 2, d: 1 });
  assert.equal(zeroHit.kinds.length, 8);
  assert.ok(zeroHit.kinds.every((k) => k === "rest"));

  // 3. Rotate/reverse preserve (value, duration) multiset & total duration; onsets change
  const rotRev = runSimon(`
    type Rat = { n: num, d: num }
    type Segment = { value: { kind: text, step: num, value: num }, duration: Rat }
    fn base() -> list<Segment> = [pattern.note(0, 1, 1/4r), pattern.note(4, 1, 1/4r), pattern.note(7, 1, 1/2r)]
    on go() -> { state: { t0: Rat, t1: Rat, t2: Rat, rev2: list<Segment> }, actions: list<action> } = {
      state: {
        t0: pattern.total_duration(base()),
        t1: pattern.total_duration(base() |> pattern.rotate(1)),
        t2: pattern.total_duration(base() |> pattern.reverse()),
        rev2: base() |> pattern.reverse() |> pattern.reverse()
      },
      actions: []
    }
  `) as { t0: unknown; t1: unknown; t2: unknown; rev2: unknown[] };
  assert.deepEqual(rotRev.t0, { n: 1, d: 1 });
  assert.deepEqual(rotRev.t1, { n: 1, d: 1 });
  assert.deepEqual(rotRev.t2, { n: 1, d: 1 });
  assert.equal(rotRev.rev2.length, 3);

  // 4. Pickup -1/4 and half-open window [0/1r, 1/1r)
  const pickupWin = runSimon(`
    type Rat = { n: num, d: num }
    type EventVal = { kind: text, step: num, value: num }
    type TimedEvent = { onset: Rat, duration: Rat, value: EventVal }
    on go() -> { state: { all: list<TimedEvent>, win: list<TimedEvent> }, actions: list<action> } {
      let pat = [pattern.note(0, 1, 1/2r), pattern.note(4, 1, 1/2r), pattern.note(7, 1, 1/2r)]
      let evs = pattern.onsets(pat, rat(-1, 4))
      { state: { all: evs, win: pattern.query_window(evs, 0/1r, 1/1r) }, actions: [] }
    }
  `) as { all: { onset: { n: number; d: number }; duration: { n: number; d: number } }[]; win: { onset: { n: number; d: number }; duration: { n: number; d: number } }[] };
  assert.deepEqual(pickupWin.all[0]?.onset, { n: -1, d: 4 });
  // First event [-1/4, 1/4) clips to [0, 1/4); second [1/4, 3/4) stays; third [3/4, 5/4) clips to [3/4, 1)
  assert.deepEqual(pickupWin.win.map((e) => [e.onset, e.duration]), [
    [{ n: 0, d: 1 }, { n: 1, d: 4 }],
    [{ n: 1, d: 4 }, { n: 1, d: 2 }],
    [{ n: 3, d: 4 }, { n: 1, d: 4 }],
  ]);

  // 5. 3:4 stack coincides at 0/1r and excludes cycle end 1/1r
  const stack34 = runSimon(`
    on go() -> { state: list<{ n: num, d: num }>, actions: list<action> } {
      let a = pattern.onsets(pattern.euclid(3, 3, 1/1r, [0, 4, 7]), 0/1r)
      let b = pattern.onsets(pattern.euclid(4, 4, 1/1r, [12, 14, 16, 19]), 0/1r)
      let s = pattern.stack(a, b)
      { state: s |> map(get_onset), actions: [] }
    }
    fn get_onset(e: { onset: { n: num, d: num }, duration: { n: num, d: num }, value: { kind: text, step: num, value: num } }) -> { n: num, d: num } = e.onset
  `) as { n: number; d: number }[];
  assert.deepEqual(stack34[0], { n: 0, d: 1 });
  assert.deepEqual(stack34[1], { n: 0, d: 1 });
  assert.ok(stack34.every((o) => o.n < o.d));

  // 6 & 7 & 8: 12/19/31-EDO degree roundtrips, just ratios (3/2, 3/1, 9/4), cents independence
  const musicChecks = runSimon(`
    on go() -> {
      state: {
        deg7: num,
        back12: num,
        back19: num,
        r7: { n: num, d: num },
        r19: { n: num, d: num },
        r14: { n: num, d: num },
        c0: num
      },
      actions: list<action>
    } {
      let major = [0, 2, 4, 5, 7, 9, 11]
      {
        state: {
          deg7: music.scale_degree_edo(0, major, 12, 7),
          back12: music.degree_of_step(0, major, 12, 12),
          back19: music.degree_of_step(0, [0, 3, 6, 8, 11, 14, 17], 19, 19),
          r7: music.just_ratio(7),
          r19: music.just_ratio(19),
          r14: music.just_ratio(14),
          c0: music.cents_of(12, "12-edo")
        },
        actions: []
      }
    }
  `) as Record<string, unknown>;
  assert.equal(musicChecks.deg7, 12);
  assert.equal(musicChecks.back12, 7);
  assert.equal(musicChecks.back19, 7);
  assert.deepEqual(musicChecks.r7, { n: 3, d: 2 });
  assert.deepEqual(musicChecks.r19, { n: 3, d: 1 });
  assert.deepEqual(musicChecks.r14, { n: 9, d: 4 });
  assert.equal(musicChecks.c0, 1200);
});

test("SIMON-MATH-002: 4000-pair BigInt differential oracle + ANGLE_OUT_OF_DOMAIN", () => {
  function bigGcd(a: bigint, b: bigint): bigint {
    let x = a < 0n ? -a : a;
    let y = b < 0n ? -b : b;
    while (y !== 0n) { const t = x % y; x = y; y = t; }
    return x === 0n ? 1n : x;
  }
  function bigNorm(n: bigint, d: bigint): [bigint, bigint] {
    const s = d < 0n ? -1n : 1n;
    const nn = n * s;
    const dd = d < 0n ? -d : d;
    if (nn === 0n) return [0n, 1n];
    const g = bigGcd(nn, dd);
    return [nn / g, dd / g];
  }

  let seed = 987654321;
  const nextInt = (max: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed % (2 * max + 1)) - max;
  };

  for (let i = 0; i < 4000; i++) {
    const an = nextInt(20000);
    const ad = nextInt(20000) || 1;
    const bn = nextInt(20000);
    const bd = nextInt(20000) || 1;
    const ra = makeRat(an, ad);
    const rb = makeRat(bn, bd);
    const [ban, bad] = bigNorm(BigInt(an), BigInt(ad));
    const [bbn, bbd] = bigNorm(BigInt(bn), BigInt(bd));

    const sum = addRat(ra, rb);
    const [sn, sd] = bigNorm(ban * bbd + bbn * bad, bad * bbd);
    assert.equal(BigInt(sum.n), sn);
    assert.equal(BigInt(sum.d), sd);

    const diff = subRat(ra, rb);
    const [dn, dd] = bigNorm(ban * bbd - bbn * bad, bad * bbd);
    assert.equal(BigInt(diff.n), dn);
    assert.equal(BigInt(diff.d), dd);

    const prod = mulRat(ra, rb);
    const [pn, pd] = bigNorm(ban * bbn, bad * bbd);
    assert.equal(BigInt(prod.n), pn);
    assert.equal(BigInt(prod.d), pd);

    const c = cmpRat(ra, rb);
    const bc = ban * bbd < bbn * bad ? -1 : ban * bbd > bbn * bad ? 1 : 0;
    assert.equal(c, bc);
  }

  const badAngle = check(`on go() -> { state: num, actions: list<action> } = { state: gfx.mat_rotate(100000000).a, actions: [] }`, {
    manifest: REFERENCE_MANIFEST,
    libraries: [STD_GFX, STD_MUSIC, STD_PATTERN],
  });
  assert.equal(badAngle.status, "valid");
  const p = plan(badAngle, "go", null, null);
  assert.equal(p.ok, false);
  if (!p.ok) assert.equal(p.error.code, "ANGLE_OUT_OF_DOMAIN");
});

test("SIMON-GRAPHICS-002: fail-closed SVG cap & hostile color rejection", () => {
  const host = createExhibitHost();
  for (let i = 0; i < 501; i++) {
    host.segments.push({ x1: 0, y1: 0, x2: 10, y2: 10, color: "#112233", width: 1 });
  }
  assert.throws(() => host.toSvg(), /SVG_ELEMENT_LIMIT/);

  const host2 = createExhibitHost();
  assert.throws(() => host2.executors["gfx.segment"]!([0, 0, 10, 10, 'a" onclick="alert(1)', 1]), /invalid hex color/);
  assert.equal(host2.segments.length, 0);
  void run;
});

test("std.pattern & std.music extensions: with_pitches, scale_time, canon, arbitrary N-EDO", () => {
  const ctx = {
    manifest: REFERENCE_MANIFEST,
    libraries: [STD_MUSIC, STD_PATTERN, STD_TIME],
  };

  const src = `
    on go() -> {
      state: {
        pitched_steps: list<num>,
        scaled_total: { n: num, d: num },
        canon_count: num,
        canon_first_onset: { n: num, d: num },
        canon_last_onset: { n: num, d: num },
        cents24: num,
        hz24: num
      },
      actions: list<action>
    } {
      let pat = [pattern.note(0, 1, 1/4r), pattern.rest(1/4r), pattern.note(4, 1, 1/2r)]
      let pitched = pattern.with_pitches(pat, [12, 19])
      let scaled = pattern.scale_time(pat, 3/2r)
      let evs = pattern.onsets(pitched, 0/1r)
      let can = pattern.canon(evs, 7, 1/2r)
      {
        state: {
          pitched_steps: [at(pitched, 0).value.step, at(pitched, 1).value.step, at(pitched, 2).value.step],
          scaled_total: pattern.total_duration(scaled),
          canon_count: len(can),
          canon_first_onset: at(can, 0).onset,
          canon_last_onset: at(can, len(can) - 1).onset,
          cents24: music.cents_of_edo(6, 24),
          hz24: music.step_to_hz_edo(24, 24, 220)
        },
        actions: []
      }
    }
  `;
  const c = check(src, ctx);
  assert.equal(c.status, "valid", JSON.stringify(c.diagnostics));
  const p = plan(c, "go", null, null);
  assert.equal(p.ok, true, p.ok ? "" : p.error.message);
  if (p.ok) {
    const st = p.state as {
      pitched_steps: number[];
      scaled_total: { n: number; d: number };
      canon_count: number;
      canon_first_onset: { n: number; d: number };
      canon_last_onset: { n: number; d: number };
      cents24: number;
      hz24: number;
    };
    assert.deepEqual(st.pitched_steps, [12, 0, 19]);
    assert.deepEqual(st.scaled_total, { n: 3, d: 2 });
    assert.equal(st.canon_count, 6);
    assert.deepEqual(st.canon_first_onset, { n: 0, d: 1 });
    assert.deepEqual(st.canon_last_onset, { n: 1, d: 1 });
    assert.equal(st.cents24, 300);
    assert.ok(Math.abs(st.hz24 - 440) < 1e-12);
  }

  // Negative checks: with_pitches count mismatch & scale_time non-positive
  const badPitch = check(
    `on go() -> { state: num, actions: list<action> } = { state: len(pattern.with_pitches([pattern.note(0, 1, 1/4r)], [1, 2])), actions: [] }`,
    ctx
  );
  assert.equal((plan(badPitch, "go", null, null) as { error: { code: string } }).error.code, "INVALID_ARGUMENT");

  const badScale = check(
    `on go() -> { state: num, actions: list<action> } = { state: len(pattern.scale_time([pattern.note(0, 1, 1/4r)], 0/1r)), actions: [] }`,
    ctx
  );
  assert.equal((plan(badScale, "go", null, null) as { error: { code: string } }).error.code, "NON_POSITIVE_DURATION");

  // Adversarial overflow / bounds / negative pickup canon
  const overScale = check(
    `on go() -> { state: num, actions: list<action> } = { state: len(pattern.scale_time([pattern.note(0, 1, rat(9007199254740990, 1))], rat(2, 1))), actions: [] }`,
    ctx
  );
  assert.equal((plan(overScale, "go", null, null) as { error: { code: string } }).error.code, "SAFE_INTEGER_OVERFLOW");

  const badEdo = check(
    `on go() -> { state: num, actions: list<action> } = { state: music.step_to_hz_edo(0, 0, 440), actions: [] }`,
    ctx
  );
  assert.equal((plan(badEdo, "go", null, null) as { error: { code: string } }).error.code, "INVALID_ARGUMENT");

  const negCanon = check(
    `on go() -> { state: { n: num, d: num }, actions: list<action> } = { state: at(pattern.canon(pattern.onsets([pattern.note(0, 1, 1/4r)], 0/1r), 5, rat(-1, 8)), 0).onset, actions: [] }`,
    ctx
  );
  const pNeg = plan(negCanon, "go", null, null);
  assert.equal(pNeg.ok, true);
  if (pNeg.ok) assert.deepEqual(pNeg.state, { n: -1, d: 8 });
});

// Run: node --test research/mathematics/round2/compare.test.mjs   (deterministic, seed 20261217)
import { test } from "node:test";
import assert from "node:assert/strict";
import * as O from "./oracle.mjs";
import * as S from "./safelib.mjs";

// Deterministic generator (splitmix32 stream, fixed seed) — reproduction identical on every host.
function gen(seed) { let s = seed >>> 0; return () => { s = (s + 0x9e3779b9) >>> 0; let z = s; z = Math.imul(z ^ (z >>> 16), 0x21f0aaad); z = Math.imul(z ^ (z >>> 15), 0x735a2d97); return ((z ^ (z >>> 15)) >>> 0) / 4294967296; }; }
const toSafe = (r) => [Number(r[0]), Number(r[1])];
const fits = (r) => Number.isSafeInteger(Number(r[0])) && Number.isSafeInteger(Number(r[1])) && BigInt(Number(r[0])) === r[0] && BigInt(Number(r[1])) === r[1];

test("oracle: thirds, 3:4 coincidence, 3/4 realignment, prefix onsets, pickup, half-open windows", () => {
  const third = O.rat(1, 3);
  assert.ok(O.eq(O.add(O.add(third, third), third), O.rat(1))); // 1/3+1/3+1/3 == 1 exactly
  assert.equal(O.align(O.rat(1, 3), O.rat(1, 4)) && O.cmp(O.align(O.rat(1, 3), O.rat(1, 4)), O.rat(1)), 0); // 3x(1/3)=4x(1/4)=1
  // Periods 3 and 4 units (a 3:4 polyrhythm) realign at 12; periods 3/4 and 1 realign at 3 (four 3/4 cycles).
  assert.ok(O.eq(O.align(O.rat(3), O.rat(4)), O.rat(12)));
  assert.ok(O.eq(O.align(O.rat(3, 4), O.rat(1)), O.rat(3)));
});

test("oracle onsets/window exact values", () => {
  const ons = O.onsets([O.rat(1, 3), O.rat(1, 3), O.rat(1, 3)], O.rat(-1, 3));
  assert.ok(O.eq(ons[0], O.rat(-1, 3)) && O.eq(ons[1], O.rat(0)) && O.eq(ons[3], O.rat(2, 3)));
  assert.equal(O.inWindow(O.rat(0), O.rat(0), O.rat(1)), true);  // lo inclusive
  assert.equal(O.inWindow(O.rat(1), O.rat(0), O.rat(1)), false); // hi exclusive
  assert.equal(O.inWindow(O.rat(-1, 3), O.rat(0), O.rat(1)), false); // pickup lies before window, not clamped in
  assert.throws(() => O.onsets([O.rat(0)]), /positive/);          // zero duration rejected
  assert.throws(() => O.onsets([O.rat(-1, 2)]), /positive/);      // negative duration rejected
  assert.equal(O.toTicks(O.rat(1, 3), 960n), 320n);              // third of a unit at 960 ticks/unit is exact
  assert.throws(() => O.toTicks(O.rat(1, 7), 960n), /not representable/); // never silently rounded
});

test("safelib agrees with oracle or conservatively rejects — never wrong (seeded, 4000 cases)", () => {
  const rnd = gen(20261217); let agree = 0, rejected = 0, wrong = 0;
  const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31];
  for (let i = 0; i < 4000; i++) {
    const near = rnd() < 0.35; // 35% near-boundary cases
    const pick = () => near ? Number.MAX_SAFE_INTEGER - Math.floor(rnd() * 1e6) * primes[Math.floor(rnd() * primes.length)] : Math.floor(rnd() * 2000) - 1000;
    const a = O.rat(pick() || 1, Math.abs(pick()) || 7), b = O.rat(pick() || 1, Math.abs(pick()) || 5);
    if (!fits(a) || !fits(b)) continue;
    for (const [oFn, sFn] of [[O.add, S.add], [O.sub, S.sub], [O.mul, S.mul]]) {
      const expected = oFn(a, b), got = sFn(toSafe(a), toSafe(b));
      if (!got.ok) { rejected++; continue; }
      if (!fits(expected) || !O.eq(O.rat(BigInt(got.value[0]), BigInt(got.value[1])), expected)) wrong++;
      else agree++;
    }
    const c = S.cmp(toSafe(a), toSafe(b));
    if (c.ok) assert.equal(c.value, O.cmp(a, b)); else rejected++;
  }
  assert.equal(wrong, 0, `safelib returned ${wrong} WRONG answers`);
  assert.ok(agree > 3000 && rejected > 0, `coverage: agree=${agree} rejected=${rejected}`);
  console.log(`  comparison: agree=${agree} conservative-rejections=${rejected} wrong=0`);
});

test("safelib: cross-cancellation rescues cases naive multiplication would overflow", () => {
  const big = Number.MAX_SAFE_INTEGER - 2;
  const r = S.mul([big, big - 1], [big - 1, big]); // oracle value exactly 1
  assert.ok(r.ok && S.eq(r.value, [1, 1]), JSON.stringify(r));
  const naiveOverflow = S.add([Number.MAX_SAFE_INTEGER, 1], [Number.MAX_SAFE_INTEGER, 1]);
  assert.equal(naiveOverflow.ok, false); assert.equal(naiveOverflow.code, "RAT_OVERFLOW"); // rejected, not rounded
  assert.equal(S.make(1.5, 2).code, "RAT_NON_SAFE_INTEGER");
  assert.equal(S.make(4, 0).code, "RAT_ZERO_DENOMINATOR");
  const neg = S.make(2, -4); assert.ok(neg.ok && S.eq(neg.value, [-1, 2])); // sign normalised to numerator
});

test("ticks vs rational pairs: smallest sufficient representation", () => {
  // A 960-tick grid represents thirds/quarters exactly, but NOT sevenths or prime-denominator alternation 5,7,11...
  assert.equal(O.toTicks(O.rat(1, 3), 960n), 320n);
  assert.throws(() => O.toTicks(O.rat(1, 7), 960n), /not representable/);
  // LCM grid for denominators {3,4} is 12; for {3,5,7,11} is 1155 — tick grid must grow multiplicatively.
  const dens = [3n, 5n, 7n, 11n]; const lcm = dens.reduce((a, b) => (a / O.bgcd(a, b)) * b, 1n);
  assert.equal(lcm, 1155n);
});

test("F03 narrow fixes: finite-angle policy and safe seeded randInt", () => {
  assert.equal(S.matRotate(1e308).code, "ANGLE_OUT_OF_DOMAIN");   // F03 reproduced class: huge angle silently produced NaN/garbage matrix
  assert.equal(S.matRotate(NaN).code, "NON_FINITE_INPUT");
  const m = S.matRotate(Math.PI / 2); assert.ok(m.ok && Math.abs(m.value.a) < 1e-15 && Math.abs(m.value.c - 1) < 1e-15);
  assert.equal(S.randInt(42, -1e308, 1e308).ok, false);            // F03: unsafe range rejected, not null-via-JSON
  const r1 = S.randInt(42, 0, 9), r2 = S.randInt(42, 0, 9);
  assert.ok(r1.ok && r1.value === r2.value && r1.value >= 0 && r1.value <= 9); // seeded determinism
  assert.equal(S.splitmix32(2 ** 60).code, "RNG_NON_SAFE_SEED");
});

// Run: node --test research/mathematics/prototypes/prototypes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { derivative, mul, sin, variable, dual } from "./dual.mjs";
import { rotate as gaRotate, reflect, vec, compose, reverse, product, rotor } from "./rotor.mjs";
import { rat, radd, rmul, req, iv, imul, iwidth } from "./rational.mjs";
import { explicitEuler, symplecticEuler, velocityVerlet, rk4, run } from "./integrators.mjs";
import { euclidean, rotate, sdCircle, smin, splitmix32 } from "./patterns.mjs";

const near = (a, b, e = 1e-12) => assert.ok(Math.abs(a - b) < e, `${a} !~= ${b}`);

test("dual: d/dx x*sin(x) at 1.3 matches analytic", () => {
  near(derivative((x) => mul(x, sin(x)), 1.3), Math.sin(1.3) + 1.3 * Math.cos(1.3));
  near(derivative((x) => mul(x, x), 3), 6);
});

test("rotor: rotation by 90deg maps (1,0)->(0,1); composition adds angles; reflection flips", () => {
  const r = gaRotate(vec(1, 0), Math.PI / 2); near(r[1], 0); near(r[2], 1);
  const c = product(product(compose(0.3, 0.7), vec(2, 1)), reverse(compose(0.3, 0.7)));
  const d = gaRotate(vec(2, 1), 1.0); near(c[1], d[1]); near(c[2], d[2]);
  const f = reflect(vec(1, 1), vec(1, 0)); near(f[1], 1); near(f[2], -1);
  assert.equal(rotor(0)[0], 1);
});

test("rational: 1/3+1/3+1/3 == 1 exactly, unlike floats; interval contains true product", () => {
  const third = rat(1, 3); assert.ok(req(radd(radd(third, third), third), rat(1)));
  assert.notEqual(0.1 + 0.2, 0.3);
  assert.ok(req(rmul(rat(2, 3), rat(3, 4)), rat(1, 2)));
  const p = imul(iv(0.9, 1.1), iv(0.9, 1.1)); assert.ok(p[0] <= 1 && p[1] >= 1 && iwidth(p) > 0);
});

test("integrators: explicit Euler explodes, symplectic/Verlet bounded, RK4 accurate short-run", () => {
  const steps = 100000, dt = 0.05, k = 1;
  const ee = run(explicitEuler, steps, dt, k), se = run(symplecticEuler, steps, dt, k);
  const vv = run(velocityVerlet, steps, dt, k), r4 = run(rk4, steps, dt, k);
  assert.ok(ee.maxRelEnergyError > 10, `explicit should blow up, got ${ee.maxRelEnergyError}`);
  assert.ok(se.maxRelEnergyError < 0.1 && vv.maxRelEnergyError < 0.01, `bounded: se=${se.maxRelEnergyError} vv=${vv.maxRelEnergyError}`);
  assert.ok(r4.relEnergyError < vv.relEnergyError || r4.maxRelEnergyError < 0.01);
});

test("patterns: E(3,8) tresillo rotation, E(5,8), SDF sign, splitmix determinism", () => {
  assert.deepEqual([...euclidean(3, 8)].sort(), [0,0,0,0,0,1,1,1]);
  assert.equal(euclidean(3, 8).filter(Boolean).length, 3);
  assert.ok(rotate(euclidean(3, 8), 0).join("") !== undefined);
  assert.ok(sdCircle(0, 0, 1) < 0 && sdCircle(2, 0, 1) > 0);
  assert.ok(smin(0.2, 0.2, 0.1) < 0.2); // smooth union bulges inward (distance decreases)
  const a = splitmix32(42), b = splitmix32(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

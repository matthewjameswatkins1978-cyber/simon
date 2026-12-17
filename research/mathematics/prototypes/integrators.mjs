// Integrators for the harmonic oscillator x'' = -k x (unit mass), state [x, v].
// Compares the scheme in Simon's W4 example against alternatives on long-run energy behaviour.
export const accel = (x, k) => -k * x;
export function explicitEuler([x, v], dt, k) { return [x + v * dt, v + accel(x, k) * dt]; }
export function symplecticEuler([x, v], dt, k) { const nv = v + accel(x, k) * dt; return [x + nv * dt, nv]; } // == W4's sim_step
export function velocityVerlet([x, v], dt, k) {
  const nx = x + v * dt + 0.5 * accel(x, k) * dt * dt;
  return [nx, v + 0.5 * (accel(x, k) + accel(nx, k)) * dt];
}
export function rk4([x, v], dt, k) {
  const f = (s) => [s[1], accel(s[0], k)];
  const k1 = f([x, v]), k2 = f([x + k1[0] * dt / 2, v + k1[1] * dt / 2]);
  const k3 = f([x + k2[0] * dt / 2, v + k2[1] * dt / 2]), k4 = f([x + k3[0] * dt, v + k3[1] * dt]);
  return [x + dt / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), v + dt / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])];
}
export const energy = ([x, v], k) => 0.5 * k * x * x + 0.5 * v * v;
export function run(stepper, steps, dt, k) {
  let s = [1, 0]; const e0 = energy(s, k); let maxRel = 0;
  for (let i = 0; i < steps; i++) { s = stepper(s, dt, k); maxRel = Math.max(maxRel, Math.abs(energy(s, k) - e0) / e0); }
  return { final: s, relEnergyError: Math.abs(energy(s, k) - e0) / e0, maxRelEnergyError: maxRel };
}

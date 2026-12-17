// 2D geometric algebra Cl(2,0), restricted to scalars, vectors and rotors.
// Multivector layout: [s, x, y, xy]  (scalar, e1, e2, e12 bivector). Zero dependencies.
// A rotor R = cos(t/2) - sin(t/2) e12 rotates a vector v by t via R v reverse(R).
export const mv = (s, x, y, xy) => Object.freeze([s, x, y, xy]);
export const vec = (x, y) => mv(0, x, y, 0);
export const reverse = (a) => mv(a[0], a[1], a[2], -a[3]);
// Geometric product in Cl(2,0): e1^2 = e2^2 = 1, e1 e2 = -e2 e1 = e12, e12^2 = -1.
export function product(a, b) {
  return mv(
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] - a[2] * b[3] + a[3] * b[2],
    a[0] * b[2] + a[2] * b[0] + a[1] * b[3] - a[3] * b[1],
    a[0] * b[3] + a[3] * b[0] + a[1] * b[2] - a[2] * b[1],
  );
}
export const rotor = (theta) => mv(Math.cos(theta / 2), 0, 0, -Math.sin(theta / 2));
export const rotate = (v, theta) => product(product(rotor(theta), v), reverse(rotor(theta)));
/** Reflect vector v across the line through the origin with unit direction axis. v' = axis v axis (for unit axis, in 2D GA reflection is a sandwich). */
export const reflect = (v, axis) => product(product(axis, v), axis);
export const compose = (t1, t2) => product(rotor(t2), rotor(t1)); // apply t1 then t2

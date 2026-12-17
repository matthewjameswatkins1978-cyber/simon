// Dual numbers for forward-mode automatic differentiation: value + epsilon * derivative, eps^2 = 0.
// A dual is a frozen 2-element record analogue: [v, d]. Zero dependencies.
export const dual = (v, d = 0) => Object.freeze([v, d]);
export const variable = (v) => dual(v, 1);
export const add = (a, b) => dual(a[0] + b[0], a[1] + b[1]);
export const sub = (a, b) => dual(a[0] - b[0], a[1] - b[1]);
export const mul = (a, b) => dual(a[0] * b[0], a[1] * b[0] + a[0] * b[1]);
export const div = (a, b) => dual(a[0] / b[0], (a[1] * b[0] - a[0] * b[1]) / (b[0] * b[0]));
export const sin = (a) => dual(Math.sin(a[0]), a[1] * Math.cos(a[0]));
export const cos = (a) => dual(Math.cos(a[0]), -a[1] * Math.sin(a[0]));
export const sqrt = (a) => dual(Math.sqrt(a[0]), a[1] / (2 * Math.sqrt(a[0])));
export const exp = (a) => dual(Math.exp(a[0]), a[1] * Math.exp(a[0]));
/** Derivative of scalar f at x, where f is built from the ops above. */
export const derivative = (f, x) => f(variable(x))[1];

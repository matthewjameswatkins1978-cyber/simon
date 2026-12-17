/*
 * timeline-fixture.js — SIMON-GRAPHICS-002 authoritative shared fixture.
 *
 * ONE source of truth consumed by both demos and the node tests (the F04 repair
 * requirement: no duplicated demo scripts). Plain script: browser <script src>
 * and Node side-effect import both set globalThis.SIMON_R2_FIXTURE.
 *
 * Shape follows the shared timed-pattern contract agreed across lanes
 * (SIMON-MUSIC-002 / SIMON-MATH-002): finite typed segments {value, duration}
 * with duration as an exact rational {n, d>0}, d>0; onsets by exact prefix sum.
 * Graphics owns the mapping of `value` to visual parameters; time semantics are
 * pattern-time seconds, half-open segment windows [onset, onset+duration).
 *
 * `expected` block: oracles derived BY HAND, independently of prototypes/lib.
 * Tests compare the library against these, not against itself.
 *
 * Provenance: original data, invented for this packet (values chosen to give a
 * balanced petal fan). Durations deliberately mix thirds, sixths and quarters
 * so exact arithmetic is load-bearing (onsets reach denominators 12).
 */
(function (g) {
  'use strict';

  var S0 = { value: { length: 34, tilt: -18 }, duration: { n: 1, d: 3 } };
  var S1 = { value: { length: 22, tilt: 30 }, duration: { n: 1, d: 6 } };
  var S2 = { value: { length: 46, tilt: -8 }, duration: { n: 1, d: 4 } };
  var S3 = { value: { length: 28, tilt: 12 }, duration: { n: 1, d: 3 } };
  var S4 = { value: { length: 38, tilt: -32 }, duration: { n: 1, d: 6 } };
  var S5 = { value: { length: 18, tilt: 24 }, duration: { n: 1, d: 4 } };
  var S6 = { value: { length: 52, tilt: -12 }, duration: { n: 1, d: 3 } };
  var S7 = { value: { length: 26, tilt: 36 }, duration: { n: 1, d: 6 } };
  var S8 = { value: { length: 42, tilt: -28 }, duration: { n: 1, d: 4 } };

  g.SIMON_R2_FIXTURE = {
    name: 'r2-gfx-timeline-baseline',
    timeUnit: 'pattern-second',
    fps: 12,
    seed: 7,
    segments: [S0, S1, S2, S3, S4, S5, S6, S7, S8],
    expected: {
      // 3*(1/3) + 3*(1/6) + 3*(1/4) = 1 + 1/2 + 3/4 = 9/4
      total: { n: 9, d: 4 },
      // prefix sums, computed by hand:
      // 0, 1/3, 1/2, 3/4, 13/12, 5/4, 3/2, 11/6, 2  (end 9/4)
      onsets: [
        { n: 0, d: 1 }, { n: 1, d: 3 }, { n: 1, d: 2 }, { n: 3, d: 4 },
        { n: 13, d: 12 }, { n: 5, d: 4 }, { n: 3, d: 2 }, { n: 11, d: 6 },
        { n: 2, d: 1 },
      ],
      // rotateLeft(pattern, 2): segments travel with their durations.
      rotateLeft2: {
        segments: [S2, S3, S4, S5, S6, S7, S8, S0, S1],
        // 0, 1/4, 7/12, 3/4, 1, 4/3, 3/2, 7/4, 25/12  (end 9/4)
        onsets: [
          { n: 0, d: 1 }, { n: 1, d: 4 }, { n: 7, d: 12 }, { n: 3, d: 4 },
          { n: 1, d: 1 }, { n: 4, d: 3 }, { n: 3, d: 2 }, { n: 7, d: 4 },
          { n: 25, d: 12 },
        ],
      },
      // reverse(pattern): retrograde; segment duration travels with value.
      reversed: {
        segments: [S8, S7, S6, S5, S4, S3, S2, S1, S0],
        // 0, 1/4, 5/12, 3/4, 1, 7/6, 3/2, 7/4, 23/12  (end 9/4)
        onsets: [
          { n: 0, d: 1 }, { n: 1, d: 4 }, { n: 5, d: 12 }, { n: 3, d: 4 },
          { n: 1, d: 1 }, { n: 7, d: 6 }, { n: 3, d: 2 }, { n: 7, d: 4 },
          { n: 23, d: 12 },
        ],
      },
      // Cross-media alignment oracle (SIMON-004 acceptance gates):
      // thirds grid (…,1/3,2/3,1) and quarters grid (…,1/2,3/4,1) coincide
      // exactly at t=1 (and at multiples of 1).
      coincidenceAt: { n: 1, d: 1 },
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);

// Silhouette styles for the procedural spline body: metres of lift/drop and width, applied to the section points.
import { smoothstep } from '../../core/rng.js';

export const STYLES = {
  c: { nose: 0, hood: 0, roof: 0, tail: 0, hips: 0, shoulder: 0, humpScale: 1, humpShift: 0, waist: 1 },
  d: { nose: -0.125, hood: -0.045, roof: -0.105, tail: 0.115, hips: 0.075, shoulder: 0.015, humpScale: 0.22, humpShift: 0.34, waist: 1.70 },
  e: { nose: 0.090, hood: 0.095, roof: 0.115, tail: 0.055, hips: 0.035, shoulder: 0.055, humpScale: 1.50, humpShift: -0.12, waist: 1.30 },
  f: { nose: -0.015, hood: 0.020, roof: 0.010, tail: 0.030, hips: 0.045, shoulder: 0.035, humpScale: 0.15, humpShift: 0.20, waist: 1.20 },
};

export function deform(s, x, y, z) {
  const front = smoothstep(0.70, 2.36, z), cabin = smoothstep(1.40, 0.55, z) * smoothstep(-1.20, -0.40, z), tail = smoothstep(-1.10, -2.30, z);
  const outer = smoothstep(0.55, 0.98, x), hip = smoothstep(-0.50, -1.70, z) * outer;
  const drop = s.nose < 0 ? 1 - 0.45 * outer : 1;
  return [x + s.hips * hip + s.shoulder * outer, y + s.nose * front * drop + s.hood * front * outer + s.roof * cabin + s.tail * tail, z];
}

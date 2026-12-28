// The outer country around the hand-made 2 km core: an 8 km square of hills, lanes and forest.
// Everything is deterministic from coordinates, so it is generated in a moving window without storing the whole map.
import { clamp, fbm2, hash2, smoothstep } from '../../core/rng.js';
import { HALF } from './design.js';
import { SURFACE } from './roads.js';

export const OUTER = 8192, OHALF = OUTER / 2, CORE = HALF;
const COARSE = 16, NG = OUTER / COARSE + 1;

/** Raw mountain height before the seams and lanes are fitted. */
function raw(x, z) {
  const wx = x + (fbm2(x / 420 + 3, z / 420, 3, 301) - 0.5) * 260;
  const wz = z + (fbm2(x / 420, z / 420 + 7, 3, 302) - 0.5) * 260;
  let h = 18 + (fbm2(wx / 620, wz / 620, 4, 303) - 0.5) * 95 + (fbm2(wx / 190, wz / 190, 3, 304) - 0.5) * 26;
  // Long wooded ridges in the four quarters, with valleys between them.
  for (const [rx, rz, rh, s] of [[-1750, -1850, 48, 620], [1900, -1500, 44, 700], [-2100, 1650, 36, 680], [1650, 2100, 42, 640], [0, -2900, 62, 560], [0, 2850, 30, 620], [-3100, -200, 52, 700], [3100, 200, 46, 700]]) {
    const d = ((wx - rx) ** 2 + (wz - rz) ** 2) / (s * s);
    if (d < 5) h += rh * Math.exp(-1.3 * d) * (1 - smoothstep(3, 5, d));
  }
  const far = Math.max(Math.abs(x), Math.abs(z));
  h += 78 * smoothstep(3400, 4040, far) ** 2; // the distant rim closes the view without a wall nearby
  return h;
}

let grid = null;
function macroGrid() {
  if (grid) return grid;
  const a = new Float32Array(NG * NG);
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) a[j * NG + i] = raw(i * COARSE - OHALF, j * COARSE - OHALF);
  return grid = a;
}
export function macro(x, z) {
  const g = macroGrid(), gx = clamp((x + OHALF) / COARSE, 0, NG - 1.001), gz = clamp((z + OHALF) / COARSE, 0, NG - 1.001);
  const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, k = j * NG + i;
  return (g[k] * (1 - fx) + g[k + 1] * fx) * (1 - fz) + (g[k + NG] * (1 - fx) + g[k + NG + 1] * fx) * fz;
}

/** Core border height at the nearest point of the 2 km square; used to meet the baked core without a step. */
function border(core, x, z) {
  const ax = Math.abs(x), az = Math.abs(z), n = core.heightSize, half = core.half;
  if (ax >= az) {
    const tz = clamp(z, -half, half), gz = clamp(tz + half, 0, n - 1.001), j = gz | 0, f = gz - j;
    const k = (j * n + (x >= 0 ? n - 1 : 0));
    return core.height[k] * (1 - f) + core.height[k + n] * f;
  }
  const tx = clamp(x, -half, half), gx = clamp(tx + half, 0, n - 1.001), i = gx | 0, f = gx - i;
  const k = ((z >= 0 ? n - 1 : 0) * n + i);
  return core.height[k] * (1 - f) + core.height[k + 1] * f;
}

/** Continuous offset that pins the outer hills to the exact core border and fades out over ~1.4 km. */
export function seam(core, x, z) {
  const d = Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - CORE);
  if (d > 1600) return 0;
  const bx = clamp(x, -CORE, CORE), bz = clamp(z, -CORE, CORE);
  return (border(core, x, z) - macro(bx, bz)) * Math.exp(-d / 420);
}
export const outerBase = (core, x, z) => Math.abs(x) <= CORE && Math.abs(z) <= CORE
  ? core.heightAt(x, z)
  : macro(x, z) + seam(core, x, z);

/** Builds the outer lane graph: jittered concentric rings joined by spokes and chords, connected to the four core exits. */
export function outerRoads(core, seed = 7) {
  const rings = [1440, 2160, 2880, 3520, 3920], M = 18, nodes = [], edges = [];
  const add = (x, z, ring, k) => { const i = nodes.length; nodes.push({ x, z, ring, k, y: outerBase(core, x, z) }); return i; };
  for (let r = 0; r < rings.length; r++) {
    const off = r * 0.11;
    for (let k = 0; k < M; k++) {
      const a = (k + off) * Math.PI * 2 / M;
      const rad = rings[r] + (hash2(k, r, seed + 31) - 0.5) * 240 + Math.sin(a * 3 + r) * 75;
      add(Math.cos(a) * rad, Math.sin(a) * rad, r, k);
    }
  }
  const id = (r, k) => r * M + ((k + M) % M);
  const link = (a, b, kind) => {
    const p = nodes[a], q = nodes[b], dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len, bend = (hash2(a, b, seed + 47) - 0.5) * Math.min(190, len * 0.16);
    const mid = [(p.x + q.x) / 2 + nx * bend, (p.z + q.z) / 2 + nz * bend];
    const pts = [], steps = Math.max(14, Math.ceil(len / 70));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      pts.push([u * u * p.x + 2 * u * t * mid[0] + t * t * q.x, u * u * p.z + 2 * u * t * mid[1] + t * t * q.z]);
    }
    edges.push({ a, b, kind, pts });
  };
  for (let r = 0; r < rings.length; r++) for (let k = 0; k < M; k++) if (hash2(k, r, seed + 51) > 0.14) link(id(r, k), id(r, k + 1), 'ring');
  for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < M; k++) {
    if (hash2(k, r, seed + 61) > 0.20) link(id(r, k), id(r + 1, k), 'spoke');
    if (hash2(k, r, seed + 71) > 0.72) link(id(r, k), id(r + 1, k + 1), 'chord');
  }
  // Four gateways leaving the core perimeter nodes along their outward direction.
  const gates = [[-40, -860, 0, -1], [860, -40, 1, 0], [40, 860, 0, 1], [-860, 40, -1, 0]];
  for (let g = 0; g < 4; g++) {
    const [gx, gz, ox, oz] = gates[g], gi = nodes.length;
    add(gx, gz, -1, g);
    let best = 0, bd = Infinity;
    for (let k = 0; k < M; k++) { const n = nodes[k], d = (n.x - gx) ** 2 + (n.z - gz) ** 2; if (d < bd) { bd = d; best = k; } }
    const next = nodes[best], k = best % M, prev = nodes[id(0, k - 1)], foll = nodes[id(0, k + 1)];
    let rx = foll.x - prev.x, rz = foll.z - prev.z, rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;
    if (rx * (next.x - gx) + rz * (next.z - gz) < 0) { rx = -rx; rz = -rz; }
    const p0 = [gx, gz], p1 = [gx + ox * 250, gz + oz * 250], p2 = [next.x - rx * 230, next.z - rz * 230], p3 = [next.x, next.z];
    const pts = [], steps = 40;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      pts.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
    }
    edges.push({ a: gi, b: best, kind: 'gate', pts });
    nodes[gi].y = core.heightAt(gx, gz);
  }
  // Sample every edge at 4 m with a smoothed height profile that starts and ends at the shared node heights.
  const STEP = 4, list = [];
  for (let e = 0; e < edges.length; e++) {
    const ed = edges[e], P = ed.pts, seg = [];
    let total = 0;
    for (let i = 0; i + 1 < P.length; i++) total += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
    const n = Math.max(2, Math.ceil(total / STEP));
    const x = new Float32Array(n + 1), z = new Float32Array(n + 1);
    let at = 0, k = 0;
    for (let i = 0; i <= n; i++) {
      const want = i * total / n;
      while (k + 2 < P.length && at + Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]) < want) { at += Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]); k++; }
      const l = Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]) || 1, f = clamp((want - at) / l);
      x[i] = P[k][0] + (P[k + 1][0] - P[k][0]) * f; z[i] = P[k][1] + (P[k + 1][1] - P[k][1]) * f;
    }
    const y = new Float32Array(n + 1), s = new Float32Array(n + 1), curv = new Float32Array(n + 1), open = new Uint8Array(n + 1);
    const h0 = nodes[ed.a].y, h1 = nodes[ed.b].y, rawY = new Float32Array(n + 1), tmp = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) rawY[i] = outerBase(core, x[i], z[i]);
    for (let i = 0; i <= n; i++) {
      const t = i * STEP;
      y[i] = rawY[i] + (h0 - rawY[0]) * (1 - smoothstep(0, 90, t)) + (h1 - rawY[n]) * smoothstep(total - 90, total, t);
      s[i] = t;
    }
    for (let pass = 0; pass < 24; pass++) {
      tmp[0] = y[0]; tmp[n] = y[n];
      for (let i = 1; i < n; i++) tmp[i] = y[i - 1] * 0.25 + y[i] * 0.5 + y[i + 1] * 0.25;
      y.set(tmp);
    }
    // Grade limit, alternating from both ends so the profile stays between the shared node heights.
    const slope = 0.15 * STEP;
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 1; i < n; i++) y[i] = clamp(y[i], y[i - 1] - slope, y[i - 1] + slope);
      for (let i = n - 1; i > 0; i--) y[i] = clamp(y[i], y[i + 1] - slope, y[i + 1] + slope);
    }
    y[0] = h0; y[n] = h1;
    const tx = new Float32Array(n + 1), tz = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n, i + 1), dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz) || 1;
      tx[i] = dx / l; tz[i] = dz / l;
    }
    for (let i = 1; i < n; i++) curv[i] = (Math.atan2(tx[i + 1], tz[i + 1]) - Math.atan2(tx[i - 1], tz[i - 1])) / (2 * STEP);
    const w = ed.kind === 'gate' ? 6.6 : ed.kind === 'chord' ? 5.6 : 6.2;
    const width = new Float32Array(n + 1).fill(w), bank = new Float32Array(n + 1), crown = new Float32Array(n + 1);
    const paved = e % 9 === 0 ? SURFACE.asphalt : SURFACE.dirt;
    const surface = new Uint8Array(n + 1).fill(paved);
    list.push({ id: `outer${e}`, name: `${ed.kind === 'gate' ? 'Wild' : ed.kind === 'chord' ? 'Forest' : 'Highland'} ${String.fromCharCode(65 + (e % 26))}${e}`,
      index: e, n: n + 1, step: STEP, length: n * STEP, x, z, y, s, tx, tz, curvature: curv, open, surface, bank, crown,
      width, w, paved, kind: ed.kind });
  }
  // Uniform 64 m index over the sample points for exact nearest-road queries.
  const CELL = 64, N = Math.ceil(OUTER / CELL), head = new Int32Array(N * N).fill(-1), next = [], rid = [], sid = [];
  for (let r = 0; r < list.length; r++) for (let i = 0; i < list[r].n; i++) {
    const c = clamp(Math.floor((list[r].z[i] + OHALF) / CELL), 0, N - 1) * N + clamp(Math.floor((list[r].x[i] + OHALF) / CELL), 0, N - 1);
    next.push(head[c]); head[c] = next.length - 1; rid.push(r); sid.push(i);
  }
  function nearest(x, z, out = {}) {
    const cx = clamp(Math.floor((x + OHALF) / CELL), 0, N - 1), cz = clamp(Math.floor((z + OHALF) / CELL), 0, N - 1);
    let best = -1, bd = Infinity;
    for (let j = Math.max(0, cz - 1); j <= Math.min(N - 1, cz + 1); j++) for (let i = Math.max(0, cx - 1); i <= Math.min(N - 1, cx + 1); i++) {
      for (let k = head[j * N + i]; k >= 0; k = next[k]) {
        const r = list[rid[k]], q = sid[k], d = (r.x[q] - x) ** 2 + (r.z[q] - z) ** 2;
        if (d < bd) { bd = d; best = k; }
      }
    }
    if (best < 0) { out.dist = 1e9; out.edge = 1e9; out.y = 0; out.width = 6; out.road = null; return out; }
    const r = list[rid[best]], q = sid[best], dx = x - r.x[q], dz = z - r.z[q];
    const along = clamp(dx * r.tx[q] + dz * r.tz[q], -r.step, r.step), p = clamp(q + Math.sign(along), 0, r.n - 1), f = p === q ? 0 : Math.abs(along) / r.step;
    const px = r.x[q] + (r.x[p] - r.x[q]) * f, pz = r.z[q] + (r.z[p] - r.z[q]) * f;
    out.road = r; out.index = q; out.dist = Math.hypot(x - px, z - pz);
    out.y = r.y[q] + (r.y[p] - r.y[q]) * f;
    out.lat = (x - px) * r.tz[q] - (z - pz) * r.tx[q];
    out.width = r.w;
    out.s = r.s[q] + along;
    out.heading = Math.atan2(r.tx[q], r.tz[q]);
    out.edge = out.dist - out.width / 2;
    return out;
  }
  // Coarse 16 m distance-to-lane grid for the fast path in height: conservative lower bound minus half a cell.
  const GC = 16, GN = OUTER / GC, nearDist = new Float32Array(GN * GN).fill(1e9);
  for (const r of list) for (let i = 0; i < r.n; i += 2) {
    const cx = (r.x[i] + OHALF) / GC, cz = (r.z[i] + OHALF) / GC, x0 = Math.max(0, Math.floor(cx - 2)), x1 = Math.min(GN - 1, Math.ceil(cx + 2));
    const z0 = Math.max(0, Math.floor(cz - 2)), z1 = Math.min(GN - 1, Math.ceil(cz + 2));
    for (let j = z0; j <= z1; j++) for (let k = x0; k <= x1; k++) {
      const d = Math.hypot((k - cx) * GC, (j - cz) * GC);
      const q = j * GN + k; if (d < nearDist[q]) nearDist[q] = d;
    }
  }
  return { list, nodes, nearest, edgeAt: (x, z) => nearDist[clamp(Math.floor((z + OHALF) / GC), 0, GN - 1) * GN + clamp(Math.floor((x + OHALF) / GC), 0, GN - 1)] - 12 };
}

/** Graded outer height: hills with the lanes pressed gently into them. */
export function outerHeight(core, roads, x, z, hit = {}) {
  const base = outerBase(core, x, z), seamBlend = smoothstep(0, 60, Math.max(Math.abs(x), Math.abs(z)) - CORE);
  if (seamBlend <= 0) return base;
  if (Math.abs(x) > CORE + 140 || Math.abs(z) > CORE + 140) {
    if (roads.edgeAt(x, z) > 32) return base;
  }
  roads.nearest(x, z, hit);
  const e = hit.dist - hit.width / 2;
  if (e > 18) return base;
  const diff = base - hit.y, room = 0.08 + 0.07 * Math.max(0, e) + 0.02 * Math.max(0, e) ** 2;
  const r = Math.abs(diff) / room;
  const soft = r <= 0.5 ? diff : Math.sign(diff) * room * (0.5 + 0.5 * Math.tanh((r - 0.5) / 0.5));
  const graded = e <= 0 ? hit.y : hit.y + soft - 0.03 * Math.min(e, 2);
  return base + (graded - base) * seamBlend;
}

/** Ground type weights for the outer country: a varied mix of cedar, mixed forest, meadow and rock. */
export function outerGround(x, z) {
  const n = fbm2(x / 310 + 11, z / 310 + 5, 3, 317), m = fbm2(x / 115, z / 115, 2, 319);
  const slope = Math.abs(macro(x + 8, z) - macro(x - 8, z)) + Math.abs(macro(x, z + 8) - macro(x, z - 8));
  const far = Math.max(Math.abs(x), Math.abs(z));
  const rock = clamp((slope - 1.8) / 5 + smoothstep(3200, 3900, far) * 0.4);
  const meadow = smoothstep(0.55, 0.76, n) * (1 - smoothstep(0.4, 0.8, rock));
  const gravel = smoothstep(0.62, 0.8, m) * 0.5;
  const moss = clamp(0.2 + 0.55 * (1 - n) + 0.3 * m);
  const wet = clamp(0.18 + 0.25 * (1 - m));
  return [0.85 - meadow * 0.55 - rock * 0.35, moss * (1 - rock * 0.6) + meadow * 0.6, rock, wet, gravel, 1 - n];
}

/** Deterministic trees and undergrowth on a jittered lattice, with trunk colliders for driving. */
export function outerPlants(x0, z0, x1, z1, roads, core, out) {
  const STEP = 9, i0 = Math.floor(x0 / STEP), i1 = Math.ceil(x1 / STEP), j0 = Math.floor(z0 / STEP), j1 = Math.ceil(z1 / STEP);
  const hit = {};
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const a = hash2(i, j, 701), b = hash2(i, j, 702), c = hash2(i, j, 703), d = hash2(i, j, 704);
    const x = i * STEP + (a - 0.5) * STEP * 0.9, z = j * STEP + (b - 0.5) * STEP * 0.9;
    if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
    if (Math.abs(x) < CORE + 8 && Math.abs(z) < CORE + 8) continue;
    roads.nearest(x, z, hit);
    const edge = hit.dist - hit.width / 2;
    if (edge < 1.6) continue;
    const y = outerHeight(core, roads, x, z, hit);
    const n = fbm2(x / 290, z / 290, 2, 317), density = 0.42 + 0.34 * (1 - n);
    if (c > density) continue;
    const species = d < 0.44 ? 0 : d < 0.62 ? 1 : d < 0.82 ? 2 : d < 0.94 ? 3 : 5;
    const scale = (0.78 + hash2(i, j, 705) * 0.55) * (edge < 30 ? 0.9 : 1);
    const kindSeed = Math.floor(d * 65535);
    out.trees.push(x, y, z, scale, a * 6.283, (b - 0.5) * 0.06, (c - 0.5) * 0.06, kindSeed);
    out.treeSpecies.push(species);
    if (species === 0 && scale > 0.75) out.colliders.push(x, z, 0.36 * scale);
    else if (species === 3 && scale > 0.8) out.colliders.push(x, z, 0.32 * scale);
    if (hash2(i, j, 706) < 0.62) out.shrubs.push(x + (a - 0.5) * 5, y - 0.05, z + (b - 0.5) * 5, 0.7 + c * 0.6, d * 6.283, 0, 0, Math.floor(a * 65535));
    if (hash2(i, j, 707) < 0.72) out.ferns.push(x + (c - 0.5) * 7, y - 0.04, z + (d - 0.5) * 7, 0.75 + a * 0.6, b * 6.283, 0, 0, Math.floor(c * 65535));
    if (hash2(i, j, 708) < 0.82) out.grass.push(x + (b - 0.5) * 8, y - 0.02, z + (a - 0.5) * 8, 0.7 + d * 0.6, c * 6.283, 0, 0, Math.floor(b * 65535));
    if (hash2(i, j, 709) < 0.08) { const rx = x + (d - 0.5) * 6, rz = z + (c - 0.5) * 6, rs = 0.6 + a * 0.8; out.rocks.push(rx, y - 0.08, rz, rs, b * 6.283, 0, 0, Math.floor(d * 65535)); if (rs > 1.05) out.colliders.push(rx, rz, 0.45 * rs); }
  }
  return out;
}

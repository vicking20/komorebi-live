// Streams the 8 km country in a moving 2048 m window. Everything outside the baked 2 km core is deterministic from
// coordinates, so only the window's height, masks, plants and trunk colliders are ever in memory or on the GPU.
import { G } from '../core/globals.js';
import { clamp, smoothstep } from '../core/rng.js';
import { SPECIES, TREE_SPECS } from './layout/scatter.js';
import { encodeEdge } from './layout/masks.js';
import { tileFbm, tileNoise } from './layout/noise.js';
import { rasterBand, SURFACE } from './layout/roads.js';
import { outerGround, outerHeight, outerPlants, outerRoads, OHALF, OUTER, CORE } from './layout/outer.js';
import { SURFACES } from './layout.js';

const N = 2048, HALF = N / 2, NF = N + 1, LN = N / 2, SHIFT = 512, BYTES = N * N * 4;
const TILE = 8, TILES = N / TILE, MAXC = OHALF - HALF, LOOK = 5;
const by = (list, ...names) => list.filter(v => names.some(n => v.name.startsWith(n)));

/** Adds one offscreen instance of every plant variant while scatter.collect() is open, so they join the core's families. */
export function registerOuterVariants(scatter, assets) {
  const list = [];
  for (const group of [assets.con, assets.bro, assets.pl, assets.rocks]) for (const set of Object.values(group)) {
    for (const v of (Array.isArray(set) ? set : [set])) {
      if (!v?.lods || v.vid !== undefined) continue;
      v.vid = list.length;
      const dummy = new Float32Array(8); dummy[1] = -1e7; dummy[7] = 0.001;
      scatter.stock.push({ name: `outer:${v.name}`, ...v, instances: dummy });
      list.push(v);
    }
  }
  return list;
}

/** Captures the baked core instances of every scatter family before the stream starts reloading them. */
export function captureCoreInstances(scatter) {
  for (const sp of scatter.species) {
    sp.coreData = sp.data.slice(0, sp.n * 8);
    sp.outerKinds = sp.kinds.map(v => v.vid);
  }
}

/** Variant lookup tables shared by every window, in the exact order of registerOuterVariants(). */
function variantSpecs(assets) {
  const trees = {}, groups = {};
  for (const [name, set] of Object.entries({ cedar: assets.con.cedar, bamboo: assets.con.bamboo, ...assets.bro })) trees[name] = set || [];
  groups.shrubs = [assets.bro.bushwall, by(assets.pl.shrub, 'shrub-aucuba', 'shrub-viburnum'), by(assets.pl.shrub, 'shrub-azalea'), by(assets.pl.shrub, 'shrub-sasa')];
  groups.ferns = [by(assets.pl.fern, 'fern-shield'), by(assets.pl.fern, 'fern-lady', 'fern-sword')];
  groups.grass = [by(assets.pl.grass, 'grass-lush', 'grass-dry', 'grass-sedge'), [...by(assets.pl.grass, 'grass-panicle', 'grass-seed'), ...assets.pl.meadow], by(assets.pl.grass, 'grass-sedge')];
  groups.rocks = [assets.rocks.boulder, assets.rocks.pebbleGroup, assets.rocks.rock];
  return { trees, groups };
}

/** Local grid of outer tree and rock colliders for the current window. */
function createOuterColliders() {
  const CELL = 8, G = N / CELL, head = new Int32Array(G * G).fill(-1), next = [], cx = [], cz = [], cr = [];
  const at = (x, z) => clamp(Math.floor((z + HALF) / CELL), 0, G - 1) * G + clamp(Math.floor((x + HALF) / CELL), 0, G - 1);
  return {
    load(triples, x0, z0) {
      head.fill(-1); next.length = cx.length = cz.length = cr.length = 0;
      for (let i = 0; i < triples.length; i += 3) {
        const x = triples[i], z = triples[i + 1];
        if (x < x0 || x >= x0 + N || z < z0 || z >= z0 + N) continue;
        const k = at(x - x0, z - z0);
        next.push(head[k]); head[k] = next.length - 1; cx.push(x); cz.push(z); cr.push(triples[i + 2]);
      }
    },
    collide(x, z, r, out) {
      let depth = 0, nx = 0, nz = 0, ox = 0, oz = 0;
      const i0 = clamp(Math.floor((x - r + HALF) / CELL), 0, G - 1), i1 = clamp(Math.floor((x + r + HALF) / CELL), 0, G - 1);
      const j0 = clamp(Math.floor((z - r + HALF) / CELL), 0, G - 1), j1 = clamp(Math.floor((z + r + HALF) / CELL), 0, G - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let k = head[j * G + i]; k >= 0; k = next[k]) {
        const dx = x - cx[k], dz = z - cz[k], reach = r + cr[k], d2 = dx * dx + dz * dz;
        if (d2 >= reach * reach) continue;
        const d = Math.sqrt(d2), dep = reach - d;
        if (dep > depth) { depth = dep; nx = d > 1e-6 ? dx / d : 1; nz = d > 1e-6 ? dz / d : 0; ox = cx[k]; oz = cz[k]; }
      }
      if (depth <= 0) return null;
      out.nx = nx; out.nz = nz; out.depth = depth; out.type = 'tree'; out.index = -1; out.x = ox; out.z = oz;
      return out;
    },
  };
}

export function createStream(engine, core, terrain, assets, coreCrowns, variantCount) {
  const roads = outerRoads(core), roadList = roads.list;
  const broad = tileFbm(512, 12, 3, core.seed + 21), patch = tileFbm(512, 64, 2, core.seed + 22), grain = tileNoise(512, 170, core.seed + 23);
  const vars = variantSpecs(assets);
  const ground = engine.ground, maskTex = terrain.uniforms.uMaskTex.value, extraTex = terrain.uniforms.uExtraTex.value, laneTex = G.uLaneTex.value;
  const maskArr = maskTex.image.data, extraArr = extraTex.image.data, laneArr = laneTex.image.data;
  const coreExtra = new Uint8Array(extraArr), coreMask = core.masks;
  const scratch = { nearest: new Int32Array(TILES * TILES), dist: new Float32Array(TILES * TILES) };
  const gateMask = new Uint8Array((CORE / 2) * (CORE / 2)), GATE = CORE / 2;
  for (const r of roadList) if (r.kind === 'gate') for (let i = 0; i < r.n; i++) {
    const ci = ((r.x[i] + CORE) / 4) | 0, cj = ((r.z[i] + CORE) / 4) | 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const ii = ci + di, jj = cj + dj; if (ii >= 0 && ii < GATE && jj >= 0 && jj < GATE) gateMask[jj * GATE + ii] = 1; }
  }
  const inGate = (x, z) => { const i = ((x + CORE) / 4) | 0, j = ((z + CORE) / 4) | 0; return i >= 0 && i < GATE && j >= 0 && j < GATE && gateMask[j * GATE + i] === 1; };
  terrain.debris.half = OHALF; terrain.debris.carpet.half = OHALF;

  const maskAt = (x, z, out) => {
    const i = clamp(Math.floor(x - ground.x0), 0, N - 1), j = clamp(Math.floor(z - ground.z0), 0, N - 1), k = (j * N + i) * 4;
    out.core = maskArr[k] / 255; out.rim = maskArr[k + 1] / 255; out.rut = maskArr[k + 2] / 255; out.edge = maskArr[k + 3] / 255 * 32 - 8;
    out.litter = maskArr[BYTES + k] / 255; out.moss = maskArr[BYTES + k + 1] / 255; out.rock = maskArr[BYTES + k + 2] / 255; out.wet = maskArr[BYTES + k + 3] / 255;
    return out;
  };
  const waterAt = (x, z) => extraArr[(clamp(Math.floor(z - ground.z0), 0, N - 1) * N + clamp(Math.floor(x - ground.x0), 0, N - 1)) * 4 + 2] / 255;
  terrain.debris.maskAt = terrain.debris.carpet.maskAt = maskAt;
  terrain.debris.waterAt = waterAt;

  /** Paints the 1 m masks. Only `fresh(i, j)` cells are computed; the rest are copied from the previous window. */
  function makePainter(x0, z0, fresh) {
    const ci0 = Math.max(0, -CORE - x0), ci1 = Math.min(N, CORE - x0 + 1), cj0 = Math.max(0, -CORE - z0), cj1 = Math.min(N, CORE - z0 + 1);
    const inCoreCol = i => i >= ci0 && i < ci1, inCoreRow = j => j >= cj0 && j < cj1;

    function baseGround(roadmap, groundmap, extra, height, j0, j1) {
      for (let j = j0; j < j1; j++) {
        const z = z0 + j + 0.5, inRow = inCoreRow(j), tRow = (j & 511) << 9, tRow2 = ((j >> 2) & 511) << 9;
        for (let i = 0; i < N; i++) {
          if (!fresh(i, j)) continue;
          const c = j * N + i, q = c * 4;
          if (inRow && inCoreCol(i)) {
            const m = ((j + z0 + CORE) * N + (i + x0 + CORE)) * 4;
            roadmap[q] = coreMask.roadmap[m]; roadmap[q + 1] = coreMask.roadmap[m + 1]; roadmap[q + 2] = coreMask.roadmap[m + 2]; roadmap[q + 3] = coreMask.roadmap[m + 3];
            groundmap[q] = coreMask.groundmap[m]; groundmap[q + 1] = coreMask.groundmap[m + 1]; groundmap[q + 2] = coreMask.groundmap[m + 2]; groundmap[q + 3] = coreMask.groundmap[m + 3];
            extra[q] = coreExtra[m]; extra[q + 1] = coreExtra[m + 1]; extra[q + 2] = coreExtra[m + 2]; extra[q + 3] = coreExtra[m + 3];
            continue;
          }
          const x = x0 + i + 0.5, slope = Math.abs(height[c + 1] - height[c]) + Math.abs(height[c + NF] - height[c]);
          const t = tRow | (i & 511), t2 = tRow2 | ((i >> 2) & 511);
          const g = outerGround(x, z), n = patch[t], b = broad[t2], gr = grain[t];
          const steep = slope <= 0.55 ? 0 : slope >= 1.25 ? 1 : (slope - 0.55) / 0.7;
          const litter = clamp(g[0] + n * 0.3 + b * 0.35 + gr * 0.1 - steep * 0.45);
          const moss = clamp(g[1] - n * 0.35 + b * 0.4 + gr * 0.12);
          const rock = clamp(g[2] + steep * 0.75 + n * 0.12 - 0.06);
          const wet = clamp(g[3] + b * 0.12);
          groundmap[q] = litter * 255; groundmap[q + 1] = moss * 255; groundmap[q + 2] = rock * 255; groundmap[q + 3] = wet * 255;
          roadmap[q] = roadmap[q + 1] = roadmap[q + 2] = 0; roadmap[q + 3] = encodeEdge(99);
          extra[q] = extra[q + 2] = extra[q + 3] = 0; extra[q + 1] = clamp(g[5] * 0.6 + g[1] * 0.3) * 255;
        }
      }
    }

    return { inCoreCol, inCoreRow, baseGround };
  }

  const emptyPlants = () => ({ trees: [], treeSpecies: [], shrubs: [], ferns: [], grass: [], rocks: [], colliders: [] });
  function plantArrays(plants, crowns) {
    const arrays = Array.from({ length: variantCount }, () => []), T = plants.trees, S = 65535;
    const push = (v, a, i) => {
      if (!v) return;
      const sd = Math.floor(a[i + 7]), seed = ((sd * 7919) % S) / S, s = a[i + 3];
      arrays[v.vid].push(a[i], a[i + 1] - (v.sink || 0) * s, a[i + 2], s, a[i + 4], (seed - 0.5) * 0.12, (((seed * 53) % 1) - 0.5) * 0.12, seed);
      if (v.crown) crowns.push(a[i], a[i + 2], v.crown.centerH * s, v.crown.radius * s, v.crown.halfHeight * s, v.crown.density, 0);
    };
    for (let i = 0; i < T.length; i += 8) {
      const si = plants.treeSpecies[i / 8], name = SPECIES[si], vs = vars.trees[name];
      if (!vs?.length) continue;
      const v = vs[Math.floor(T[i + 7]) % vs.length], s = T[i + 3] * clamp(TREE_SPECS[name].height / v.height, 0.75, 1.25);
      const x = T[i], y = T[i + 1], z = T[i + 2], seed = ((Math.floor(T[i + 7]) * 7919) % S) / S;
      arrays[v.vid].push(x, y, z, s, T[i + 4], T[i + 5], T[i + 6], seed);
      if (v.crown) crowns.push(x, z, v.crown.centerH * s, v.crown.radius * s, v.crown.halfHeight * s, v.crown.density, 0);
    }
    for (const [key, fam] of Object.entries(vars.groups)) {
      const a = plants[key];
      for (let i = 0; i < a.length; i += 8) {
        const sd = Math.floor(a[i + 7]);
        let group;
        if (key === 'shrubs') group = sd % 12 === 0 ? fam[0] : sd % 12 < 8 ? fam[1] : sd % 12 < 10 ? fam[2] : fam[3];
        else if (key === 'ferns') group = sd % 2 ? fam[0] : fam[1];
        else if (key === 'grass') group = fam[[0, 2, 0, 1][sd % 4]];
        else group = fam[sd % 3];
        if (!group?.length) continue;
        push(group[sd % group.length], a, i);
      }
    }
    return arrays.map(a => new Float32Array(a));
  }

  /** Builds one window in small time-sliced steps, copying the overlapping 3/4 from `src` and computing only the new strip. */
  function createJob(x0, z0, src) {
    const dx = x0 - src.x0, dz = z0 - src.z0;
    const hi0 = Math.max(0, -dx), hi1 = Math.min(NF, NF - dx), hj0 = Math.max(0, -dz), hj1 = Math.min(NF, NF - dz);
    const di0 = Math.max(0, -dx), di1 = Math.min(N, N - dx), dj0 = Math.max(0, -dz), dj1 = Math.min(N, N - dz);
    const freshH = (i, j) => i < hi0 || i >= hi1 || j < hj0 || j >= hj1;
    const fresh = (i, j) => i < di0 || i >= di1 || j < dj0 || j >= dj1;
    const height = new Float32Array(NF * NF), roadmap = new Uint8Array(BYTES), groundmap = new Uint8Array(BYTES), extra = new Uint8Array(BYTES);
    const painter = makePainter(x0, z0, fresh), hit = {};
    const plants = emptyPlants(), crowns = [], steps = [], edge = new Uint8Array(LN * LN);
    const edgeArr = new Float32Array(N * N).fill(99), ownerArr = new Int16Array(N * N).fill(-1);
    const ci0 = Math.max(0, -CORE - x0), ci1 = Math.min(NF, CORE - x0 + 1), cj0 = Math.max(0, -CORE - z0), cj1 = Math.min(NF, CORE - z0 + 1);
    const hasFreshH = hi0 > 0 || hi1 < NF || hj0 > 0 || hj1 < NF;
    const hasFresh = di0 > 0 || di1 < N || dj0 > 0 || dj1 < N;

    if (dx || dz) {
      for (let r = 0; r < NF; r += 128) steps.push(() => {
        for (let j = r; j < Math.min(NF, r + 128); j++) {
          if (hi1 > hi0 && j >= hj0 && j < hj1) height.set(src.height.subarray((j + dz) * NF + hi0 + dx, (j + dz) * NF + hi1 + dx), j * NF + hi0);
          if (di1 > di0 && j < N && j >= dj0 && j < dj1) {
            const a = j * N + di0, s = (j + dz) * N + di0 + dx, len = di1 - di0;
            roadmap.set(src.roadmap.subarray(s, s + len), a); groundmap.set(src.groundmap.subarray(s, s + len), a); extra.set(src.extra.subarray(s, s + len), a);
          }
        }
      });
    }
    if (hasFreshH || !src) for (let r = 0; r < NF; r += 16) steps.push(() => {
      const end = Math.min(NF, r + 16);
      for (let j = r; j < end; j++) {
        const k = j * NF, inRow = j >= cj0 && j < cj1, sr = inRow ? (z0 + j + CORE) * NF : 0;
        for (let i = 0; i < NF; i++) {
          if (freshH(i, j)) height[k + i] = inRow && i >= ci0 && i < ci1 ? core.height[sr + i + x0 + CORE] : outerHeight(core, roads, x0 + i, z0 + j, hit);
        }
      }
    });
    if (hasFresh || !src) for (let r = 0; r < N; r += 64) steps.push(() => painter.baseGround(roadmap, groundmap, extra, height, r, Math.min(N, r + 64)));
    if (hasFresh || !src) {
      for (const r of roadList) steps.push(() => rasterBand(r, 1, N, x0 + 0.5, 28, (c, si, f, lat, d) => {
        const j = (c / N) | 0, i = c % N;
        if (!fresh(i, j)) return;
        const coreHere = painter.inCoreRow(j) && painter.inCoreCol(i);
        if (coreHere && r.kind !== 'gate') return;
        const e = d - r.width[si] / 2, ce = coreHere ? coreMask.roadmap[c * 4 + 3] / 255 * 32 - 8 : 99;
        if (e >= edgeArr[c] || e >= ce) return;
        edgeArr[c] = e; ownerArr[c] = r.index; roadmap[c * 4 + 3] = encodeEdge(e);
      }, { x0, z0 }, scratch));
      for (const r of roadList) steps.push(() => rasterBand(r, 1, N, x0 + 0.5, 8, (c, si, f, lat, d) => {
        if (ownerArr[c] !== r.index || r.open[si]) return;
        const j = (c / N) | 0, i = c % N;
        if (!fresh(i, j)) return;
        const coreHere = painter.inCoreRow(j) && painter.inCoreCol(i);
        if (coreHere && r.kind !== 'gate') return;
        const e = d - r.width[si] / 2, t = ((j & 511) << 9) | (i & 511), q = c * 4, surf = r.surface[si];
        const rough = surf === SURFACE.asphalt ? 0.12 : 0.55;
        const en = e + patch[t] * rough + grain[t] * rough * 0.45;
        const core = 1 - smoothstep(-0.55, 0.35, en);
        const rim = smoothstep(-1.3, -0.1, en) * (1 - smoothstep(0.5, 2.1, en + broad[t]));
        const at = r.s[si], wander = 0.3 * Math.sin(at / 21 + r.index) + 0.14 * Math.sin(at / 8.3) + r.curvature[si] * 9;
        const track = Math.abs(lat - wander) - 0.84, wear = 0.62 + 0.38 * Math.sin(at / 31 + r.index * 2) * Math.sin(at / 13);
        const rut = surf === SURFACE.dirt ? Math.exp(-((track / 0.32) ** 2)) * wear * core : 0;
        roadmap[q] = core * 255; roadmap[q + 1] = rim * 255; roadmap[q + 2] = rut * 255;
        const drift = Math.exp(-(((e - 0.7) / (e < 0.7 ? 2.3 : 1.5)) ** 2)), mid = Math.exp(-(((lat - wander) / 0.42) ** 2));
        const laneLitter = clamp(0.1 + patch[t] * 0.5 + drift * 0.75 + mid * 0.16 - rut * 0.4);
        const laneMoss = clamp(mid * 0.18 * (0.7 + broad[t] * 1.2) - rut);
        const lit = groundmap[q] / 255, mos = groundmap[q + 1] / 255;
        groundmap[q] = clamp(lit * (1 - core) + laneLitter * core + drift * 0.3 * (1 - core)) * 255;
        groundmap[q + 1] = clamp(mos * (1 - core) * (1 - drift * 0.35) + laneMoss * core) * 255;
        groundmap[q + 2] = groundmap[q + 2] * (1 - core * 0.85);
        groundmap[q + 3] = Math.max(groundmap[q + 3] * (1 - core * 0.55), rut * 70 * (1 + broad[t]));
        if (r.paved && patch[t] > 0.42) {
          const on = (1 - smoothstep(-0.4, 0.6, e)) * (0.58 + 0.38 * patch[t] - core * laneLitter * 0.22);
          const crumbled = clamp(Math.round(si + patch[t] * 5), 0, r.n - 1);
          if (r.surface[crumbled] === SURFACE.asphalt) extra[q] = Math.max(extra[q], clamp(on) * 255);
        }
      }, { x0, z0 }, scratch));
    }
    steps.push(() => {
      for (let j = 0; j < LN; j++) for (let i = 0; i < LN; i++) {
        const a = (j * 2 * N + i * 2) * 4 + 3, b = a + N * 4;
        edge[j * LN + i] = Math.min(roadmap[a], roadmap[a + 4], roadmap[b], roadmap[b + 4]);
      }
    });
    for (let z = z0; z < z0 + N; z += 256) steps.push(() => outerPlants(x0, z, x0 + N, Math.min(z + 256, z0 + N), roads, core, plants));
    steps.push(() => ({ x0, z0, height, roadmap, groundmap, extra, edge, arrays: plantArrays(plants, crowns), crowns, colliders: plants.colliders }));
    return { x0, z0, tx: x0 + HALF, tz: z0 + HALF, steps, at: 0, result: null };
  }

  const outerCollide = createOuterColliders();
  const ocOut = {};
  const proxy = Object.create(core);
  proxy.size = OUTER; proxy.half = OHALF; proxy.border = OHALF - 260;
  proxy.roads = [...core.roads, ...roadList];
  // Outside the loaded window, sample the exact same deterministic height the window will be built from, so a commit never steps the ground under the car.
  const heightAt = (x, z) => {
    const h = x >= ground.x0 && x <= ground.x0 + N && z >= ground.z0 && z <= ground.z0 + N
      ? terrain.heightAt(x, z)
      : Math.abs(x) <= CORE && Math.abs(z) <= CORE ? core.heightAt(x, z) : outerHeight(core, roads, x, z);
    const d = Math.abs(x) <= CORE && Math.abs(z) <= CORE ? core.deckAt(x, z) : -Infinity;
    return d > h ? d : h;
  };
  proxy.heightAt = heightAt;
  proxy.terrainAt = heightAt;
  proxy.normalAt = (x, z, out = { x: 0, y: 1, z: 0 }) => {
    const e = 0.4, dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e), l = 1 / Math.hypot(dx, 1, dz);
    out.x = -dx * l; out.y = l; out.z = -dz * l; return out;
  };
  proxy.surfaceAt = (x, z, out = {}) => {
    const i = clamp(Math.floor(x - ground.x0), 0, N - 1), j = clamp(Math.floor(z - ground.z0), 0, N - 1), k = (j * N + i) * 4;
    let type;
    if (Math.abs(x) <= CORE && Math.abs(z) <= CORE && core.deckAt(x, z) > -Infinity) type = 'wood';
    else if (extraArr[k + 2] > 127) type = 'water';
    else if (maskArr[k] > 110) type = extraArr[k] > 127 ? 'asphalt' : maskArr[BYTES + k + 3] > 170 ? 'mud' : 'dirt';
    else if (maskArr[k + 1] > 90) type = 'gravel';
    else if (maskArr[BYTES + k + 2] > 140) type = 'rock';
    else if (maskArr[BYTES + k + 3] > 175) type = 'mud';
    else type = maskArr[BYTES + k + 1] > maskArr[BYTES + k] ? 'grass' : 'litter';
    const s = SURFACES[type];
    out.type = type; out.grip = s.grip; out.roughness = s.roughness; out.drag = s.drag; out.wet = maskArr[BYTES + k + 3] / 255;
    return out;
  };
  proxy.surfaceDetail = (x, z) => {
    if (Math.abs(x) <= CORE && Math.abs(z) <= CORE) return core.surfaceDetail(x, z);
    const gx = x - ground.x0 - 0.5, gz = z - ground.z0 - 0.5, i = clamp(Math.floor(gx), 0, N - 2), j = clamp(Math.floor(gz), 0, N - 2), fx = clamp(gx - i), fz = clamp(gz - j);
    const k = (j * N + i) * 4 + 2, row = N * 4;
    const rut = ((maskArr[k] * (1 - fx) + maskArr[k + 4] * fx) * (1 - fz) + (maskArr[k + row] * (1 - fx) + maskArr[k + row + 4] * fx) * fz) / 255;
    const tx = clamp(Math.floor(gx), 0, N - 1), tz = clamp(Math.floor(gz), 0, N - 1), t = ((tz & 511) << 9) | (tx & 511), paved = extraArr[(tz * N + tx) * 4] / 255;
    return -0.05 * rut + (patch[t] * 0.035 + grain[t] * 0.012) * (1 - paved * 0.8);
  };
  proxy.nearestRoad = (x, z, out = {}) => Math.abs(x) <= CORE && Math.abs(z) <= CORE ? core.nearestRoad(x, z, out) : roads.nearest(x, z, out);
  proxy.zoneAt = (x, z) => Math.abs(x) <= CORE && Math.abs(z) <= CORE ? core.zoneAt(x, z) : 'outer';
  proxy.collide = (x, z, r, out = {}) => {
    let best = null;
    if (Math.abs(x) < CORE + r + 8 && Math.abs(z) < CORE + r + 8) {
      best = core.colliders.collide(x, z, r, out, false);
      if (best && (best.type === 'tree' || best.type === 'bamboo' || best.type === 'rock')) {
        const d = core.colliders.data, k = best.index * 7;
        if (inGate(d[k + 2], d[k + 3])) best = null;
      }
    }
    const o = outerCollide.collide(x, z, r, ocOut);
    if (o && (!best || o.depth > best.depth)) { Object.assign(out, o); best = out; }
    const bx = Math.abs(x) + r - proxy.border, bz = Math.abs(z) + r - proxy.border;
    if (bx > (best?.depth || 0) || bz > (best?.depth || 0)) {
      if (bx > bz) { out.nx = -Math.sign(x); out.nz = 0; out.depth = bx; } else { out.nx = 0; out.nz = -Math.sign(z); out.depth = bz; }
      out.type = 'border'; out.index = -1; best = out;
    }
    return best;
  };

  let cx = 0, cz = 0, cur = null, job = null, mapRefresh = null, staged = null;
  const snap = () => cur || (cur = {
    x0: -HALF, z0: -HALF, height: ground.data,
    roadmap: maskArr.subarray(0, BYTES), groundmap: maskArr.subarray(BYTES, BYTES * 2),
    extra: extraArr, edge: laneArr, arrays: [], crowns: [], colliders: [],
  });
  const target = v => clamp(Math.round(v / SHIFT) * SHIFT, -MAXC, MAXC);
  const far = (tx, tz) => Math.max(Math.abs(tx - cx), Math.abs(tz - cz)) >= SHIFT;

  function beginCommit(w) {
    ground.data.set(w.height); maskArr.set(w.roadmap, 0); maskArr.set(w.groundmap, BYTES); extraArr.set(w.extra); laneArr.set(w.edge);
    maskTex.needsUpdate = extraTex.needsUpdate = laneTex.needsUpdate = true;
    engine.moveGround(w.x0, w.z0);
    terrain.uniforms.uWorld.value.set(w.x0, w.z0, 1 / N, 0);
    terrain.tree.rebuild(ground);
    terrain.debris.tiles.clear(); terrain.debris.carpet.key.fill(-1);
    outerCollide.load(w.colliders, w.x0, w.z0);
    const filtered = [];
    for (let i = 0; i < coreCrowns.length; i += 7) {
      const x = coreCrowns[i], z = coreCrowns[i + 1];
      if (x >= w.x0 - 200 && x <= w.x0 + N + 200 && z >= w.z0 - 200 && z <= w.z0 + N + 200) filtered.push(...coreCrowns.subarray(i, i + 7));
    }
    engine.scatter.originX = w.x0 + HALF; engine.scatter.originZ = w.z0 + HALF;
    staged = { w, crowns: new Float32Array([...filtered, ...w.crowns]), i: 0 };
    cur = w; cx = w.x0 + HALF; cz = w.z0 + HALF;
  }

  function work(budget) {
    const t0 = performance.now();
    if (staged) {
      while (staged.i < engine.scatter.species.length && performance.now() - t0 < budget) {
        const sp = engine.scatter.species[staged.i++];
        if (!sp.coreData) sp.coreData = sp.data.slice(0, sp.n * 8);
        if (!sp.coreClean) { const a = sp.coreData, o = []; for (let i = 0; i < a.length; i += 8) if (!inGate(a[i], a[i + 2])) o.push(...a.subarray(i, i + 8)); sp.coreClean = new Float32Array(o); }
        if (!sp.outerKinds) sp.outerKinds = sp.kinds.map(v => v.vid);
        const base = sp.grove ? new Float32Array(0) : sp.coreClean, kinds = sp.outerKinds;
        const w = staged.w, count = base.length / 8 + kinds.reduce((a, vid) => a + (vid === undefined ? 0 : w.arrays[vid].length / 8), 0);
        const src = new Float32Array(count * 8); let at = base.length / 8; src.set(base);
        for (let j = 0; j < kinds.length; j++) {
          const vid = kinds[j]; if (vid === undefined) continue;
          const a = w.arrays[vid], n = a.length / 8;
          for (let i = 0; i < n; i++) { src.set(a.subarray(i * 8, i * 8 + 8), at * 8); src[at * 8 + 7] = j + src[at * 8 + 7] * 0.9999; at++; }
        }
        engine.scatter.reload(sp, src);
      }
      if (staged.i >= engine.scatter.species.length) {
        engine.bakeVisibility(staged.crowns);
        mapRefresh?.({ x0: staged.w.x0, z0: staged.w.z0, size: N, roadmap: staged.w.roadmap, groundmap: staged.w.groundmap, extra: staged.w.extra, height: staged.w.height });
        staged = null;
      }
      return;
    }
    if (!job) return;
    while (job.at < job.steps.length && performance.now() - t0 < budget) {
      const out = job.steps[job.at++](); if (job.at === job.steps.length && out) job.result = out;
    }
    if (job.result) {
      const ready = job.result, tx = job.tx, tz = job.tz;
      job = null;
      if (far(tx, tz)) beginCommit(ready);
    }
  }

  function update(x, z, vx = 0, vz = 0) {
    const px = clamp(x + vx * LOOK, -OHALF, OHALF), pz = clamp(z + vz * LOOK, -OHALF, OHALF);
    const margin = HALF - 256;
    const approach = Math.max(Math.abs(x - cx), Math.abs(z - cz), Math.abs(px - cx), Math.abs(pz - cz)) > margin;
    const want = target(px), wanz = target(pz), now = target(x), noz = target(z);
    const need = !approach ? null : far(now, noz) ? [now, noz] : far(want, wanz) ? [want, wanz] : null;
    if (job && (!need || job.tx !== need[0] || job.tz !== need[1])) job = null;
    if (!job && need) job = createJob(need[0] - HALF, need[1] - HALF, snap());
    work(need && far(now, noz) && !job?.result ? 8 : 5);
  }

  return {
    proxy, roads, update, setMapRefresh(fn) { mapRefresh = fn; },
    get center() { return [cx, cz]; }, get busy() { return !!job || !!staged; }, outerCollide,
    get dbg() { return { at: job?.at, len: job?.steps.length, tx: job?.tx, tz: job?.tz, res: !!job?.result, staged: staged?.i }; },
  };
}

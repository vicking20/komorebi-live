import * as THREE from 'three';

export function simplify(geometry, cell = 0.03, dotMin = 0.90) {
  const pos = geometry.attributes.position, nrm = geometry.attributes.normal, idx = geometry.index;
  const total = idx ? idx.count : pos.count, names = Object.keys(geometry.attributes);
  const cells = new Map(), acc = names.map(() => []), nsum = [], ids = new Array(pos.count), I = [];
  let next = 0;
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) / cell)},${Math.round(pos.getY(i) / cell)},${Math.round(pos.getZ(i) / cell)}`;
    let list = cells.get(key); if (!list) cells.set(key, list = []);
    const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
    let j = -1;
    for (let k = 0; k < list.length; k++) {
      const c = list[k], s = nsum[c], d = s[0] * nx + s[1] * ny + s[2] * nz;
      if (d > dotMin * Math.hypot(s[0], s[1], s[2])) { j = c; s[0] += nx; s[1] += ny; s[2] += nz; break; }
    }
    if (j < 0) {
      j = next++;
      list.push(j); nsum.push([nx, ny, nz]);
      for (let a = 0; a < names.length; a++) { const at = geometry.attributes[names[a]], n = at.itemSize; for (let c = 0; c < n; c++) acc[a].push(at.getComponent(i, c)); }
    }
    ids[i] = j;
  }
  const ni = names.indexOf('normal');
  if (ni >= 0) for (let v = 0; v < next; v++) {
    const s = nsum[v], l = Math.hypot(s[0], s[1], s[2]) || 1;
    acc[ni][v * 3] = s[0] / l; acc[ni][v * 3 + 1] = s[1] / l; acc[ni][v * 3 + 2] = s[2] / l;
  }
  for (let t = 0; t < total; t += 3) {
    const a = ids[idx ? idx.getX(t) : t], b = ids[idx ? idx.getX(t + 1) : t + 1], c = ids[idx ? idx.getX(t + 2) : t + 2];
    if (a !== b && b !== c && c !== a) I.push(a, b, c);
  }
  const out = new THREE.BufferGeometry();
  for (let a = 0; a < names.length; a++) out.setAttribute(names[a], new THREE.Float32BufferAttribute(Float32Array.from(acc[a]), geometry.attributes[names[a]].itemSize));
  out.setIndex(I); out.computeBoundingSphere();
  return out;
}

import * as THREE from 'three';

export function simplify(geometry, cell = 0.03) {
  const pos = geometry.attributes.position, idx = geometry.index;
  const total = idx ? idx.count : pos.count, names = Object.keys(geometry.attributes);
  const map = new Map(), acc = names.map(() => []), keys = new Array(pos.count), I = [];
  for (let i = 0; i < pos.count; i++) keys[i] = `${Math.round(pos.getX(i) / cell)},${Math.round(pos.getY(i) / cell)},${Math.round(pos.getZ(i) / cell)}`;
  for (let t = 0; t < total; t += 3) {
    const v = [idx ? idx.getX(t) : t, idx ? idx.getX(t + 1) : t + 1, idx ? idx.getX(t + 2) : t + 2];
    const w = v.map(i => {
      const k = keys[i]; let j = map.get(k);
      if (j === undefined) {
        j = map.size; map.set(k, j);
        for (let a = 0; a < names.length; a++) { const at = geometry.attributes[names[a]], n = at.itemSize; for (let c = 0; c < n; c++) acc[a].push(at.getComponent(i, c)); }
      }
      return j;
    });
    if (w[0] !== w[1] && w[1] !== w[2] && w[2] !== w[0]) I.push(...w);
  }
  const out = new THREE.BufferGeometry();
  for (let a = 0; a < names.length; a++) out.setAttribute(names[a], new THREE.Float32BufferAttribute(Float32Array.from(acc[a]), geometry.attributes[names[a]].itemSize));
  out.setIndex(I); out.computeBoundingSphere();
  return out;
}

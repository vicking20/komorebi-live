// Best-run ghost: a pale silhouette. Other drivers: the full car model, shared by geometry and painted in their colour.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMaterial, applyMaterial } from '../../core/material.js';
import { simplify } from '../../core/decimate.js';
import { createCarMaterials } from './materials.js';
import { plain, TINTS } from './index.js';

const bare = g => { const n = g.index ? g.toNonIndexed() : g; const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(n.attributes.position.array), 3)); o.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(n.attributes.normal.array), 3)); return o; };

const templates = new Map(), sharedM = new WeakMap();
function shared(engine, set) {
  let t = templates.get(set.id);
  if (t) return t;
  let M = sharedM.get(engine);
  if (!M) sharedM.set(engine, M = createCarMaterials(engine).M);
  const by = new Map();
  const put = (p, dx = 0, dy = 0, dz = 0) => {
    const k = TINTS[p.tint] || (M[p.material] ? p.material : 'dark');
    const g = plain(p.geometry);
    if (dx || dy || dz) g.translate(dx, dy, dz);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(g);
  };
  for (const p of [...set.body, ...set.interior, ...set.driver]) put(p);
  const [sx, sy, sz] = set.steeringWheel.pivot;
  for (const p of set.steeringWheel.parts) put(p, sx, sy, sz);
  for (const w of set.wheels) for (const p of [...w.spin, ...w.fixed]) put(p, ...w.position);
  t = { M, parts: [...by].map(([k, list]) => [k, list.length > 1 ? mergeGeometries(list, false) : list[0]]), low: new Map() };
  templates.set(set.id, t);
  return t;
}

function paintVariant(base, srgb) {
  const c = new THREE.Color(srgb), u = {
    uPaint: { value: c.clone().multiplyScalar(0.8) },
    uFlake: { value: new THREE.Color(0.105, 0.13, 0.145) },
    uPaintMetal: { value: 0.8 },
    uPrevModel: { value: new THREE.Matrix4() },
  };
  const out = {};
  for (const k of ['main', 'pre', 'shadow', 'probe']) if (base.paint[k]) {
    const m = base.paint[k].clone();
    m.uniforms = { ...base.paint[k].uniforms, ...u };
    out[k] = m;
  }
  return out;
}

export function createGhost(engine, set, srgb = null) {
  if (!srgb) {
    const mat = createMaterial({ name: 'ghost', dynamic: true, shadow: false, probe: false, alpha: 'float alphaAt(){ vec3 v=normalize(uCam-vWP); float rim=pow(1.-abs(dot(normalize(vN),v)),1.6); return .37+rim*.42; }', surface: 'void surface(inout Surface s){ s.albedo=vec3(.5,.55,.55); s.roughness=.6; s.emissive=vec3(.35,.42,.42); }' });
    const pick = [...set.body.filter(p => ['paint', 'carbon', 'blackPlastic'].includes(p.material)).map(p => p.geometry), ...set.wheels.flatMap(w => w.spin.filter(p => ['rubber', 'rimFace', 'rimDark'].includes(p.material)).map(p => p.geometry.clone().translate(...w.position)))].map(bare);
    const root = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(pick, false)); applyMaterial(m, mat, { shadow: false, probe: false }); m.frustumCulled = false; root.add(m); engine.addMesh(root); root.visible = false;
    return placeController(root);
  }
  const t = shared(engine, set), paint = paintVariant(t.M, srgb), root = new THREE.Group();
  const meshes = t.parts.map(([k, full]) => {
    const mat = k === 'paint' ? paint : t.M[k];
    const m = new THREE.Mesh(full, mat.main);
    applyMaterial(m, mat, { shadow: false, probe: false });
    root.add(m);
    return { mesh: m, full, low: null };
  });
  engine.addMesh(root); root.visible = false;
  const ctrl = placeController(root);
  ctrl.setDetail = level => {
    const light = level === 'minimal' || level === 'low';
    for (const h of meshes) {
      if (!light) { h.mesh.geometry = h.full; continue; }
      if (!h.low && (h.full.index ? h.full.index.count : h.full.attributes.position.count) > 9000) {
        if (!t.low.has(h.full)) t.low.set(h.full, simplify(h.full, 0.04, 0.985));
        h.low = t.low.get(h.full);
      }
      h.mesh.geometry = h.low || h.full;
    }
  };
  ctrl.setDetail(engine.quality?.name || 'high');
  return ctrl;
}

function placeController(root) {
  const n = { x: 0, y: 1, z: 0 }, up = new THREE.Vector3(), q = new THREE.Quaternion(), y = new THREE.Vector3(0, 1, 0);
  const to = { x: 0, z: 0, heading: 0 }, cur = { x: 0, z: 0, heading: 0 };
  let ready = false;
  const place = (x, z, h, layout) => { layout.normalAt(x, z, n); up.set(n.x, n.y, n.z); root.position.set(x, layout.heightAt(x, z), z); root.quaternion.setFromUnitVectors(y, up).multiply(q.setFromAxisAngle(y, h)); root.updateMatrixWorld(true); };
  return {
    root,
    pose(p, layout) { place(p.x, p.z, p.heading, layout); },
    move(p, layout, dt) {
      to.x = p.x; to.z = p.z; to.heading = p.heading;
      if (!ready) { ready = true; cur.x = to.x; cur.z = to.z; cur.heading = to.heading; }
      else {
        const k = 1 - Math.exp(-14 * dt);
        cur.x += (to.x - cur.x) * k; cur.z += (to.z - cur.z) * k;
        cur.heading += Math.atan2(Math.sin(to.heading - cur.heading), Math.cos(to.heading - cur.heading)) * k;
      }
      place(cur.x, cur.z, cur.heading, layout);
    },
  };
}

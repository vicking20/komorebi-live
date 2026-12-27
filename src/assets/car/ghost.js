// Best-run ghost and other drivers: the same body, either a pale silhouette or solid paint, without collision.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMaterial, applyMaterial } from '../../core/material.js';
import { simplify } from '../../core/decimate.js';
import { createCarMaterials } from './materials.js';
import { PAINTS, RIMS } from '../../ui/data.js';
import { LAYER } from '../../core/layers.js';

const TINTS = { [0x7c7e82]: 'wool' };
const bare = g => { const n = g.index ? g.toNonIndexed() : g; const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(n.attributes.position.array), 3)); o.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(n.attributes.normal.array), 3)); return o; };
const LIGHT = new Set(['lightWhite', 'lightRed']);
const BUCKET = {
  glass: 'dark', gap: 'dark', blackPlastic: 'dark', rimDark: 'dark', alcantara: 'dark', cloth: 'dark', hair: 'dark', screen: 'dark', plate: 'dark',
  chrome: 'steel', emblem: 'steel', disc: 'steel', caliper: 'steel', rim: 'steel',
  lens: 'lightWhite', lightRedOff: 'lightRed',
};

export function createGhost(engine, set, srgb = null) {
  const root = new THREE.Group();
  if (!srgb) {
    const mat = createMaterial({ name: 'ghost', dynamic: true, shadow: false, probe: false, alpha: 'float alphaAt(){ vec3 v=normalize(uCam-vWP); float rim=pow(1.-abs(dot(normalize(vN),v)),1.6); return .37+rim*.42; }', surface: 'void surface(inout Surface s){ s.albedo=vec3(.5,.55,.55); s.roughness=.6; s.emissive=vec3(.35,.42,.42); }' });
    const pick = [...set.body.filter(p => ['paint', 'carbon', 'blackPlastic'].includes(p.material)).map(p => p.geometry), ...set.wheels.flatMap(w => w.spin.filter(p => ['rubber', 'rimFace', 'rimDark'].includes(p.material)).map(p => p.geometry.clone().translate(...w.position)))].map(bare);
    const m = new THREE.Mesh(simplify(mergeGeometries(pick, false), 0.03, 0.93)); applyMaterial(m, mat, { shadow: false, probe: false }); m.frustumCulled = false; root.add(m);
    engine.addMesh(root); root.visible = false;
    return placeController(root, engine);
  }
  const { M, u } = createCarMaterials(engine), hex = srgb.toLowerCase();
  const paint = PAINTS.find(p => p.srgb.toLowerCase() === hex) || { srgb, flake: new THREE.Color(srgb).lerp(new THREE.Color('#ffffff'), 0.45).getHexString(), metal: 0.5 };
  u.uPaint.value.set(paint.srgb).multiplyScalar(0.8); u.uFlake.value.set(paint.flake); u.uPaintMetal.value = paint.metal; u.uRim.value.set(RIMS[0].srgb);
  const groups = new Map();
  const put = (parts, offset) => { for (const p of parts || []) {
    let k = TINTS[p.tint] || (M[p.material] ? p.material : 'dark');
    k = BUCKET[k] || k;
    const g = bare(p.geometry); if (offset) g.translate(...offset);
    if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g);
  } };
  put(set.body);
  for (const w of set.wheels) { put(w.spin, w.position); put(w.fixed, w.position); }
  const opaque = [];
  for (const [k, list] of groups) {
    const g = simplify(mergeGeometries(list, false), k === 'paint' ? 0.026 : 0.038, 0.94);
    if (!LIGHT.has(k)) opaque.push(g);
    const m = new THREE.Mesh(g); m.name = k; m.frustumCulled = false;
    applyMaterial(m, M[k], { shadow: false, probe: false }); m.userData.only = LAYER.LIT; root.add(m);
  }
  const shell = new THREE.Mesh(mergeGeometries(opaque, false)); shell.name = 'shell'; shell.frustumCulled = false;
  applyMaterial(shell, M.shell, { probe: false }); shell.userData.mats = { pre: M.shell.pre, shadow: M.shell.shadow }; shell.material = M.shell.pre;
  shell.userData.only = LAYER.PRE; shell.userData.cascades = [0]; root.add(shell);
  engine.addMesh(root); root.visible = false;
  return placeController(root, engine);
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

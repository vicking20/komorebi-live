// Best-run ghost and other drivers: the same body, either a pale silhouette or solid paint, without collision.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMaterial, applyMaterial } from '../../core/material.js';

const bare = g => { const n = g.index ? g.toNonIndexed() : g; const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(n.attributes.position.array), 3)); o.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(n.attributes.normal.array), 3)); return o; };

export function createGhost(engine, set, srgb = null) {
  const c = srgb ? new THREE.Color(srgb) : null;
  const mat = c
    ? createMaterial({ name: 'remote', dynamic: true, shadow: false, probe: false, surface: `void surface(inout Surface s){ s.albedo=vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)}); s.roughness=.34; s.metallic=.55; }` })
    : createMaterial({ name: 'ghost', dynamic: true, shadow: false, probe: false, alpha: 'float alphaAt(){ vec3 v=normalize(uCam-vWP); float rim=pow(1.-abs(dot(normalize(vN),v)),1.6); return .37+rim*.42; }', surface: 'void surface(inout Surface s){ s.albedo=vec3(.5,.55,.55); s.roughness=.6; s.emissive=vec3(.35,.42,.42); }' });
  const pick = [...set.body.filter(p => ['paint', 'carbon', 'blackPlastic'].includes(p.material)).map(p => p.geometry), ...set.wheels.flatMap(w => w.spin.filter(p => ['rubber', 'rimFace', 'rimDark'].includes(p.material)).map(p => p.geometry.clone().translate(...w.position)))].map(bare);
  const root = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(pick, false)); applyMaterial(m, mat, { shadow: false, probe: false }); m.frustumCulled = false; root.add(m); engine.addMesh(root); root.visible = false;
  return placeController(root);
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

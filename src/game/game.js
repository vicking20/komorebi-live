// Game flow: menu, free drive, time trial, drift, garage, photo mode. Owns the vehicle, cameras and the frame loop.
import * as THREE from 'three';
import { G } from '../core/globals.js';
import { createVehicle } from './vehicle.js';
import { createInput } from './input.js';
import { createCameras } from './camera.js';
import { createRace, ghostPose } from './race.js';
import { createMulti } from './multi.js';
import { createGhost } from '../assets/car/ghost.js';
import { createCar } from '../assets/car/index.js';
import { buildCarSet, carSpec, carTune } from '../assets/car/build.js';
import { createDrift } from './drift.js';
import { store } from './store.js';
import { PAINTS, RIMS, CARS, medalFor } from '../ui/index.js';
import { time, points } from '../ui/dom.js';
import { t as tr } from '../ui/lang.js';

export const WEATHER_OF = { sun: 'sonne', overcast: 'bedeckt', golden: 'golden', mist: 'nebel', rain: 'regen', moon: 'nacht' };
const DRY = {}; // reused surface objects per type, so that rain can lower the grip without allocation

/** On a claude.ai page only the host may hand files to the player, everywhere else a link does it. */
async function savePicture(blob) {
  const filename = `komorebi-${Date.now()}.png`;
  if (window.claude?.use) { const downloads = await window.claude.use('downloads'); if (!downloads) throw new Error('no downloads here'); return downloads.save({ filename, data: blob }); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}

export function createGame({ engine, world, car: car0, ghostCar: ghost0, audio, ui, fx, canvas, quality, set }) {
  let car = car0, ghostCar = ghost0, carSet = set;
  const { layout } = world, tmpN = { x: 0, y: 1, z: 0 }, tmpS = {};
  let wetGrip = 1;
  const carBodies = [];
  const physWorld = {
    heightAt: layout.heightAt,
    normalAt: (x, z, out) => { layout.normalAt(x, z, tmpN); out[0] = tmpN.x; out[1] = tmpN.y; out[2] = tmpN.z; return out; },
    surfaceAt: (x, z) => { const s = layout.surfaceAt(x, z, tmpS), o = DRY[s.type] || (DRY[s.type] = {}); o.type = s.type; o.grip = s.grip * wetGrip; o.roughness = s.roughness; o.drag = s.drag; return o; },
    collide: (x, z, r, out) => {
      const c = layout.collide(x, z, r, out);
      let depth = c ? c.depth : 0, nx = c ? c.nx : 0, nz = c ? c.nz : 0, kind = c ? c.type : '';
      for (let i = 0; i < carBodies.length; i++) {
        const p = carBodies[i], cdx = st.pos[0] - p.x, cdz = st.pos[2] - p.z;
        if (cdx * cdx + cdz * cdz < 4.84) continue;
        const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
        for (let k = -1; k <= 1; k += 2) {
          const dx = x - p.x - fx * k * 1.05, dz = z - p.z - fz * k * 1.05, reach = r + 0.85, d2 = dx * dx + dz * dz;
          if (d2 >= reach * reach) continue;
          const d = Math.sqrt(d2) || 1e-6, dep = reach - d;
          if (dep > depth && dep < 1.1) { depth = dep; nx = dx / d; nz = dz / d; kind = 'car'; }
        }
      }
      if (!c && depth <= 0) return null;
      out.nx = nx; out.nz = nz; out.depth = depth; out.type = kind;
      return out;
    },
  };
  let vehicle = createVehicle({ spec: carSpec('hayate'), world: physWorld, tune: carTune('hayate') }), st = vehicle.state;
  const heading = () => { const [x, y, z, w] = st.quat; return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); };
  const cams = createCameras({ heightAt: layout.heightAt, collideCamera: world.collideCamera });
  const g = { mode: 'menu', kind: null, screen: 'loading', paused: false, race: null, drift: createDrift(), countdown: null, cond: 'sun', lights: true, fade: 0, photo: null, time: 0, exposure: 1 };
  const input = createInput(canvas, onKey);
  const home = world.home; // where the car waits in the menu
  const found = new Set(store.get('lanterns') || []);
  const bests = () => store.get('bests') || {};
  const settings = () => ui.settings;

  const remotes = new Map();
  const onLevel = engine.onLevel; engine.onLevel = q => { onLevel?.(q); for (const r of remotes.values()) r.car.setDetail?.(q.name); };
  const raceState = { route: '', sent: 0, accepted: [], declined: [], timer: 0, invite: null, board: null, rematch: null };
  let multiStatus = {}, sendT = 0, rankT = 0, raceStarting = false;
  const refreshInfo = () => ui.setInfo({ multi: { ...multiStatus, race: { route: raceState.route, sent: raceState.sent, accepted: raceState.accepted, declined: raceState.declined } } });
  const multi = createMulti({
    onPose: (id, p) => {
      let r = remotes.get(id);
      if (!r) {
        const peer = multi.peers.find(q => q.id === id);
        r = { car: createGhost(engine, carSet, peer?.color || '#b32c17'), target: { x: p[0], z: p[1], heading: p[2] }, at: g.time };
        remotes.set(id, r);
      }
      r.target.x = p[0]; r.target.z = p[1]; r.target.heading = p[2]; r.at = g.time;
    },
    onLeave: id => { const r = remotes.get(id); if (r) { engine.removeMesh(r.car.root, true); remotes.delete(id); } },
    onInvite: m => {
      if (!multi.self || m.from === multi.self.id) return;
      const R = layout.routes.find(r => r.id === m.route) || layout.routes[0];
      raceState.invite = { id: m.from, name: m.name, route: m.route, w: m.w };
      ui.setInfo({ invite: { id: m.from, from: m.name, route: R?.name || 'a race' } });
    },
    onAnswer: m => {
      const list = m.ok ? raceState.accepted : raceState.declined;
      if (!list.some(x => x.id === m.from)) list.push({ id: m.from, name: m.name });
      ui.toast(m.ok ? `${m.name} accepted` : `${m.name} declined`);
      refreshInfo();
    },
    onRace: m => {
      if (raceStarting || !multi.active) return;
      const R = layout.routes.find(r => r.id === m.route) || layout.routes[0];
      ui.toast(`Race: ${R.name}`);
      raceState.invite = null; raceState.sent = 0; raceState.timer = 0;
      ui.setInfo({ invite: null }); refreshInfo();
      enterRace(R, m.w, m.at, m.ids);
    },
    onFinish: m => {
      if (!g.multiRace || m.at !== g.raceAt || m.route !== g.race?.route?.id) return;
      recordFinish({ id: m.id || m.from, name: m.from, time: m.time });
    },
    onStatus: s => {
      multiStatus = s;
      if (raceState.board) {
        for (const p of s.peers) if (!raceState.board.has(p.id)) raceState.board.set(p.id, { id: p.id, name: p.name, time: null });
        ui.setInfo({ standings: standings() });
      }
      ui.setInfo({ multi: { ...s, race: { route: raceState.route, sent: raceState.sent, accepted: raceState.accepted, declined: raceState.declined } }, online: s.state === 'online' ? multi.count : 0 });
      if (s.state === 'error') ui.toast(s.error);
    },
  });

  function place(p, speed = 0) { vehicle.reset(p.x, p.z, p.heading, speed); vehicle.clearTrail(); cams.snap(); engine.post.reset = true; engine.probe.warm = 0; engine.shadows.force = true; car.update(st); }

  // Staggered two-by-two grid behind the start line, shared by all clients in a race.
  function gridPose(R, idx) {
    const L = R.line, back = 7 + Math.floor(idx / 2) * 7, side = (idx % 2 ? 1 : -1) * 1.55;
    const i = (L.n - (Math.round(back / L.step) % L.n)) % L.n;
    return { x: L.x[i] + L.tz[i] * side, z: L.z[i] - L.tx[i] * side, heading: Math.atan2(L.tx[i], L.tz[i]) };
  }

  // short fade to black around hard cuts
  function cut(fn) { return new Promise(r => { g.fadeTo = 0; g.onBlack = async () => { await fn(); engine.post.reset = true; g.fadeTo = 1; r(); }; }); }

  function setConditions(id) {
    g.cond = id; const name = WEATHER_OF[id] || 'bedeckt'; engine.setWeather(name); world.setWeather?.(name); fx?.setWeather(name); wetGrip = id === 'rain' ? 0.86 : id === 'mist' ? 0.96 : 1;
    const dark = id === 'moon'; car.uniforms.uLights.value = 1; car.headPower = { sun: 3, overcast: 4, golden: 4, mist: 13, rain: 12, moon: 26 }[id] ?? 5; car.tailPower = dark ? 0.3 : 1; g.lights = true; world.setNight?.(dark ? 1 : id === 'mist' || id === 'rain' ? 0.35 : 0); refreshLanterns();
  }
  function refreshLanterns() { layout.lanterns.forEach((l, i) => world.props?.setLantern?.(i, found.has(i) ? 1 : 0)); }

  const spot = () => {
    const r = layout.nearestRoad(st.pos[0], st.pos[2]);
    return r?.road?.name || 'Free Drive';
  };

  async function play({ mode, route, conditions, grid = 0 }) {
    await cut(async () => {
      setConditions(conditions || g.cond); ghostCar && (ghostCar.root.visible = false); g.drift.reset(); g.race = null; g.countdown = null; g.raceAt = 0; g.multiRace = false; raceState.board = null; raceState.rematch = null; g.hudOff = false; g.missed = 0; g.kind = mode; g.sections = [];
      if (mode === 'free') { place(world.freeStart || home); }
      else { const R = layout.routes.find(r => r.id === route) || layout.routes[0]; g.race = createRace(R, mode === 'time' ? store.get('ghost:' + R.id) : null); place(grid ? gridPose(R, grid) : R.start); g.countdown = 3.4; world.gates?.show(R); }
      if (mode === 'free') world.gates?.hide();
      cams.set(g.view || 'chase'); g.mode = 'drive'; g.paused = false; ui.showHud(mode, { route }); input.enable(true); g.lastCount = 4; g.rev = 0; g.music('drive');
    });
  }
  g.music = m => audio?.music?.play(m === 'drive' ? (g.cond === 'moon' ? 'night' : 'roam') : m);

  async function enterRace(R, w, at, ids = null) {
    if (raceStarting) return;
    raceStarting = true;
    try {
      const list = (ids || [multi.self?.id, ...multi.peers.map(p => p.id)]).filter(Boolean).sort();
      const grid = Math.max(0, list.indexOf(multi.self?.id));
      await play({ mode: 'time', route: R.id, conditions: w || g.cond, grid });
      g.raceAt = at;
      g.multiRace = true;
      raceState.board = new Map();
      if (multi.self) raceState.board.set(multi.self.id, { id: multi.self.id, name: multi.self.name, time: null });
      for (const p of multi.peers) raceState.board.set(p.id, { id: p.id, name: p.name, time: null });
      ui.setInfo({ standings: null, rank: null });
    } finally { raceStarting = false; }
  }
  function startMultiRace(route, w, ids = null) {
    if (!multi.active) return;
    const R = layout.routes.find(r => r.id === route) || layout.routes[0];
    const at = Date.now() + 4500;
    const list = [...new Set([multi.self?.id, ...(ids || multi.peers.map(p => p.id))])].filter(Boolean).sort();
    multi.race({ route: R.id, w: w || g.cond, at, ids: list }, list);
    raceState.sent = 0; raceState.timer = 0; raceState.invite = null;
    ui.setInfo({ invite: null }); refreshInfo();
    enterRace(R, w, at, list);
  }

  const ordinal = n => ['1st', '2nd', '3rd'][n - 1] || n + 'th';
  function standings() {
    if (!raceState.board) return null;
    const rows = [...raceState.board.values()].sort((a, b) => a.time == null ? 1 : b.time == null ? -1 : a.time - b.time);
    rows.forEach((r, i) => { r.place = r.time == null ? null : i + 1; r.mine = r.id === multi.self?.id; });
    return rows;
  }
  function liveRank() {
    const R = g.race?.route;
    if (!raceState.board || raceState.board.size < 2 || !R || g.countdown !== null) return null;
    const rows = [...raceState.board.values()].map(r => {
      let prog = -1;
      if (r.time == null) {
        if (r.id === multi.self?.id) prog = g.race?.progress || 0;
        else {
          const p = multi.peers.find(q => q.id === r.id)?.pose;
          if (p) prog = R.project(p[0], p[1]).s / R.lengthM;
        }
      }
      return { id: r.id, time: r.time, prog, mine: r.id === multi.self?.id };
    });
    rows.sort((a, b) => a.time != null ? b.time != null ? a.time - b.time : -1 : b.time != null ? 1 : b.prog - a.prog);
    const i = rows.findIndex(r => r.mine);
    return i < 0 ? null : { place: i + 1, of: rows.length };
  }
  function recordFinish(row) {
    if (!raceState.board) return;
    const cur = raceState.board.get(row.id) || { id: row.id, name: row.name, time: null };
    if (cur.time != null && cur.time <= row.time) return;
    cur.name = row.name; cur.time = row.time; raceState.board.set(row.id, cur);
    ui.toast(`${row.name}: ${time(row.time)}`);
    const rows = standings(), mine = rows.find(r => r.mine);
    if (mine?.place != null && rows.length > 1) ui.toast(`${ordinal(mine.place)} of ${rows.length}`, { kind: 'place' });
    ui.setInfo({ standings: rows });
  }

  function finish() {
    const R = g.race.route, all = bests(), old = all[R.id] || {};
    if (g.multiRace) {
      g.multiRace = false;
      multi.finish({ route: R.id, time: g.race.time, at: g.raceAt, id: multi.self?.id });
      raceState.rematch = { route: R.id };
      recordFinish({ id: multi.self?.id, name: multi.self?.name, time: g.race.time });
    }
    const board = standings();
    g.mode = 'result'; input.enable(false); g.resultT = 0; audio.oneShot('finish'); cams.orbit.yaw = Math.atan2(cams.camera.position.x - st.pos[0], cams.camera.position.z - st.pos[2]); Object.assign(cams.orbit, { pitch: 0.16, dist: 6.2, auto: 0.12, shift: -1.1, roll: 0, lift: 0 }); g.camTo = null;
    const medals = world.medals[R.id];
    if (g.kind === 'time') {
      const t = g.race.time, best = old.time ?? null, prev = g.race.best, splits = g.race.splits, S = 4, sections = []; let last = 0;
      for (let i = 0; i < S; i++) { const k = Math.round(((i + 1) * splits.length) / S) - 1, end = splits[k], b0 = i && prev?.splits ? prev.splits[Math.round((i * splits.length) / S) - 1] : 0, b1 = prev?.splits?.[k]; sections.push({ name: ['First sector', 'Second sector', 'Third sector', 'Finish'][i], time: end - last, delta: b1 !== undefined ? end - last - (b1 - b0) : null }); last = end; }
      const medal = medalFor(medals.time, t, 'time'), next = nextGoal(t, medals.time, 'time'); if (medal) setTimeout(() => audio.oneShot('medal'), 1700);
      if (best === null || t < best) { all[R.id] = { ...old, time: t }; store.set('bests', all); store.set('ghost:' + R.id, { time: t, splits, ghost: g.race.ghost }); }
      setTimeout(() => { g.music('result'); ui.setScreen('result', { mode: 'time', route: R.id, name: R.name, time: t, best, medal, sections, next, standings: board }); }, 1400);
    } else {
      g.drift.bank(); const s = { ...g.drift.state }, t = g.race.time, best = old.drift ?? null, medal = medalFor(medals.drift, s.score, 'drift'), next = nextGoal(s.score, medals.drift, 'drift'); if (medal) setTimeout(() => audio.oneShot('medal'), 1700);
      if (best === null || s.score > best) { all[R.id] = { ...old, drift: s.score }; store.set('bests', all); }
      setTimeout(() => { g.music('result'); ui.setScreen('result', { mode: 'drift', route: R.id, name: R.name, score: s.score, best, medal, next, facts: [['Longest drift', `${Math.round(s.longest)} m`], ['Widest angle', `${Math.round(s.maxAngle)}°`], ['Best chain', points(s.best)], ['Time', time(t)]] }); }, 1400);
    }
  }
  const nextGoal = (v, m, mode) => { for (const k of ['bronze', 'silver', 'gold']) if (mode === 'time' ? v > m[k] : v < m[k]) return { medal: k, value: m[k] }; return null; };

  function pause() { if (g.mode !== 'drive' || g.paused) return; g.paused = true; engine.post.reset = true; input.enable(false); ui.setScreen('pause', { mode: g.kind, name: g.race ? g.race.route.name : spot() }); }
  function resume() { g.paused = false; g.hudOff = false; g.photo = null; engine.post.settings.dof = null; engine.post.settings.exposure = 1; cams.orbit.roll = 0; ui.showHud(g.kind, { route: g.race?.route.id }); input.enable(true); engine.post.reset = true; }
  function resetCar() { const p = g.race ? g.race.resetPose() : nearestPose(); place(p); ui.toast('Back on the lane', { icon: 'reset' }); }
  function nearestPose() {
    let r = layout.nearestRoad(st.pos[0], st.pos[2]), i = 0, R = r?.road;
    if (!R) { // far from the outer lane grid: find the closest sample on any road instead of jumping home
      let bd = Infinity;
      for (const road of layout.roads) for (let k = 0; k < road.n; k += 2) {
        const d = (road.x[k] - st.pos[0]) ** 2 + (road.z[k] - st.pos[2]) ** 2;
        if (d < bd) { bd = d; R = road; i = k; }
      }
    } else i = Math.max(0, Math.min(R.n - 1, Math.round(r.s / R.step)));
    if (!R) return home;
    const h = Math.atan2(R.tx[i], R.tz[i]), a = Math.abs(Math.atan2(Math.sin(h - heading()), Math.cos(h - heading())));
    return { x: R.x[i], z: R.z[i], heading: a > Math.PI / 2 ? h + Math.PI : h };
  }

  function toMenu(to = 'menu') { return cut(async () => { g.mode = 'menu'; g.countdown = null; g.raceAt = 0; g.multiRace = false; g.rev = 0; g.race = null; g.kind = null; g.photo = null; g.paused = false; raceState.timer = 0; raceState.invite = null; raceState.rematch = null; ui.setInfo({ invite: null, standings: null, rank: null }); for (const r of remotes.values()) r.car.root.visible = false; world.gates?.hide(); ghostCar && (ghostCar.root.visible = false); engine.post.settings.dof = null; engine.post.settings.exposure = 1; atHome(to); input.enable(false); audio.oneShot('uiBack'); g.music('menu'); }); }
  const CAMS = { title: { yaw: 1.30, pitch: 0.44, dist: 9.4, fov: 42, shift: 0.1, auto: 0.006 }, menu: { yaw: 0.72, pitch: 0.075, dist: 5.6, fov: 44, shift: -1.15, auto: 0.02 }, garage: { yaw: 0.95, pitch: 0.12, dist: 5.4, fov: 42, shift: -0.95, auto: 0.09 }, routes: { yaw: 2.3, pitch: 0.16, dist: 7.4, fov: 44, shift: -1.2, auto: 0.02 }, conditions: { yaw: 2.75, pitch: 0.12, dist: 7.8, fov: 48, shift: -1.0, auto: 0.02 }, settings: { yaw: 0.72, pitch: 0.075, dist: 5.6, fov: 44, shift: -1.15, auto: 0.02 } };
  function menuCam(name, smooth = false) { const c = CAMS[name]; if (!c) return; if (smooth) g.camTo = { ...c }; else { Object.assign(cams.orbit, c); g.camTo = null; } }

  /** The title shows the car on the wooden bridge with the waterfall behind it, the menu shows it at the start of the Cedar Lane. */
  function onBridge() { const { road: R, s } = layout.nearestRoad(-331, 6), i = Math.max(0, Math.min(R.n - 1, Math.round(s / R.step))); place({ x: R.x[i], z: R.z[i], heading: Math.atan2(R.tx[i], R.tz[i]) }); menuCam('title'); g.bridge = true; }
  function atHome(cam) { place(home); menuCam(cam); g.bridge = false; }

  function onKey(name) {
    if (name === 'pause') return pause();
    if (g.mode !== 'drive' || g.paused) return;
    if (name === 'camera') { g.view = cams.next(); engine.post.reset = true; audio.oneShot('uiMove'); }
    if (name === 'reset') resetCar();
    if (name === 'lights') { g.lights = !g.lights; car.uniforms.uLights.value = g.lights ? 1 : 0; }
    if (name === 'photo') openPhoto();
    if (name === 'hud') { g.hudOff = !g.hudOff; ui.showHud(g.hudOff ? null : g.kind, { route: g.race?.route.id }); }
  }
  function openPhoto() {
    g.paused = true; g.camTo = null; input.enable(false, true); const p = cams.camera.position, dx = p.x - st.pos[0], dy = p.y - st.pos[1] - 0.62, dz = p.z - st.pos[2]; Object.assign(cams.orbit, { yaw: Math.atan2(dx, dz), dist: Math.max(2.6, Math.hypot(dx, dy, dz)), pitch: Math.atan2(dy, Math.hypot(dx, dz)), fov: 45, shift: 0, auto: 0, roll: 0, vYaw: 0, vPitch: 0 });
    g.photo = { fov: 45, focus: +cams.orbit.dist.toFixed(1), aperture: 2.8, exposure: 0, tilt: 0 }; applyPhoto(); ui.setScreen('photo', { ...g.photo });
  }
  function applyPhoto() { const p = g.photo; if (!p) return; cams.orbit.fov = p.fov; cams.orbit.roll = p.tilt * Math.PI / 180; const S = engine.post.settings; S.dof = { focus: p.focus, aperture: 2.2 / Math.max(p.aperture, 1) }; S.exposure = Math.pow(2, p.exposure); }
  async function savePhoto() { audio.oneShot('shutter'); g.saveNext = true; }

  async function copyInvite() {
    const code = multi.room; if (!code) return;
    const http = /^https?:/.test(location.protocol), text = http ? `${location.origin}${location.pathname}?room=${code}` : code;
    try { await navigator.clipboard.writeText(text); ui.toast(http ? 'Invite link copied' : 'Room code copied'); } catch { ui.toast(code); }
  }

  function onAction(name, p = {}) {
    if (name === 'start') { audio.resume?.(); g.music('menu'); g.want = 'menu'; cut(() => atHome(g.want)); }
    else if (name === 'screen') { if (g.mode === 'menu') { g.want = p.name; if (p.name === 'title') cut(onBridge); else if (!g.bridge) menuCam(p.name, true); } else if (p.name === 'garage') menuCam('garage'); }
    else if (name === 'play') play(p); else if (name === 'pause') pause(); else if (name === 'resume') resume();
    else if (name === 'restart') { if (raceState.rematch && multi.active) startMultiRace(raceState.rematch.route, g.cond); else play({ mode: g.kind, route: g.race?.route.id, conditions: g.cond }); }
    else if (name === 'reset') { resume(); resetCar(); }
    else if (name === 'quit') toMenu(p.to); else if (name === 'settings') applySettings();
    else if (name === 'garage') applyGarage(p); else if (name === 'conditions') { if (g.cond !== p.id) setConditions(p.id); }
    else if (name === 'multiDrop') { if (!multi.active || multi.room !== 'WORLD') multi.join('WORLD'); play({ mode: 'free' }); }
    else if (name === 'multiJoin') { multi.join(p.code); play({ mode: 'free' }); }
    else if (name === 'multiLeave') multi.close();
    else if (name === 'multiCopy') copyInvite();
    else if (name === 'multiPanel') { if (g.mode === 'drive') { pause(); ui.setScreen('multi', { from: 'pause' }); } else ui.setScreen('multi'); }
    else if (name === 'multiInvite') {
      if (!multi.active || !multi.peers.length) return ui.toast('No other drivers online');
      raceState.route = p.route; raceState.sent = 1; raceState.timer = 6; raceState.accepted = []; raceState.declined = [];
      multi.invite(null, { route: p.route, name: multi.self?.name, w: g.cond });
      ui.toast('Race invite sent'); refreshInfo();
    }
    else if (name === 'multiStart') startMultiRace(p.route, g.cond);
    else if (name === 'multiAccept') { multi.answer(p.id, true); raceState.invite = null; ui.setInfo({ invite: null }); ui.toast('Accepted — waiting at the start'); }
    else if (name === 'multiDecline') { multi.answer(p.id, false); raceState.invite = null; ui.setInfo({ invite: null }); ui.toast('Declined'); }
    else if (name === 'photo') { if (p.open === true) openPhoto(); else if (p.open === false) { g.photo = null; Object.assign(cams.orbit, { roll: 0, fov: 44 }); engine.post.settings.dof = null; engine.post.settings.exposure = 1; ui.setScreen('pause', { mode: g.kind, name: g.race ? g.race.route.name : spot() }); } else if (p.photo) { Object.assign(g.photo, p.photo); applyPhoto(); } }
    else if (name === 'photoSave') savePhoto(); else if (name === 'camera') onKey('camera');
    else if (name === 'sound') audio.oneShot(p.name);
    else if (name === 'touch') { Object.assign(input.touch, p, { active: true }); }
  }
  function applyAids() {
    const help = { off: 0, none: 0, light: 0.75, strong: 1, full: 1 }[settings().steerHelp] ?? 0.75;
    Object.assign(vehicle.aids, help ? { countersteer: help, stability: 0.5 + help * 0.5, traction: 1 } : { countersteer: 0.25, stability: 0.25, traction: 0.9 }); // "Off" keeps a rest of help, without any the car cannot be held with keys
  }
  function applySettings() {
    const s = settings(); audio.setMix({ engine: s.volumeEngine / 100, world: s.volumeForest / 100, music: s.volumeMusic / 100, ui: 0.8 }); quality.apply(s); cams.distanceScale = { near: 0.88, mid: 1, far: 1.22 }[s.cameraDistance] ?? 1; g.shake = s.cameraShake / 50;
    engine.post.userBlur = (s.motionBlur / 100) * 0.48; engine.post.settings.motionBlur = engine.quality.mb === false ? 0 : engine.post.userBlur; applyAids();
  }
  function applyGarage(p) {
    const id = CARS.some(x => x.id === p.car) ? p.car : (carSet?.id || 'hayate');
    const style = p.rimStyle || carSet?.rimStyle || 'kazakiri';
    const swapped = (p.car && id !== carSet?.id) || (p.rimStyle && style !== carSet?.rimStyle);
    if (swapped) {
      const pos = { x: st.pos[0], z: st.pos[2], heading: heading() }, speed = 0, resetVehicle = id !== carSet?.id;
      engine.removeMesh(car.root);
      carSet = buildCarSet(id, style);
      car = createCar(engine, carSet);
      car.setDetail(engine.quality.name);
      if (fx?.setCar) fx.setCar(car.root);
      if (ghostCar?.root) { engine.removeMesh(ghostCar.root); ghostCar = createGhost(engine, carSet); }
      for (const [rid, r] of remotes) {
        const color = multi.peers.find(q => q.id === rid)?.color || '#b32c17';
        engine.removeMesh(r.car.root, true);
        r.car = createGhost(engine, carSet, color);
        r.car.move(r.target, layout, 1);
      }
      if (resetVehicle) {
        vehicle = createVehicle({ spec: carSpec(id), world: physWorld, tune: carTune(id) }); st = vehicle.state;
        hud.redline = carTune(id).engine.redline; hud.rpmMax = hud.redline + 500;
        applyAids();
      }
      if (typeof window !== 'undefined') { window.__car = car; window.__ghostCar = ghostCar; }
      place(pos, speed);
      g.lastCount = 4;
    }
    const a = PAINTS.find(x => x.id === p.paint) || PAINTS[0], r = RIMS.find(x => x.id === p.rim) || RIMS[0];
    car.setPaint(a); car.setRim(r.srgb); car.setRimStyle(style); engine.post.reset = false;
  }

  // places and lanterns
  let zone = '', zoneT = 0;
  function explore(dt) {
    zoneT -= dt; if (zoneT <= 0) { zoneT = 0.5; const name = world.placeName?.(st.pos[0], st.pos[2]); if (name && name !== zone) { zone = name; if (g.kind === 'free') ui.toast(name, { kind: 'place' }); } }
    layout.lanterns.forEach((l, i) => { if (found.has(i)) return; const d = Math.hypot(l.x - st.pos[0], l.z - st.pos[2]); if (d < 7.5) { found.add(i); store.set('lanterns', [...found]); g.lit = { i, t: 0 }; ui.setLantern?.(i); audio.oneShot('lantern'); ui.toast(found.size >= layout.lanterns.length ? 'Every lantern is lit' : tr('Lantern found, {0} of {1}', found.size, layout.lanterns.length), { icon: 'lantern' }); } });
    if (g.lit) { g.lit.t += dt; world.props?.setLantern?.(g.lit.i, Math.min(1, g.lit.t / 1.6)); if (g.lit.t > 1.6) g.lit = null; }
  }

  const hud = { speed: 0, rpm: 0, rpmMax: 9000, redline: 8500, gear: 1, x: 0, z: 0, heading: 0, time: 0, delta: null, progress: 0, checkpoint: 0, countdown: null, wrongWay: false, dots: [], drift: { score: 0, chain: 0, multiplier: 1, hold: 0 } };
  const snd = { rpm: 900, throttle: 0, gear: 1, speed: 0, wheels: st.wheels, impact: 0, airborne: false, cameraMode: 'chase', forest: 1, rain: 0, wind: 0.4, paused: false }; const gp = { x: 0, z: 0, heading: 0 };
  let wasGear = 1; g.fade = 0; g.fadeTo = 1;

  function frame(dt) {
    dt = Math.min(dt, 0.1); g.time += dt; const inp = input.poll(dt); inp.autoGears = settings().gears !== 'manual' || input.device === 'touch';
    const driving = g.mode === 'drive' && !g.paused;
    if (raceState.timer > 0 && multi.active && (raceState.timer -= dt) <= 0) {
      raceState.timer = 0;
      if (raceState.accepted.length) startMultiRace(raceState.route, g.cond, raceState.accepted.map(x => x.id));
      else { raceState.sent = 0; ui.toast('No one accepted'); refreshInfo(); }
    }
    carBodies.length = 0;
    for (const r of remotes.values()) if (g.time - r.at < 3) carBodies.push(r.target);
    if (driving || g.mode === 'result') {
      if (g.raceAt && g.countdown !== null) g.countdown = Math.max(0, (g.raceAt - Date.now()) / 1000);
      if (g.countdown !== null) { if (!g.raceAt) g.countdown -= dt; const c = Math.ceil(g.countdown); if (c !== g.lastCount) { g.lastCount = c; audio.oneShot(c > 0 ? 'countdown' : 'go'); } g.rev += (inp.throttle - g.rev) * Math.min(1, dt * 6); inp.throttle = 0; inp.brake = 0; inp.handbrake = 1; inp.steer = 0; if (g.countdown <= 0) { g.countdown = null; g.race.start(); } }
      if (g.mode === 'result') { inp.throttle = 0; inp.brake = 0.7; inp.steer = 0; inp.handbrake = Math.abs(st.speed) < 2 ? 1 : 0; }
      vehicle.step(dt, inp); const v = st;
      if (st.impact > 1.2) { cams.addShake(Math.min(1, st.impact * 0.09) * g.shake); input.rumble(st.impact * 0.12, st.impact * 0.08, 140); }
      if (vehicle.isStuck && driving && (g.stuckT = (g.stuckT || 0) + dt) > 2.5) { g.stuckT = 0; resetCar(); } else if (!vehicle.isStuck) g.stuckT = 0;
      if (st.gear !== wasGear) { if (st.gear > 0 && wasGear > 0) audio.oneShot('shift'); wasGear = st.gear; }
      if (driving && g.race && g.countdown === null) { const ev = g.race.update(dt, v.pos[0], v.pos[2], heading(), v.speed); if (ev === 'checkpoint') { audio.oneShot('checkpoint'); world.gates?.next(g.race.next); } if (ev === 'finish') finish(); else if (g.race.missed && g.race.off < 8 && g.missed !== g.race.next) { g.missed = g.race.next; ui.toast(input.device === 'keyboard' ? 'Gate missed. R puts you in front of it.' : 'Gate missed. Reset puts you in front of it.', { icon: 'reset' }); } }
      if (driving && g.kind === 'drift' && g.countdown === null) { if (g.drift.update(dt, st) === 'lost') audio.oneShot('impact'); } else if (driving && g.kind === 'free') g.drift.update(dt, st);
      if (driving) explore(dt);
    } else if (g.mode === 'menu') { vehicle.step(dt, { throttle: 0, brake: 1, steer: 0, handbrake: 1, gearUp: false, gearDown: false, autoGears: true }); }
    const target = inp.brake > 0.05 && driving ? 1 : 0; car.uniforms.uBrake.value += (target - car.uniforms.uBrake.value) * Math.min(1, dt * 18); if (driving) car.uniforms.uDirt.value = Math.max(0.12, Math.min(1, car.uniforms.uDirt.value + dt * (g.cond === 'rain' ? -0.012 : 0.0016) * Math.min(1, Math.abs(st.speed) / 12)));
    car.update(st);
    if ((sendT -= dt) <= 0 && multi.active) { sendT = 0.08; multi.pose([st.pos[0], st.pos[2], heading(), st.speed]); }
    if ((rankT -= dt) <= 0 && driving && (g.multiRace || raceState.board)) { rankT = 0.5; ui.setInfo({ rank: liveRank() }); }
    for (const r of remotes.values()) { const near = Math.hypot(r.target.x - st.pos[0], r.target.z - st.pos[2]) < 160; const seen = g.mode === 'drive' && g.time - r.at < 4 && near; r.car.root.visible = seen; if (seen) r.car.move(r.target, layout, dt); }
    if (ghostCar) { const gh = g.race?.best?.ghost, on = driving && g.kind === 'time' && gh && g.countdown === null && ghostPose(gh, g.race.time, gp); ghostCar.root.visible = !!on; if (on) ghostCar.pose(gp, layout, dt); }

    // camera
    const back = driving && input.held('look'); if (back !== g.back) { g.back = back; engine.post.reset = engine.shadows.force = true; }
    if (driving) cams.drive(dt, st, car.root, input.look, input.held('look'));
    else { if (g.camTo) { const o = cams.orbit, k = 1 - Math.exp(-2.6 * dt); let dy = g.camTo.yaw - o.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); o.yaw += dy * k; for (const n of ['pitch', 'dist', 'fov', 'shift']) o[n] += (g.camTo[n] - (o[n] || 0)) * k; o.auto = g.camTo.auto; if (Math.abs(dy) < 0.01) g.camTo = null; } cams.show(dt, car.root, input.look); if (g.photo) cams.orbit.fov = g.photo.fov; }
    car.driver.visible = !(driving && cams.state.view === 'cockpit');

    fx?.update(g.paused ? 0 : dt, cams.camera, st); world.update(cams.camera, dt, g.time, st);
    const rpm = g.countdown === null ? st.rpm : 950 + g.rev * 6900; snd.rpm = rpm; snd.throttle = g.countdown === null ? st.throttle : g.rev; snd.gear = st.gear; snd.speed = Math.abs(st.speed); snd.impact = st.impact; snd.airborne = st.airborne; snd.cameraMode = !driving ? 'cinematic' : cams.state.view === 'cockpit' || cams.state.view === 'bonnet' ? 'cockpit' : 'chase'; snd.condition = g.cond; snd.impactKind = st.impactKind; { const w = world.creekNear(st.pos[0], st.pos[2]), m = cams.camera.matrixWorld.elements; snd.water = w.near; const dx = w.x - m[12], dz = w.z - m[14]; snd.waterPan = (dx * m[0] + dz * m[2]) / Math.max(4, Math.hypot(dx, dz)); } snd.rain = g.cond === 'rain' ? 1 : 0; snd.wind = G.uWind.value.z; snd.paused = g.paused; snd.forest = world.forestAt?.(st.pos[0], st.pos[2]) ?? 0.8; audio.update(dt, snd);
    if (g.mode === 'drive' && !g.paused) {
      hud.dots.length = 0;
      if (multi.active) for (const p of multi.peers) if (p.pose) hud.dots.push({ x: -p.pose[0], y: -p.pose[1], color: p.color });
      hud.speed = Math.abs(st.speed); hud.rpm = rpm; hud.gear = g.countdown === null ? st.gear : 1; hud.x = st.pos[0]; hud.z = st.pos[2]; hud.heading = heading(); const r = g.race; hud.time = r ? r.time : 0; hud.delta = r ? r.delta : null; hud.progress = r ? r.progress : 0; hud.checkpoint = r ? r.next : 0; hud.countdown = g.countdown === null ? null : Math.max(0, Math.ceil(g.countdown)); hud.wrongWay = r ? r.wrongWay : false; const d = g.drift.state; hud.drift.score = d.score; hud.drift.chain = d.chain; hud.drift.multiplier = d.multiplier; hud.drift.hold = d.hold; ui.update(hud);
    }
    // fades run on real time
    g.fade += Math.sign(g.fadeTo - g.fade) * Math.min(Math.abs(g.fadeTo - g.fade), dt * 3.4); engine.post.final.u.uFade.value = g.fade * g.fade * (3 - 2 * g.fade); if (g.fade <= 0 && g.onBlack) { const f = g.onBlack; g.onBlack = null; f(); }
    const p = car.root.position; engine.sight(p.x, p.y + 0.75, p.z, (g.mode === 'menu' && g.bridge) || (g.mode === 'drive' && !g.photo && (cams.state.view === 'cockpit' || cams.state.view === 'bonnet')) ? 0 : 1);
    engine.render(cams.camera, g.paused && !g.photo ? 1e-4 : dt);
    if (g.saveNext) { g.saveNext = false; try { canvas.toBlob(b => { if (!b) return ui.toast('Saving did not work'); savePicture(b).then(() => ui.toast('Picture saved', { icon: 'camera' }), () => ui.toast('Saving did not work')); }, 'image/png'); } catch { ui.toast('Saving did not work'); } }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  onBridge();
  return { frame, onAction, get vehicle() { return vehicle; }, cams, input, state: g, play, toMenu, setConditions, applySettings, applyGarage, place, found, multi };
}

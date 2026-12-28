// Start: interface first, then world building with real progress, then the loop.
import { Engine } from './core/engine.js';
import { createUI } from './ui/index.js';
import { createWorld } from './world/world.js';
import { createFx, buildCarSet, createAudio } from './world/parts.js';
import { createCar } from './assets/car/index.js';
import { createGhost } from './assets/car/ghost.js';
import { createGame } from './game/game.js';
import { createQuality, guessLevel } from './game/quality.js';
import { store } from './game/store.js';

const canvas = document.getElementById('view'), root = document.getElementById('ui'), params = new URLSearchParams(location.search);
let game = null; const early = [];
// How often the graphics card dropped this page. Reading the storage can fail when the browser blocks it.
const losses = n => { try { if (n !== undefined) sessionStorage.setItem('lost', n); return +sessionStorage.getItem('lost') || 0; } catch { return n || 0; } };
const step = (p, label) => { if (window.__lost) return; performance.mark(label); ui.setProgress(p, label); }; // marks show in the profiler where the start spends its time
const ui = createUI(root, { store, onAction: (n, p) => (game ? game.onAction(n, p) : early.push([n, p])) });
ui.setScreen('loading', { progress: 0, label: 'Here we go' });

async function boot() {
  const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) { ui.setProgress(0, 'This browser has no WebGL 2. Please use Chrome, Edge or Firefox.'); return; }
  const level = params.get('q') || (losses() > 1 ? 'low' : ui.settings.quality !== 'auto' ? ui.settings.quality : guessLevel(probe)); probe.getExtension('WEBGL_lose_context')?.loseContext();
  const engine = new Engine(canvas, { quality: level }), quality = createQuality(engine, canvas); quality.resize(); addEventListener('resize', () => quality.resize());
  const world = await createWorld(engine, (p, l) => step(p * 0.86, l));
  step(0.88, 'The car'); await new Promise(r => setTimeout(r, 0));
  const garage0 = { paint: 'indigo', rim: 'bronze', car: 'hayate', rimStyle: 'kazakiri', ...(store.get('garage') || {}) };
  const set = buildCarSet(garage0.car), car = createCar(engine, set), ghostCar = createGhost(engine, set), audio = createAudio(), fx = createFx(engine, world.layout); fx.setCar(car.root);
  {
    const m = world.terrain.uniforms.uMaskTex.value.image.data, B = 2048 * 2048 * 4;
    fx.map.refresh({ x0: -1024, z0: -1024, size: 2048, roadmap: m.subarray(0, B), groundmap: m.subarray(B), extra: world.terrain.uniforms.uExtraTex.value.image.data, height: world.terrain.ground.data });
    world.stream.setMapRefresh(fx.map.refresh);
  }
  const onLevel = engine.onLevel; engine.onLevel = q => { onLevel?.(q); window.__car?.setDetail(q.name); }; car.setDetail(engine.quality.name);
  const L = world.layout, found = new Set(store.get('lanterns') || []);
  ui.setMap({ size: L.size, roads: L.roads.map(r => ({ id: r.id, width: 6, closed: false, points: Array.from({ length: Math.ceil(r.n / 4) + 1 }, (_, i) => { const k = Math.min(r.n - 1, i * 4); return [r.x[k], r.z[k]]; }) })),
    routes: L.routes.map(r => ({ id: r.id, name: r.name, text: ROUTE_TEXT[r.id], length: r.lengthM, closed: true, climb: r.climb, points: Array.from({ length: Math.floor(r.line.x.length / 4) }, (_, i) => [r.line.x[i * 4], r.line.y ? r.line.y[i * 4] : 0, r.line.z[i * 4]]), checkpoints: r.checkpoints, medals: world.medals[r.id].time, driftMedals: world.medals[r.id].drift })),
    lanterns: L.lanterns.map((l, i) => ({ id: i, x: l.x, z: l.z, found: found.has(i), hint: l.hint })) });
  game = createGame({ engine, world, car, ghostCar, audio, ui, fx, canvas, quality, set }); window.__game = game; window.__engine = engine; window.__world = world; window.__car = car; window.__fx = fx;
  game.applyGarage(store.get('garage') || {}); if (losses() > 1) ui.settings.quality = 'auto'; game.applySettings(); if (losses() > 1) { quality.set('minimal'); quality.top = 0; } game.setConditions(store.get('conditions') || 'sun');
  step(0.90, 'Light and colour'); window.__programs = await engine.warm(k => window.__lost || ui.setProgress(0.90 + 0.07 * k, 'Light and colour'));
  step(0.97, 'The last leaves'); for (let i = 0; i < 3; i++) { game.frame(1 / 60); await new Promise(r => setTimeout(r, 0)); }
  step(1, 'Ready'); let last = performance.now(), label = '', busy = 0, acc = 0, refresh = 60, samples = [];
  const detect = now => { samples.push(now); if (samples.length > 90) samples.shift(); if (samples.length > 10) { const span = (samples[samples.length - 1] - samples[0]) / (samples.length - 1); const hz = Math.round(1000 / span / 5) * 5; if (hz >= 30 && hz <= 360) refresh = hz; } };
  const capHz = () => { const v = ui.settings.frameRate || 'monitor'; if (v === 'uncapped') return 0; if (v === 'monitor') return refresh; const n = +v; return n > 0 ? n : refresh; };
  const loop = now => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000)); last = now; detect(now);
    if (window.__manual) { acc = 0; return; }
    const hz = capHz();
    let step = dt;
    if (hz > 0) {
      acc += dt;
      const budget = 1 / hz;
      if (acc < budget - 0.001) return;
      step = Math.min(acc, 0.1);
      acc = Math.max(0, acc - step);
    } else acc = 0;
    quality.tick(step, busy, game.state.mode === 'menu'); game.frame(step); busy = performance.now() - now;
    if (quality.label !== label) ui.setInfo({ autoQuality: label = quality.label });
  };
  requestAnimationFrame(loop); await new Promise(r => setTimeout(r, 350));
  if (window.__lost) return; if (!params.has('play')) ui.setScreen('title'); for (const [n, p] of early) game.onAction(n, p); game.state.mode = 'menu'; engine.timing = true;
  if (params.has('play')) await game.play({ mode: params.get('play') || 'free', route: params.get('route'), conditions: params.get('w') || 'sun' });
  if (params.has('room')) game.onAction('multiJoin', { code: params.get('room') });
  window.__ready = true; setTimeout(() => losses(0), 600000); // ten good minutes forgive old losses
}
const ROUTE_TEXT = {
  waldrunde: 'Fast bends through maples and cedars, then down to the creek and through the ford.',
  schreinpfad: 'Up to the shrine, through the red gates and back into the valley in tight hairpins.',
  bergkamm: 'A long climb, an old road on the ridge and a crest that lifts all four wheels.',
  dorfschleife: 'A short loop through open meadows and the little hamlet.',
  steinbach: 'From the fork up to the bare quarry, then down along the creek and through the ford.',
  wiesenwald: 'Cedar woods, the creek and the ford, then out into the sunlit meadows.',
  steinrunde: 'A quick run through the stony quarry and back along the maple lane.',
  grosseRunde: 'All the way out to the North Pass, around the outer ring and back through the eastern woods.',
  nordrunde: 'High northern roads, the long descent from the pass and the climb out of the quarry.',
  ostrunde: 'Across the East Link, down the East Descent and home through the sunlit valley.',
  weiteRunde: 'Out through the western woods, across the South Valley and back over the meadows.',
};
// The graphics card can drop a page when it is overloaded. Then the game starts again by itself, one quality level lower after the second time.
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault(); if (window.__lost) return; window.__lost = true; const n = losses() + 1; losses(n);
  const text = n > 3 ? 'The graphics card keeps dropping out. Please close other programs and reload the page.' : 'The graphics card dropped out for a moment. The game is starting again.'; ui.setScreen('loading', { progress: 0, label: text }); ui.setProgress(0, text);
  if (n <= 3) setTimeout(() => location.reload(), 1500);
});
boot().catch(e => { console.error(e); window.__error = String(e.stack || e); ui.setProgress(0, 'Something went wrong at the start. Please reload the page.'); });

// The finished car: body from a selected variant, wheels/cabin/driver from fittings, and its own handling.
import { buildBody as bodyA } from './a/build.js';
import { buildBody as bodyB } from './b/build.js';
import { buildBody as bodyC } from './c/build.js';
import { buildBody as bodyD } from './d/build.js';
import { buildBody as bodyE } from './e/build.js';
import { buildBody as bodyF } from './f/build.js';
import { buildWheels, buildInterior, buildDriver, buildSteeringWheel } from './fittings/build.js';
import { CAR } from './spec.js';
import { TUNE } from '../../game/vehicle/params.js';

const DEG = Math.PI / 180;
export const CARS = [
  { id: 'hayate', name: 'Hayate V12', body: bodyB, spec: {}, tune: {} },
  { id: 'kaze', name: 'Kaze R8', body: bodyA,
    spec: { mass: 1380, frontWeight: 0.46, cgHeight: 0.40 },
    tune: {
      body: { inertia: [1900, 2070, 540] },
      suspension: { spring: [26e3, 30e3], antiRoll: [13e3, 7e3] },
      tyre: { mu: 1.04, muRear: 1.10 },
      engine: { curve: [[0, 155], [1000, 290], [2000, 385], [3000, 450], [4000, 495], [5000, 535], [6000, 565], [7000, 580], [8000, 570], [8800, 540], [9600, 420]], redline: 9000 },
      steering: { lowSpeedAngle: 34 * DEG, keyRate: [8.5, 5.4] },
    } },
  { id: 'akari', name: 'Akari GT', body: bodyC,
    spec: { mass: 1420, frontWeight: 0.47, cgHeight: 0.41 },
    tune: {
      body: { dragArea: 0.90, downforceArea: 1.15 },
      suspension: { spring: [22.5e3, 27e3], antiRoll: [10e3, 6e3] },
      tyre: { muRear: 1.12 },
      engine: { curve: [[0, 170], [1000, 320], [2000, 425], [3000, 500], [4000, 560], [5000, 610], [6000, 638], [7000, 635], [7800, 615], [8600, 585], [9300, 460]], redline: 8700 },
    } },
  { id: 'hikari', name: 'Hikari S', body: bodyD,
    spec: { mass: 1290, frontWeight: 0.47, cgHeight: 0.37 },
    tune: {
      body: { inertia: [1780, 1950, 500], dragArea: 0.74, downforceArea: 1.30, downforceFront: 0.46 },
      suspension: { spring: [27e3, 31e3], antiRoll: [14e3, 8e3] },
      tyre: { mu: 1.08, muRear: 1.12 },
      engine: { curve: [[0, 140], [1000, 275], [2000, 365], [3000, 430], [4000, 485], [5000, 530], [6000, 570], [7000, 600], [8000, 615], [9000, 600], [9800, 470]], redline: 9400 },
      gearbox: { final: 4.25 },
      steering: { lowSpeedAngle: 33 * DEG, keyRate: [8.8, 5.6] },
    } },
  { id: 'momiji', name: 'Momiji R', body: bodyE,
    spec: { mass: 1520, frontWeight: 0.50, cgHeight: 0.45 },
    tune: {
      body: { inertia: [2200, 2400, 660], dragArea: 0.95, downforceArea: 0.85 },
      suspension: { spring: [20e3, 23e3], bump: [2000, 2200], rebound: [3400, 3800], antiRoll: [8e3, 4e3], bumpTravel: 0.125, droopTravel: 0.135 },
      tyre: { mu: 0.96, muRear: 1.02 },
      engine: { curve: [[0, 200], [1000, 370], [2000, 485], [3000, 560], [4000, 610], [5000, 630], [6000, 620], [7000, 585], [7800, 530], [8500, 450], [9000, 350]], redline: 7800 },
      steering: { lowSpeedAngle: 38 * DEG, keyRate: [6.8, 4.3] },
    } },
  { id: 'kumo', name: 'Kumo C', body: bodyF,
    spec: { mass: 1490, frontWeight: 0.49, cgHeight: 0.43 },
    tune: {
      body: { inertia: [2120, 2320, 625], dragArea: 0.80, downforceArea: 1.10 },
      suspension: { spring: [21e3, 25e3], antiRoll: [9e3, 5e3] },
      tyre: { mu: 1.02, muRear: 1.09 },
      engine: { curve: [[0, 180], [1000, 335], [2000, 445], [3000, 520], [4000, 575], [5000, 615], [6000, 640], [7000, 635], [7800, 610], [8600, 560], [9200, 450]], redline: 8400 },
      steering: { lowSpeedAngle: 35 * DEG, keyRate: [7.4, 4.8] },
    } },
];

const merge = (a, b) => { const o = Array.isArray(a) ? [...a] : { ...a }; for (const k in b) o[k] = b[k] && !Array.isArray(b[k]) && typeof b[k] === 'object' ? merge(o[k] || {}, b[k]) : b[k]; return o; };
export const carSpec = id => merge(CAR, (CARS.find(c => c.id === id) || CARS[0]).spec);
export const carTune = id => merge(TUNE, (CARS.find(c => c.id === id) || CARS[0]).tune);

export function buildCarSet(id = 'hayate', rimStyle = 'kazakiri') {
  const car = CARS.find(c => c.id === id) || CARS[0];
  return { id: car.id, name: car.name, body: car.body(), interior: buildInterior(), driver: buildDriver(), steeringWheel: buildSteeringWheel(), wheels: buildWheels(rimStyle), rimStyle };
}
/** For the viewer: everything in its rest position. */
export function buildCar(id = 'hayate', rimStyle = 'kazakiri') {
  const s = buildCarSet(id, rimStyle), [x, y, z] = s.steeringWheel.pivot;
  const steering = s.steeringWheel.parts.map(p => ({ ...p, geometry: p.geometry.clone().translate(x, y, z) }));
  return { parts: [...s.body, ...s.interior, ...s.driver, ...steering], wheels: s.wheels.map(w => ({ position: w.position, parts: [...w.spin, ...w.fixed] })) };
}

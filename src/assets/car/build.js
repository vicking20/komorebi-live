// The finished car: body from a selected variant, wheels/cabin/driver from fittings.
import { buildBody as bodyA } from './a/build.js';
import { buildBody as bodyB } from './b/build.js';
import { buildBody as bodyC } from './c/build.js';
import { buildWheels, buildInterior, buildDriver, buildSteeringWheel } from './fittings/build.js';

export const CARS = [
  { id: 'hayate', name: 'Hayate V12', body: bodyB },
  { id: 'kaze', name: 'Kaze R8', body: bodyA },
  { id: 'akari', name: 'Akari GT', body: bodyC },
];

export function buildCarSet(id = 'hayate') {
  const car = CARS.find(c => c.id === id) || CARS[0];
  return { id: car.id, name: car.name, body: car.body(), interior: buildInterior(), driver: buildDriver(), steeringWheel: buildSteeringWheel(), wheels: buildWheels() };
}
/** For the viewer: everything in its rest position. */
export function buildCar() {
  const s = buildCarSet(), [x, y, z] = s.steeringWheel.pivot;
  const steering = s.steeringWheel.parts.map(p => ({ ...p, geometry: p.geometry.clone().translate(x, y, z) }));
  return { parts: [...s.body, ...s.interior, ...s.driver, ...steering], wheels: s.wheels.map(w => ({ position: w.position, parts: [...w.spin, ...w.fixed] })) };
}

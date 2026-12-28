// Closed-top coupé: the spline body with a glazed greenhouse and a painted roof panel over the cockpit.
import { designBody as base } from '../c/body.js';
import { STYLES } from '../styles.js';

const canopy = (s, t, drop = 0) => {
  const z = 0.68 - 1.73 * s;
  const arch = Math.sin(Math.PI * Math.min(1, Math.max(0, (s + 0.06) / 1.12))) ** 0.55;
  const yBase = 0.80 + 0.07 * Math.sin(Math.PI * s);
  const y = yBase + 0.46 * arch * (1 - 0.76 * t * t) - drop;
  const x = (0.70 - 0.16 * arch) * t + 0.02 * Math.sin(Math.PI * s);
  return [x, y, z];
};

export function designBody() {
  const bag = base(STYLES.f), panel = (mat, s0, s1, t0, t1, nu, nv, drop = 0) =>
    bag.grid(mat, nu, nv, (u, v) => canopy(s0 + (s1 - s0) * u, t0 + (t1 - t0) * v, drop), { mirror: true });
  panel('glass', 0, 0.27, 0, 1, 10, 16);
  panel('paint', 0.27, 0.74, 0, 0.80, 16, 10);
  panel('leatherBlack', 0.27, 0.74, 0, 0.80, 10, 6, 0.018);
  panel('glass', 0.27, 0.74, 0.80, 1, 16, 5);
  panel('glass', 0.74, 1, 0, 1, 10, 16);
  panel('blackPlastic', 0.26, 0.28, 0.78, 1, 1, 4, 0.004);
  panel('blackPlastic', 0.73, 0.75, 0.78, 1, 1, 4, 0.004);
  panel('blackPlastic', 0.27, 0.74, 0.78, 0.82, 14, 1, 0.004);
  return bag;
}

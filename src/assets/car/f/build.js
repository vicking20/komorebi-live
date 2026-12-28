// Car body, variant f (closed coupé). Shaped by styles.js and f/design.js, baked into body.bin by tools/bake-car-f.mjs.
import BODY from './body.bin';
import { decode, toParts } from '../c/pack.js';
import { wheels } from '../c/wheels.js';

export function buildBody() { return toParts(decode(BODY), 'body'); }
export function buildCar() { return { parts: buildBody(), wheels: wheels() }; }

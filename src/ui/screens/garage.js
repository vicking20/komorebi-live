// Garage: car, paint and rim colours. Every step is applied to the live car at once.
import { h } from '../dom.js';
import { t } from '../lang.js';
import { hayate } from '../brand.js';
import { PAINTS, RIMS, RIM_STYLES, CARS } from '../data.js';
import { hints } from '../widgets.js';

export function garage(ctx) {
  const now = ctx.garage();
  const title = h('h1', {}, ''), facts = h('dl.facts');
  function setFacts(car) {
    title.textContent = car.name;
    facts.replaceChildren(...car.specs.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));
  }
  function carShelf() {
    const name = h('b'), line = h('span.line');
    const chips = CARS.map(c => {
      const el = h('button.chip.is-car', { type: 'button', role: 'radio', 'data-f': true, 'data-noh': true, 'data-group': 'car', 'data-id': c.id, 'aria-label': c.name, onclick: () => pick(c) }, h('i', {}, h('span', {}, c.name)));
      el._focus = () => pick(c);
      return el;
    });
    function pick(c, first) {
      name.textContent = c.name; line.textContent = '';
      chips.forEach(e => e.setAttribute('aria-checked', e.dataset.id === c.id));
      setFacts(c);
      if (first || now.car === c.id) return;
      now.car = c.id;
      ctx.store.set('garage', { ...now });
      ctx.emit('garage', { ...now, changed: 'car' });
    }
    pick(CARS.find(c => c.id === now.car) || CARS[0], true);
    return h('div.shelf', { role: 'radiogroup', 'aria-label': 'Car' }, h('p.pick', {}, h('span', {}, 'Car'), name, line), h('div.chips.is-text', { 'data-n': CARS.length }, chips));
  }
  function shelf(label, all, key, text = false) {
    const name = h('b'), line = h('span.line');
    const chips = all.map(c => {
      const el = h('button.chip' + (text ? '.is-text' : ''), { type: 'button', role: 'radio', 'data-f': true, 'data-noh': true, 'data-group': key, 'data-id': c.id, 'aria-label': c.name, style: text ? '' : `--c:${c.srgb};--f:${c.flake || c.srgb}`, onclick: () => pick(c) }, text ? h('i', {}, h('span', {}, c.name)) : h('i'));
      el._focus = () => pick(c);
      return el;
    });
    function pick(c, first) {
      name.textContent = t(c.name); line.textContent = t(c.text || '');
      chips.forEach(e => e.setAttribute('aria-checked', e.dataset.id === c.id));
      if (first || now[key] === c.id) return;
      now[key] = c.id;
      ctx.store.set('garage', { ...now });
      ctx.emit('garage', { ...now, changed: key });
    }
    pick(all.find(c => c.id === now[key]) || all[0], true);
    return h('div.shelf', { role: 'radiogroup', 'aria-label': label }, h('p.pick', {}, h('span', {}, label), name, line), h('div.chips' + (text ? '.is-text' : ''), { 'data-n': all.length }, chips));
  }
  const car = carShelf(), paint = shelf('Paint', PAINTS, 'paint'), rim = shelf('Rims', RIMS, 'rim'), rimStyle = shelf('Rim design', RIM_STYLES, 'rimStyle', true);
  const el = h('section.screen.s-garage', { 'aria-label': 'Garage' },
    h('header', {}, h('div.badge', { html: hayate() }), title, facts),
    h('div.shelves', {}, car, paint, rim, rimStyle), hints(['change', 'Change'], ['back', 'Done']));
  return { el, first: car.querySelector('[aria-checked=true]'), back: () => ctx.go('menu', { focus: 3 }) };
}

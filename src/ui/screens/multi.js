import { h } from '../dom.js';
import { entry, hints } from '../widgets.js';

export function multi(ctx, data = {}) {
  const line = h('p.line'), status = h('p.line');
  const drivers = h('div.drivers');
  const routes = ctx.map().routes;
  let route = ctx.info().multi?.race?.route || routes[0]?.id || '';
  const routeBtns = routes.map(r => {
    const b = h('button', { type: 'button', role: 'radio', 'data-f': true, onclick: () => { route = r.id; pick(); } }, r.name);
    return b;
  });
  const pick = () => routeBtns.forEach((b, i) => b.setAttribute('aria-checked', routes[i].id === route));
  const routeRow = h('div.choice', { role: 'radiogroup', 'aria-label': 'Route', 'data-f': true }, ...routeBtns);
  routeRow._dir = dir => {
    const i = routes.findIndex(r => r.id === route);
    route = routes[(i + (dir === 'right' ? 1 : -1) + routes.length) % routes.length].id;
    pick(); return true;
  };
  const invite = entry('Invite drivers', () => ctx.emit('multiInvite', { route }), { cls: 'act' });
  const start = entry('Start race now', () => ctx.emit('multiStart', { route }), { cls: 'act' });
  const code = h('input.code', { type: 'text', maxlength: 12, spellcheck: false, autocomplete: 'off', placeholder: 'CODE', 'aria-label': 'Room code', 'data-f': true });
  const drop = entry('Drop in', () => ctx.emit('multiDrop'), { cls: 'act' });
  const join = entry('Join', () => ctx.emit('multiJoin', { code: code.value.trim() }), { cls: 'act' });
  const copy = entry('Copy link', () => ctx.emit('multiCopy'), { cls: 'act' });
  const leave = entry('Leave room', () => ctx.emit('multiLeave'), { cls: 'act' });
  const sets = h('div.sets', {},
    h('div.set', {}, h('p', {}, 'Drivers', h('small', {}, 'Everyone lands in the same world.')), drivers),
    h('div.set', {}, h('p', {}, 'Race', h('small', {}, 'Invite the drivers you see online, then start.')),
      h('div', {}, routeRow, h('div.choice', {}, invite, start))),
    h('div.set', {}, h('p', {}, 'Room', h('small', {}, 'Share a code or link to meet in a private room.')),
      h('div.code-row', {}, code, h('div.choice', {}, drop, join, copy))),
    h('div.set', {}, h('p', {}, 'Session', h('small', {}, 'Free roam stays open between races.')),
      h('div.choice', {}, leave)));
  const el = h('section.screen.s-settings.s-multi', { 'aria-label': 'Drive together' },
    h('header', {}, h('h1', {}, 'Drive together'), line), sets, status, hints(['ok', 'Select']));

  const render = () => {
    const s = ctx.info().multi || { state: 'idle', room: '', self: null, peers: [], error: '' };
    const active = s.state === 'online' || s.state === 'connecting';
    const online = (s.peers?.length || 0) + (s.self ? 1 : 0);
    const via = s.transport ? ` · ${s.transport}` : '';
    line.textContent = s.error || (active
      ? online > 1 ? `Room ${s.room}${via} · ${online} online` : `Room ${s.room}${via} · ${s.pending > 0 ? 'connecting…' : 'looking for drivers…'}`
      : 'Drop in to join everyone in the shared world.');
    if (active && document.activeElement !== code) code.value = s.room;
    drivers.replaceChildren(...[
      ...(s.self ? [h('span.driver', {}, h('i', { style: `background:${s.self.color}` }), s.self.name + ' (you)')] : []),
      ...(s.peers || []).map(d => h('span.driver', {}, h('i', { style: `background:${d.color}` }), d.name)),
    ]);
    const r = s.race || {};
    status.textContent = r.sent ? `Invites: ${r.accepted?.length || 0} accepted, ${r.declined?.length || 0} declined` : '';
    pick();
    invite.disabled = !active || !(s.peers?.length);
    start.disabled = !active;
    join.disabled = active;
    copy.disabled = !active;
    leave.disabled = !active;
    drop.disabled = active && s.room === 'WORLD';
  };
  render();
  return { el, first: routeRow, back: () => ctx.go(data.from || 'menu'), render };
}

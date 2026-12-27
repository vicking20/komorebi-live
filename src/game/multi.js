import { Peer } from 'peerjs';

const normalize = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
const slotId = (room, slot) => `komorebi-${room}-${slot}`;
const MAX = 12;
const NAMES = ['Maple', 'Cedar', 'Heron', 'Kite', 'Mist', 'Stone', 'Fern', 'Moss', 'Pine', 'Deer', 'Owl', 'Leaf'];
const COLORS = ['#b32c17', '#1d3a2c', '#c4942a', '#1b2d4c', '#8d9595', '#472519', '#2d6a66', '#7a3b6e', '#9a6b2f', '#3f5a82', '#6d7a35', '#a34a4a'];
const ICE = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
    { urls: ['turn:staticauth.openrelay.metered.ca:80', 'turn:staticauth.openrelay.metered.ca:443'], username: 'openrelayproject', credential: 'openrelayprojectsecret' },
    { urls: 'turns:staticauth.openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayprojectsecret' },
  ],
};

export function createMulti({ onPose, onLeave, onInvite, onAnswer, onRace, onFinish, onStatus }) {
  let peer = null, room = '', self = null, active = false, retry = null, warned = 0;
  const conns = new Map(), peers = new Map();
  const status = (state, error = '') => onStatus?.({ state, room, self, peers: [...peers.values()].map(({ id, name, color, slot, pose }) => ({ id, name, color, slot, pose })), error, pending: conns.size - peers.size });
  const send = (m, only = null) => { for (const [id, c] of conns) if (c.open && (!only || only.includes(id))) c.send(m); };

  function close() {
    active = false; room = ''; self = null;
    clearInterval(retry); retry = null;
    for (const c of conns.values()) c.close();
    conns.clear(); peers.clear();
    peer?.destroy(); peer = null;
    status('idle');
  }

  function wire(conn) {
    const id = conn.peer;
    conn.on('open', () => conn.send({ t: 'hi', name: self.name, color: self.color, slot: self.slot }));
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hi') {
        peers.set(id, { id, name: m.name, color: m.color, slot: m.slot, pose: null });
        status('online');
      } else if (m.t === 'p' && Array.isArray(m.p) && m.p.length === 4) {
        const p = peers.get(id); if (p) p.pose = m.p;
        onPose?.(id, m.p);
      } else if (m.t === 'inv') onInvite?.(m);
      else if (m.t === 'ans' && m.to === self.id) onAnswer?.(m);
      else if (m.t === 'race') onRace?.(m);
      else if (m.t === 'fin') onFinish?.(m);
    });
    conn.on('close', () => drop(id, conn));
    conn.on('error', e => {
      if (e?.type !== 'peer-unavailable' && performance.now() - warned > 20000) {
        warned = performance.now();
        status('online', 'Connection failed — retrying, check your network');
      }
      drop(id, conn);
    });
  }

  function drop(id, conn) {
    if (conns.get(id) !== conn) return;
    conns.delete(id);
    if (peers.delete(id)) { onLeave?.(id); status('online'); }
  }

  function track(conn) {
    const id = conn.peer, old = conns.get(id), mine = self.id < id;
    const prefer = c => c.open && (!!c._out === mine);
    let keep = conn;
    if (old && old !== conn) {
      if (prefer(old) && !prefer(conn)) { conn.close(); return; }
      if (prefer(conn) && !prefer(old)) old.close();
      else { const loser = mine ? old : conn; keep = mine ? conn : old; loser.close(); }
    }
    conns.set(id, keep);
    if (!keep._wired) { keep._wired = true; wire(keep); }
  }

  function probe(p, code, slot) {
    for (let s = 1; s <= MAX; s++) if (s !== slot && !conns.has(slotId(code, s))) {
      const c = p.connect(slotId(code, s));
      c._out = true;
      track(c);
    }
  }

  function claim(code, slot) {
    if (!active || slot > MAX) { if (active) status('error', 'Room is full'); return; }
    clearInterval(retry); retry = null;
    const p = new Peer(slotId(code, slot), { debug: 0, config: ICE });
    peer = p;
    p.on('connection', c => track(c));
    p.on('open', () => {
      if (!active || peer !== p) { p.destroy(); return; }
      self = { id: p.id, slot, name: NAMES[slot - 1], color: COLORS[slot - 1] };
      status('online');
      probe(p, code, slot);
      retry = setInterval(() => { if (active && peer === p && !peers.size) probe(p, code, slot); }, 6000);
    });
    p.on('error', e => {
      if (peer !== p) return;
      if (e.type === 'unavailable-id') { p.destroy(); claim(code, slot + 1); }
      else if (e.type !== 'peer-unavailable') status('error', e.message || String(e));
    });
  }

  function join(code = 'WORLD') {
    close();
    room = normalize(code) || 'WORLD';
    active = true;
    status('connecting');
    claim(room, 1);
  }

  return {
    join, close,
    get active() { return active; },
    get room() { return room; },
    get self() { return self; },
    get peers() { return [...peers.values()]; },
    get count() { return peers.size + (active ? 1 : 0); },
    pose(p) { if (active && self) send({ t: 'p', p }); },
    invite(ids, m) { if (active && self) send({ t: 'inv', from: self.id, name: self.name, ...m }, ids); },
    answer(to, ok) { if (active && self) send({ t: 'ans', to, from: self.id, name: self.name, ok }, [to]); },
    race(m, ids = null) { if (active && self) send({ t: 'race', ...m }, ids); },
    finish(m) { if (active && self) send({ t: 'fin', from: self.name, ...m }); },
  };
}

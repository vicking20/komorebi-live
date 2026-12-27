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
  let tx = null, room = '', active = false, warned = 0, relayCache, gen = 0;
  const peers = new Map();
  const status = (state, error = '', pending = 0) => onStatus?.({ state, room, self: tx?.self || null, transport: tx?.name || '',
    peers: [...peers.values()].map(({ id, name, color, slot, pose }) => ({ id, name, color, slot, pose })), error, pending });
  const addPeer = p => { peers.set(p.id, p); status('online', '', Math.max(0, (tx?.pending || 0))); };
  const delPeer = id => { if (peers.delete(id)) { onLeave?.(id); status('online', '', tx?.pending || 0); } };
  const receive = (from, m) => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'p' && Array.isArray(m.p) && m.p.length === 4) { const p = peers.get(from); if (p) p.pose = m.p; onPose?.(from, m.p); }
    else if (m.t === 'inv') onInvite?.(m);
    else if (m.t === 'ans' && m.to === tx?.self?.id) onAnswer?.(m);
    else if (m.t === 'race') onRace?.(m);
    else if (m.t === 'fin') onFinish?.(m);
  };
  async function relayURL() {
    const p = new URLSearchParams(location.search).get('relay');
    if (p === 'off') return null;
    if (p && /^wss?:\/\//.test(p)) return p;
    if (!/^https?:$/.test(location.protocol)) return null;
    if (relayCache !== undefined) return relayCache;
    try {
      const text = await (await fetch('./relay.txt', { cache: 'no-store' })).text();
      const line = text.split(/\r?\n/).map(s => s.trim()).find(s => s && !s[0].startsWith('#')) || '';
      relayCache = /^wss?:\/\//.test(line) ? line : null;
    } catch { relayCache = null; }
    return relayCache;
  }
  function close(error = '') {
    active = false; room = ''; gen++;
    tx?.close(); tx = null;
    peers.clear(); status(error ? 'error' : 'idle', error);
  }
  function startRelay(url, code) {
    const target = `${url.replace(/\/+$/, '')}/room/${code}`, t = { name: 'Relay', self: null, pending: 0, ws: null, timer: null, ping: null };
    tx = t;
    t.close = () => { clearTimeout(t.timer); clearInterval(t.ping); if (t.ws) { t.ws.onopen = t.ws.onclose = t.ws.onerror = t.ws.onmessage = null; t.ws.close(); } t.ws = null; };
    t.send = (m, only) => {
      if (t.ws?.readyState !== 1) return;
      t.ws.send(JSON.stringify(only ? (Array.isArray(only) ? { t: 'to', ids: only, m } : { t: 'to', to: only, m }) : m));
    };
    const open = () => {
      if (!active || tx !== t) return;
      let ws; try { ws = t.ws = new WebSocket(target); } catch { t.close(); startPeer(code); return; }
      let hello = false;
      ws.onmessage = ev => {
        let d; try { d = JSON.parse(ev.data); } catch { return; }
        if (d.t === 'hello') {
          hello = true; t.self = { id: d.id, slot: d.slot, name: d.name, color: d.color };
          for (const p of d.peers || []) peers.set(p.id, p);
          status('online');
        } else if (d.t === 'peer') addPeer(d);
        else if (d.t === 'gone') delPeer(d.id);
        else if (d.t === 'data') receive(d.from, d.m);
        else if (d.t === 'full') close('Room is full');
      };
      ws.onerror = () => {};
      ws.onclose = () => {
        if (!active || tx !== t) return;
        t.ws = null; clearInterval(t.ping);
        for (const id of [...peers.keys()]) delPeer(id);
        if (!hello) { t.close(); startPeer(code); return; }
        status('connecting', 'Relay lost — reconnecting');
        t.timer = setTimeout(open, 1500);
      };
      t.ping = setInterval(() => { if (t.ws?.readyState === 1) t.ws.send('{"t":"ping"}'); }, 20000);
    };
    open();
  }
  function startPeer(code) {
    let p = null, retry = null;
    const conns = new Map(), t = { name: 'P2P', self: null, get pending() { return conns.size - peers.size; } };
    tx = t;
    t.close = () => { clearInterval(retry); for (const c of conns.values()) c.close(); conns.clear(); p?.destroy(); p = null; };
    t.send = (m, only = null) => { for (const [id, c] of conns) if (c.open && (!only || only.includes(id))) c.send(m); };
    const wire = conn => {
      const id = conn.peer;
      conn.on('open', () => conn.send({ t: 'hi', name: t.self.name, color: t.self.color, slot: t.self.slot }));
      conn.on('data', m => {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'hi') addPeer({ id, name: m.name, color: m.color, slot: m.slot, pose: null });
        else if (m.t === 'p') receive(id, m);
        else if (m.t === 'inv') onInvite?.(m);
        else if (m.t === 'ans' && m.to === t.self?.id) onAnswer?.(m);
        else if (m.t === 'race') onRace?.(m);
        else if (m.t === 'fin') onFinish?.(m);
      });
      conn.on('close', () => drop(id, conn));
      conn.on('error', e => {
        if (e?.type !== 'peer-unavailable' && performance.now() - warned > 20000) {
          warned = performance.now(); status('online', 'Peer connection failed — retrying');
        }
        drop(id, conn);
      });
    };
    const drop = (id, conn) => { if (conns.get(id) !== conn) return; conns.delete(id); if (peers.delete(id)) { onLeave?.(id); status('online', '', t.pending); } };
    const track = conn => {
      const id = conn.peer, old = conns.get(id), mine = t.self.id < id;
      const prefer = c => c.open && (!!c._out === mine);
      let keep = conn;
      if (old && old !== conn) {
        if (prefer(old) && !prefer(conn)) { conn.close(); return; }
        if (prefer(conn) && !prefer(old)) old.close();
        else { const loser = mine ? old : conn; keep = mine ? conn : old; loser.close(); }
      }
      conns.set(id, keep);
      if (!keep._wired) { keep._wired = true; wire(keep); }
      status('online', '', t.pending);
    };
    const probe = () => {
      for (let s = 1; s <= MAX; s++) if (s !== t.self.slot && !conns.has(slotId(code, s))) {
        const c = p.connect(slotId(code, s)); c._out = true; track(c);
      }
    };
    const claim = slot => {
      if (!active || tx !== t || slot > MAX) { if (active && slot > MAX) status('error', 'Room is full'); return; }
      clearInterval(retry); retry = null;
      const q = new Peer(slotId(code, slot), { debug: 0, config: ICE }); p = q;
      q.on('connection', c => track(c));
      q.on('open', () => {
        if (!active || tx !== t || p !== q) { q.destroy(); return; }
        t.self = { id: q.id, slot, name: NAMES[slot - 1], color: COLORS[slot - 1] };
        status('online', '', t.pending); probe();
        retry = setInterval(() => { if (active && tx === t && !peers.size) probe(); }, 6000);
      });
      q.on('error', e => {
        if (p !== q) return;
        if (e.type === 'unavailable-id') { q.destroy(); claim(slot + 1); }
        else if (e.type !== 'peer-unavailable') status('error', e.message || String(e));
      });
    };
    claim(1);
  }
  function join(code = 'WORLD') {
    close();
    room = normalize(code) || 'WORLD';
    active = true;
    const g = gen;
    status('connecting');
    relayURL().then(url => { if (active && g === gen) { if (url) startRelay(url, room); else startPeer(room); } });
  }
  return {
    join, close,
    get active() { return active; },
    get room() { return room; },
    get self() { return tx?.self || null; },
    get peers() { return [...peers.values()]; },
    get count() { return peers.size + (active ? 1 : 0); },
    pose(p) { if (active && tx?.self) tx.send({ t: 'p', p }); },
    invite(ids, m) { if (active && tx?.self) tx.send({ t: 'inv', from: tx.self.id, name: tx.self.name, ...m }, ids); },
    answer(to, ok) { if (active && tx?.self) tx.send({ t: 'ans', to, from: tx.self.id, name: tx.self.name, ok }, [to]); },
    race(m, ids = null) { if (active && tx?.self) tx.send({ t: 'race', ...m }, ids); },
    finish(m) { if (active && tx?.self) tx.send({ t: 'fin', from: tx.self.name, ...m }); },
  };
}

const NAMES = ['Maple', 'Cedar', 'Heron', 'Kite', 'Mist', 'Stone', 'Fern', 'Moss', 'Pine', 'Deer', 'Owl', 'Leaf'];
const COLORS = ['#b32c17', '#1d3a2c', '#c4942a', '#1b2d4c', '#8d9595', '#472519', '#2d6a66', '#7a3b6e', '#9a6b2f', '#3f5a82', '#6d7a35', '#a34a4a'];
const MAX = 12;
const send = (ws, o) => { try { ws.send(typeof o === 'string' ? o : JSON.stringify(o)); } catch {} };

export default {
  async fetch(request, env) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('komorebi relay', { headers: { 'access-control-allow-origin': '*' } });
    const code = (new URL(request.url).pathname.match(/^\/room\/([A-Z0-9]+)/i)?.[1] || 'WORLD').toUpperCase().slice(0, 12);
    return env.ROOM.get(env.ROOM.idFromName(code)).fetch(request);
  },
};

export class Room {
  constructor(state) {
    this.state = state;
    this.state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }
  async fetch(request) {
    const pair = new WebSocketPair(), client = pair[0], server = pair[1];
    const code = (new URL(request.url).pathname.match(/^\/room\/([A-Z0-9]+)/i)?.[1] || 'WORLD').toUpperCase().slice(0, 12);
    const socks = this.state.getWebSockets(), used = new Set(socks.map(s => s.deserializeAttachment()?.slot));
    let n = 1; while (n <= MAX && used.has(n)) n++;
    if (n > MAX) { this.state.acceptWebSocket(server); send(server, { t: 'full' }); server.close(1008, 'full'); return new Response(null, { status: 101, webSocket: client }); }
    const self = { id: `komorebi-${code}-${n}`, slot: n, name: NAMES[n - 1], color: COLORS[n - 1] };
    const peers = socks.map(s => s.deserializeAttachment()).filter(Boolean);
    server.serializeAttachment(self);
    this.state.acceptWebSocket(server);
    send(server, { t: 'hello', ...self, peers });
    for (const s of socks) send(s, { t: 'peer', ...self });
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, msg) {
    const from = ws.deserializeAttachment(); if (!from) return;
    let m; try { m = JSON.parse(msg); } catch { return; }
    if (m?.t === 'ping' || m?.t === 'pong') return;
    let ids = null;
    if (m?.t === 'to' && m.m) { ids = new Set(m.to ? [m.to] : m.ids || []); m = m.m; }
    const out = JSON.stringify({ t: 'data', from: from.id, m });
    for (const s of this.state.getWebSockets()) if (s !== ws && (!ids || ids.has(s.deserializeAttachment()?.id))) send(s, out);
  }
  async webSocketClose(ws) { this.leave(ws); }
  async webSocketError(ws) { this.leave(ws); }
  leave(ws) {
    const a = ws.deserializeAttachment(); if (!a) return;
    try { ws.close(); } catch {}
    const out = JSON.stringify({ t: 'gone', id: a.id });
    for (const s of this.state.getWebSockets()) if (s !== ws) send(s, out);
  }
}

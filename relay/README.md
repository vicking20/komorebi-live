# Komorebi relay (Cloudflare Workers, free)

Plain WSS room hub. Works through any NAT/firewall, no STUN/TURN, no host, no cost for a few drivers. Up to 12 slots per room, assigned deterministically; only car poses and race invites pass through.

## One-time deploy

1. Create a free Cloudflare account, then:

```sh
cd relay
npm install
npx wrangler login
npx wrangler deploy
```

2. Copy the printed URL, e.g. `https://komorebi-relay.YOURSUBDOMAIN.workers.dev`, change `https://` to `wss://`, and put it on the first non-comment line of `relay.txt` in the repo root:

```
wss://komorebi-relay.YOURSUBDOMAIN.workers.dev
```

3. Push. GitHub Pages publishes `relay.txt` next to `index.html`, and the game connects to the relay automatically. If the relay is unreachable or `relay.txt` has no URL, the game falls back to PeerJS/WebRTC.

Local test: `npx wrangler dev --port 8787` and open the game with `?relay=ws://127.0.0.1:8787`. `?relay=off` forces the P2P fallback.

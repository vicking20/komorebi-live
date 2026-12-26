# KOMOREBI desktop

Small desktop window that runs the game in **Chromium** (Electron). Same engine
family as CEF/Chrome: WebGL2, no WebKitGTK audio delay, and no artificial 60 fps
cap (vsync follows the display by default).

It loads the same `KOMOREBI.html` build as the web version, so there is **one
codebase** (`src/` → build → HTML).

## Run

```bash
cd desktop
npm install
npm start                 # loads ../KOMOREBI.html
npm run start:dev         # loads http://127.0.0.1:5175 (run npm run dev in repo root)
npm start -- --url=https://<your-pages-url>/KOMOREBI.html
```

## V-Sync / frame rate

- V-Sync is **on** by default (follows the monitor, no tearing).
- To run uncapped (disables vsync/frame limit): `npm start -- --vsync=off`
- In-game **Settings → Frame rate** still applies (Monitor / 30 / 60 / 120 / Uncapped).

For the smoothest "uncapped" result use both: launch with `--vsync=off` and set
Frame rate to `Uncapped` in-game.

## Easy updates

Every push to `main` builds and publishes `KOMOREBI.html` to GitHub Pages
(`.github/workflows/pages.yml`). Enable **Settings → Pages → Source: GitHub Actions**
once, then launch the wrapper with that URL:

```bash
npm start -- --url=https://<user>.github.io/<repo>/index.html
```

The game reloads with the next launch — no wrapper update needed. Local
`KOMOREBI.html` still works offline; hosted HTML gives working multiplayer
signaling (WebRTC).

## Notes

- This is a scaffold. For release builds, add a packager (e.g. electron-builder)
  and bundle `KOMOREBI.html` (or point at the hosted URL for auto-updates).
- Linux/Steam Deck runs the Linux build. macOS/Windows the same way.

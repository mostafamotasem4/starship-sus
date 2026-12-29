# Starship Sus

A mobile-first multiplayer social deduction game inspired by *Among Us*, built with Node.js, Express, Socket.IO, and procedural HTML5 Canvas 2D (zero external assets, zero build step).

## Quick Start (Local)

```bash
npm install
npm start
```

Open `http://localhost:3000` in your browser.

To test alone or with 2 devices:
1. Create a room.
2. Enable **Test Mode (2 players)** in the lobby settings.
3. Open a second browser tab or phone and join with the 4-letter room code (or `?room=CODE`).

## Play With Friends on Phones

### Option A: Same Wi-Fi (LAN)
1. Start the server (`npm start`).
2. Find your PC's local IP address (`ipconfig` on Windows, `ifconfig` on macOS/Linux).
3. Have your friends open `http://<YOUR_LOCAL_IP>:3000` on their phones.

### Option B: Over the Internet (Fastest — Cloudflare Tunnel)
```bash
cloudflared tunnel --url http://localhost:3000
```
Share the generated `https://*.trycloudflare.com` URL (or tap **Copy Link** inside the lobby to include `?room=CODE`).

### Option C: Free Hosting (Render / Railway / Fly.io)
1. Push this folder to a GitHub repository.
2. Create a new Node.js Web Service on Render or Railway.
3. Build command: `npm install`
4. Start command: `npm start`
5. Share the deployed HTTPS URL with your friends.

## Controls
- **Mobile:** Left-thumb virtual joystick to move; right-thumb buttons for `USE`, `REPORT`, `KILL`, `VENT`, and `SAB`.
- **Desktop:** `WASD` / Arrow keys to move, `E` / `Space` to Use, `R` to Report, `Q` to Kill, `V` to Vent, `M` for Map.

## Verify Syntax
```bash
npm run check
```

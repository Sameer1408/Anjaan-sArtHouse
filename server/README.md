# Art House — live visitors server

Lets people who are in the 3D gallery at the same time see each other walk around: soft ivory silhouettes,
a name when you point at (or tap) someone, and "N visitors here" in the corner. Up to 30 people share one
copy of the gallery; when it is full a second copy opens by itself.

If this server is off or unreachable, the gallery still works exactly as before, one visitor alone.

Nothing personal is stored. A visitor is a random id, an optional first name (filtered, max 16 letters)
and a position, kept in memory only while they are connected. There is no chat.

## Try it on your computer

```
cd server
npm install
npm run dev
```

Then open `index.html` with VS Code Live Server. On `127.0.0.1` / `localhost` the page finds this server
by itself. Open it in two browser windows side by side (or a normal and a private window) and walk around in one.

To join from your phone on the same Wi-Fi, open the Live Server address with your PC's IP and add
`?live=http://<your-PC-IP>:2567`, for example `http://192.168.1.20:5500/index.html?live=http://192.168.1.20:2567`.

## Put it live (Railway)

1. `railway login`, then inside `server/`: `railway init` (new project) and `railway up`.
   Railway runs `npm run build` and `npm start` by itself.
2. In the Railway dashboard: **Settings → Networking → Generate Domain**. You get an address such as
   `https://art-house-live.up.railway.app`.
3. Still in Railway, **Variables**: set `ALLOWED_ORIGINS` to your website's address, e.g.
   `https://anjaansarthouse.com` (comma-separate several). Only pages from there can connect.
4. In `index.html`, set `const LIVE_URL='https://art-house-live.up.railway.app';` and publish the page.

Check it is up: opening the Railway address in a browser shows `ok`.

## Settings (environment variables)

| Variable          | Default | What it does                                                        |
|-------------------|---------|---------------------------------------------------------------------|
| `PORT`            | 2567    | Port to listen on (Railway sets this itself)                        |
| `ALLOWED_ORIGINS` | (any)   | Website addresses allowed to connect; set this in production         |
| `MAX_VISITORS`    | 30      | Visitors per copy of the gallery                                     |
| `MAX_PER_IP`      | 20      | Connections from one network at once (a school group still fits)    |

## Tests

With the server running for testing (`MAX_PER_IP=500 npm run dev`, since every test visitor comes from
one address), run `npm test`: joining, names, moving, leaving, flood protection, a full gallery opening
a second copy, and 100 visitors walking at once.

## Files

- `src/index.ts` — starts the server (and answers `ok` on `/` and `/health`)
- `src/GalleryRoom.ts` — one shared copy of the gallery: who is where, sent out 10 times a second
- `src/names.ts` — cleans visitor names and blocks rude ones (extend the list as needed)
- `test/smoke.ts` — the tests above

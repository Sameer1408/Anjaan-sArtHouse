// Live-visitors server for Anjaan's Art House.
// Run locally:  npm run dev   (listens on http://localhost:2567)
// In production (Railway): npm run build, then npm start; PORT and ALLOWED_ORIGINS come from the environment.
import "./env"; // first: the settings in server/.env (on this computer)
import http from "node:http";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { GalleryRoom } from "./GalleryRoom";
import { handle as enquiry } from "./enquiry";
import { handle as advisor } from "./advisor";
import { handle as artists } from "./artists";
import { handle as trust } from "./trust";
import { handle as match } from "./match";
import { handle as admin } from "./admin";
import { handle as globe } from "./globe";
import { handle as sitecms, loadSite } from "./sitecms";
import { site } from "./site";
import { dbOn, migrate } from "./db";

const port = Number(process.env.PORT) || 2567;

// a plain "ok" on / and /health so the host can check the server is alive; everything else is Colyseus matchmaking
// and the buyer services: the enquiry form (enquiry.ts), Speak to an Advisor (advisor.ts), artists applying to exhibit (artists.ts),
// certificates, their verification and deposits (trust.ts), "find your painting" with the gallery advisor (match.ts), and the admin panel (admin.ts)
// with its Site section, where the paintings, rooms and the artist's text are edited, and the photos uploaded there (sitecms.ts)
// and the landing page's globe of visitors by country (globe.ts)
const httpServer = http.createServer((req, res) => {
  if (req.url === "/health") { res.writeHead(200, { "Content-Type": "text/plain" }); res.end("ok"); return }
  if (site(req, res)) return; // the website: the page, its assets and share pages (site.ts)
  if (req.url === "/") { res.writeHead(200, { "Content-Type": "text/plain" }); res.end("ok"); return } // (no website alongside: just alive)
  // without a database the buyer services answer "not set up" (live visitors, /matchmake, work without it)
  if (!dbOn() && req.method !== "OPTIONS" && !String(req.url).startsWith("/matchmake")) { res.writeHead(503, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify({ ok: false, error: "The gallery’s records are not set up yet (DATABASE_URL)." })); return }
  sitecms(req, res).then(async done => done || admin(req, res)).then(async done => done || globe(req, res)).then(async done => done || enquiry(req, res)).then(async done => done || advisor(req, res)).then(async done => done || artists(req, res)).then(async done => done || trust(req, res)).then(async done => done || match(req, res)).then(done => { if (!done && !res.headersSent) { res.writeHead(404); res.end() } }) // anything else: not found
    .catch(err => { console.error("enquiry:", err); if (!res.headersSent) { res.writeHead(500); res.end() } });
});

const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer, pingInterval: 5000, pingMaxRetries: 3 }) });
gameServer.define("gallery", GalleryRoom).filterBy(["hall"]); // one room per hall: each artist's hall is its own floor (the page sends which)
gameServer.define("classic", GalleryRoom); // the earlier design kept at /classic: its visitors walk a different floor plan, so they meet apart
// the database is brought up to date first; then the server opens
migrate().then(loadSite).then(() => gameServer.listen(port)).then(() => console.log(`Art House live visitors: listening on port ${port}`))
  .catch(e => { console.error("could not start:", e.message); process.exit(1) });

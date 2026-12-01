// Live-visitors server for Anjaan's Art House.
// Run locally:  npm run dev   (listens on http://localhost:2567)
// In production (Railway): npm run build, then npm start; PORT and ALLOWED_ORIGINS come from the environment.
import http from "node:http";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { GalleryRoom } from "./GalleryRoom";

const port = Number(process.env.PORT) || 2567;

// a plain "ok" on / and /health so the host can check the server is alive; everything else is Colyseus matchmaking
const httpServer = http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/health") { res.writeHead(200, { "Content-Type": "text/plain" }); res.end("ok"); return }
});

const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer, pingInterval: 5000, pingMaxRetries: 3 }) });
gameServer.define("gallery", GalleryRoom);
gameServer.listen(port).then(() => console.log(`Art House live visitors: listening on port ${port}`));

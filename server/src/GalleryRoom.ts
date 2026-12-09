// One shared copy of the gallery. Up to MAX_VISITORS people walk in it together; when it is full,
// matchmaking (joinOrCreate) opens another copy automatically.
//
// Nothing personal is kept: each visitor is a random session id, an optional first name and a position,
// held in memory only while they are connected.
import { Room, Client, AuthContext } from "@colyseus/core";
import { cleanName } from "./names";

const MAX_VISITORS = Number(process.env.MAX_VISITORS) || 30;
const MAX_PER_IP = Number(process.env.MAX_PER_IP) || 20; // a school group behind one connection still fits
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean); // empty: allow any (local testing)
const SEND_EVERY_MS = 100; // positions go out 10 times a second
const MAX_MSGS_PER_SEC = 25; // a visitor sends at most ~10 a second; far more than that is a broken or abusive client
const WORLD = 300; // metres: anything further from the centre than this is nonsense
const HIGH = 50; // metres: no floor is higher than this

type Visitor = { name: string; x: number; z: number; y: number; yaw: number; dirty: boolean; msgs: number; window: number }; // y: the floor's height (0 ground, 6 upstairs)

// connections per address, across every copy of the room in this process
const perIp = new Map<string, number>();
// everyone walking in the gallery now, across every copy of the room (for the admin panel: how many, which floor, since when; no addresses)
const here = new Map<string, { name: string; y: number; since: number }>();
export const liveNow = () => [...here.values()];
const ipOf = (ctx: AuthContext) => {
  const fwd = ctx.headers["x-forwarded-for"]; // set by Railway's proxy
  const first = (Array.isArray(fwd) ? fwd[0] : fwd || "").split(",")[0].trim();
  return first || (Array.isArray(ctx.ip) ? ctx.ip[0] : ctx.ip) || "?";
};

const num = (v: unknown, lim: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : null);
// positions travel in centimetres and yaw in thousandths of a radian: small whole numbers pack tightly; the floor height comes last
const pack = (id: string, v: Visitor) => [id, Math.round(v.x * 100), Math.round(v.z * 100), Math.round(v.yaw * 1000), Math.round(v.y * 100)];

export class GalleryRoom extends Room {
  maxClients = MAX_VISITORS;
  visitors = new Map<string, Visitor>();

  onCreate(options?: { hall?: unknown }) {
    const h = options?.hall; if (h !== undefined && (typeof h !== "string" || !/^[a-z0-9-]{0,80}$/.test(h))) throw new Error("no such hall"); // (the page sends a hall's short name)
    // a visitor moves: remember where; it goes out with the next batch
    this.onMessage("p", (client, m: unknown) => {
      const v = this.visitors.get(client.sessionId);
      if (!v || !Array.isArray(m)) return;
      const now = Date.now();
      if (now - v.window > 1000) { v.window = now; v.msgs = 0 }
      if (++v.msgs > MAX_MSGS_PER_SEC) { client.leave(4001); return }
      const x = num(m[0], WORLD), z = num(m[1], WORLD), yaw = num(m[2], 1e4), y = num(m[3], HIGH);
      if (x === null || z === null || yaw === null) return;
      v.x = x; v.z = z; v.yaw = yaw; v.y = y === null ? 0 : Math.max(0, y); v.dirty = true; // (an older page sends no height: the ground floor)
      const h = here.get(client.sessionId); if (h) h.y = v.y;
    });
    this.onMessage("*", () => {}); // ignore anything else
    // one batch of everyone who moved since the last one
    this.clock.setInterval(() => {
      const moved: unknown[] = [];
      for (const [id, v] of this.visitors) if (v.dirty) { v.dirty = false; moved.push(pack(id, v)) }
      if (moved.length) this.broadcast("s", moved);
    }, SEND_EVERY_MS);
  }

  onAuth(client: Client, _options: unknown, ctx: AuthContext) {
    const origin = String(ctx.headers.origin || "");
    if (ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) throw new Error("origin not allowed");
    const ip = ipOf(ctx), n = perIp.get(ip) || 0;
    if (n >= MAX_PER_IP) throw new Error("too many connections");
    client.userData = { ip }; // counted once they are actually in (onJoin), so a failed join never leaks a slot
    return true;
  }

  onJoin(client: Client, options: any) {
    const v: Visitor = {
      name: cleanName(options?.name),
      x: num(options?.x, WORLD) ?? 0, z: num(options?.z, WORLD) ?? 0, yaw: num(options?.yaw, 1e4) ?? 0, y: Math.max(0, num(options?.y, HIGH) ?? 0),
      dirty: false, msgs: 0, window: Date.now(),
    };
    // the newcomer gets everyone already here; everyone else gets the newcomer
    const all = [...this.visitors].map(([id, o]) => [...pack(id, o), o.name]);
    client.send("hello", { id: client.sessionId, all });
    this.broadcast("join", [...pack(client.sessionId, v), v.name], { except: client });
    this.visitors.set(client.sessionId, v);
    here.set(client.sessionId, { name: v.name, y: v.y, since: Date.now() });
    const ip = client.userData?.ip;
    if (ip) perIp.set(ip, (perIp.get(ip) || 0) + 1);
  }

  onLeave(client: Client) {
    this.visitors.delete(client.sessionId);
    here.delete(client.sessionId);
    this.broadcast("leave", client.sessionId);
    const ip = client.userData?.ip;
    if (ip) { const n = (perIp.get(ip) || 1) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip) }
  }
}

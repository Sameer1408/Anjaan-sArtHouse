// The globe on the gallery's landing page (the list view): where its visitors are, by country, from the visits table (admin.ts).
//
//   GET /globe?tz=<the visitor's own time zone>
//     { ok, now, month, countries, pts: [[lat, lon, now, month, country], …], me: [lat, lon, country] | null }
//
// "now" counts visits heard from in the last 75 seconds (the page checks in every 30 s while it is open), "month" the visits of the last
// 30 days. One point per country, placed by time zone (geo.ts): no names, no addresses, no exact places. Worked out at most every 20 s.
import type { IncomingMessage, ServerResponse } from "node:http";
import { cors, send, clean } from "./util";
import { q } from "./db";
import { ZONE, ALIAS, COUNTRY, CITIES } from "./geo";

const zoneOf = (tz: string) => ZONE[tz] || ZONE[ALIAS[tz] || ""] || null;

type Pt = [number, number, number, number, string];
let CACHE: { at: number; body: { now: number; month: number; countries: number; pts: Pt[] } } | null = null;

async function tally() {
  if (CACHE && Date.now() - CACHE.at < 20000) return CACHE.body;
  const rows = await q<{ tz: string; now: number; month: number }>(`SELECT tz, count(*) FILTER (WHERE last_at > now() - interval '75 seconds')::int AS now,
    count(*)::int AS month FROM visits WHERE last_at > now() - interval '30 days' GROUP BY tz`);
  // one point per country, where most of its visitors' time zones put them
  const by = new Map<string, { now: number; month: number; best: number; at: [number, number] }>();
  let now = 0, month = 0;
  for (const r of rows) {
    now += r.now; month += r.month;
    const z = zoneOf(r.tz); if (!z) continue;
    const c = by.get(z[2]) || { now: 0, month: 0, best: -1, at: [z[0], z[1]] as [number, number] };
    c.now += r.now; c.month += r.month; if (r.month > c.best) { c.best = r.month; c.at = [z[0], z[1]] }
    by.set(z[2], c);
  }
  const pts: Pt[] = [...by.entries()].map(([cc, c]) => [c.at[0], c.at[1], c.now, c.month, COUNTRY[cc] || cc]);
  CACHE = { at: Date.now(), body: { now, month, countries: by.size, pts } };
  return CACHE.body;
}

// a city a painting went to (Site → The gallery → Where our paintings live): its place on the globe, or null if the list doesn't know it
export function cityAt(name: string): [number, number] | null {
  const k = Object.keys(CITIES).find(c => c.toLowerCase() === name.trim().toLowerCase());
  return k ? [CITIES[k][0], CITIES[k][1]] : null;
}
export const CITY_NAMES = Object.keys(CITIES);

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url || "/", "http://x");
  if (url.pathname !== "/globe") return false;
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return true }
  if (req.method !== "GET") { send(res, 405, { ok: false }); return true }
  const z = zoneOf(clean(url.searchParams.get("tz"), 60));
  res.setHeader("Cache-Control", "no-store");
  send(res, 200, { ok: true, ...(await tally()), me: z ? [z[0], z[1], COUNTRY[z[2]] || z[2]] : null });
  return true;
}

// One-off: copy the records kept in files before the database (data/*.jsonl, prices.json, rates.json) into the database.
// Safe to run more than once: anything already there is skipped. The files are left as they are (a backup).
//   npm run db:import              (reads ./data, or DATA_DIR)
//   npm run db:import -- <folder>  (reads another folder)
import "./env";
import fs from "node:fs";
import path from "node:path";
import { q, one, migrate, close, isConflict } from "./db";

const dir = process.argv[2] || process.env.DATA_DIR || path.join(process.cwd(), "data");
const lines = (f: string): any[] => { const p = path.join(dir, f); if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean) };
const json = (f: string) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) } catch { return null } };
const tally: Record<string, [number, number]> = {}; // table → [added, skipped]
async function put(table: string, sql: string, params: unknown[]) {
  const t = tally[table] || (tally[table] = [0, 0]);
  try { const r = await q(sql + " RETURNING 1", params); r.length ? t[0]++ : t[1]++ } catch (e) { if (isConflict(e)) t[1]++; else throw e }
}
// a collector by email (made if they only appear in older records, e.g. a follow)
const collector = async (email: string, name: string, phone: string, id?: string, at?: string) => {
  const c = await one<{ id: string }>(`INSERT INTO collectors (id, created_at, name, email, phone) VALUES ($1, coalesce($2::timestamptz, now()), $3, $4, $5)
    ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`, [id || "imp" + Math.random().toString(36).slice(2, 10), at || null, name || email, email.toLowerCase(), phone || ""]);
  return c!.id;
};

(async () => {
  if (!fs.existsSync(dir)) { console.log(`No folder ${dir}: nothing to import.`); return }
  await migrate();
  console.log(`Importing from ${dir}`);
  const prices = json("prices.json") || {};
  for (const [slug, price] of Object.entries(prices)) await put("prices", `INSERT INTO prices (slug, price) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [slug, String(price)]);
  const rates = json("rates.json"); if (rates?.rates) await put("exchange_rates", `INSERT INTO exchange_rates (id, fetched_at, rates) VALUES (1, $1, $2) ON CONFLICT DO NOTHING`, [new Date(rates.at), rates.rates]);
  for (const c of lines("collectors.jsonl")) { const id = await collector(c.email, c.name, c.phone, c.id, c.at);
    await put("collector_keys", `INSERT INTO collector_keys (key_hash, collector_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [c.keyHash, id, c.at]) }
  for (const r of lines("reservations.jsonl")) { const id = await collector(r.email, r.name, r.phone);
    await put("reservations", `INSERT INTO reservations (id, created_at, until, slug, title, url, collector_id) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`, [r.id, r.at, r.until, r.slug, r.title, r.url || "", id]) }
  for (const e of lines("enquiries.jsonl")) await put("enquiries", `INSERT INTO enquiries (id, created_at, topic, work, name, email, phone, message, page, tz, ip, mailed) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`,
    [e.id, e.at, e.topic || "General enquiry", e.work || null, e.name, e.email || "", e.phone || "", e.message || "", e.page || "", e.tz || "", e.ip || "", !!e.mailed]);
  for (const e of lines("callbacks.jsonl")) await put("callbacks", `INSERT INTO callbacks (id, created_at, name, phone, when_text, work, likes, tz, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
    [e.id, e.at, e.name, e.phone, e.when || "As soon as possible", e.work || null, JSON.stringify(e.likes || []), e.tz || "", e.ip || ""]);
  for (const e of lines("viewings.jsonl")) await put("viewings", `INSERT INTO viewings (id, created_at, name, phone, email, mode, slot, link, work, tz, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
    [e.id, e.at, e.name, e.phone, e.email || "", e.mode === "video" ? "video" : "visit", e.slot, e.link || "", e.work || null, e.tz || "", e.ip || ""]);
  for (const f of lines("follows.jsonl")) { const id = await collector(f.email, f.name, f.phone);
    await put("follows", `INSERT INTO follows (created_at, collector_id, series) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [f.at, id, f.series]) }
  const ev = lines("stats.jsonl").filter(x => ["open", "look", "fav", "wall", "voice"].includes(x.k)); // visitor statistics, in batches; an identical event already there is skipped
  for (let i = 0; i < ev.length; i += 500) { const b = ev.slice(i, i + 500);
    const r = await q(`INSERT INTO visit_events (at, session, slug, kind, value) SELECT x.* FROM unnest($1::timestamptz[], $2::text[], $3::text[], $4::text[], $5::int[]) AS x(at, session, slug, kind, value)
      WHERE NOT EXISTS (SELECT 1 FROM visit_events v WHERE v.at = x.at AND v.session = x.session AND v.slug = x.slug AND v.kind = x.kind AND v.value = x.value) RETURNING 1`,
      [b.map(x => x.d), b.map(x => x.s || ""), b.map(x => x.w), b.map(x => x.k), b.map(x => Math.round(Number(x.v) || 0))]);
    const t = tally.visit_events || (tally.visit_events = [0, 0]); t[0] += r.length; t[1] += b.length - r.length }
  const decided = new Map(lines("application-decisions.jsonl").map(d => [d.id, d]));
  for (const a of lines("applications.jsonl")) { const d: any = decided.get(a.id);
    await put("applications", `INSERT INTO applications (id, created_at, name, email, country, city, phone, web, bio, title, statement, dates, ip, status, decided_at, hall, show_dates, note)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) ON CONFLICT DO NOTHING`,
      [a.id, a.at, a.name, a.email, a.country, a.city || "", a.phone || "", a.web || "", a.bio, a.title, a.statement, a.dates || "", a.ip || "", d?.decision || "new", d?.at || null, d?.hall || null, d?.dates || "", d?.note || ""]);
    for (const [i, w] of (a.works || []).entries()) await put("application_works", `INSERT INTO application_works (application_id, n, title, year, medium, w_cm, h_cm, price, currency, file) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
      [a.id, i + 1, w.t, w.y || "", w.mat || "", w.w || 0, w.h || 0, w.price || "", w.cur || "", w.file]) }
  for (const c of lines("certificates.jsonl")) await put("certificates", `INSERT INTO certificates (no, code, created_at, slug, registry, title, year, medium, size, buyer, country, sale_date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING`,
    [c.no, c.code, c.at, c.slug || "", c.registry || "", c.title, c.year || "", c.medium || "", c.size || "", c.buyer || "", c.country || "", c.date]);
  const pays = new Map<string, any>(); for (const x of lines("payments.jsonl")) pays.set(x.order, { ...(pays.get(x.order) || {}), ...x }); // the latest state of each order
  for (const x of pays.values()) { const id = await collector(x.email, x.name, x.phone);
    await put("payments", `INSERT INTO payments (order_id, created_at, slug, title, collector_id, amount_paise, status, payment_id, paid_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
      [x.order, x.at, x.slug, x.title, id, x.amount, x.status === "paid" ? "paid" : "created", x.payment || null, x.status === "paid" ? x.at : null]) }
  const rows = Object.entries(tally);
  if (!rows.length) console.log("Nothing to import."); else for (const [t, [a, s]] of rows) console.log(`  ${t.padEnd(18)} ${String(a).padStart(6)} added${s ? `, ${s} already there` : ""}`);
})().catch(e => { console.error("import failed:", e.message); process.exitCode = 1 }).finally(() => close());

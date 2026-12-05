// "Speak to an Advisor": everything a buyer can do from a painting's story panel besides writing an enquiry.
//
//   POST /callback            {name, phone, when, work}             a call back at the time they choose
//   GET  /slots                                                     free private-viewing slots (the next 10 days)
//   POST /viewing             {name, phone, email, mode, slot, work} book one: at the Art House, or a video call (a link is made)
//   POST /collector/start     {name, email, phone}                   become a registered collector: a 6-digit code is emailed
//   POST /collector/verify    {email, code}                          the code → a key the browser keeps ("remember me")
//   POST /prices              {key}                                  prices for registered collectors (never public)
//   GET  /status                                                    which works are reserved just now (anyone: the gallery shows it)
//   POST /reserve             {key, work}                            hold a work for a registered collector for 48 hours
//   POST /follow              {key, series}                         a collector asks to hear first about new works in a series
//   POST /stats               {s, e:[[work, kind, value]…]}         anonymous visitor statistics (no names, no addresses kept)
//   GET  /manager?key=ADMIN_KEY                                     the manager's page: prices, what visitors love, every request
//   GET  /enquiries?key=ADMIN_KEY                                   the requests, as JSON
//   POST /prices/set          {key: ADMIN_KEY, slug, price}          set a work's price ("" removes it: "on request")
//
// Prices are kept by each work's link name (the end of its share link), e.g. bal-hanuman → "₹ 4,50,000"; a work without one is
// shown "on request" (the advisor shares it). Everything is kept in the database (db.ts).
import type { IncomingMessage, ServerResponse } from "node:http";
import crypto from "node:crypto";
import { tzOf, theirTime, abroadTz, clean, isEmail, isPhone, ipOf, newId, cors, send, readBody, allow, notifyManager, mail, canMail, indiaTime, ADMIN_KEY, esc } from "./util";
import { matchesHtml, matchExists } from "./match";
import { q, one, isConflict } from "./db";
import { workOf, list as enquiries } from "./enquiry";
import { applicationsHtml, baseOf } from "./artists";
import { trustHtml, paymentsOn, DEPOSIT } from "./trust";

const HOLD_HOURS = Number(process.env.RESERVE_HOURS) || 48;
const HOURS = process.env.ADVISOR_HOURS || "10 am – 7 pm IST"; // when the advisor answers (shown to buyers)
const SLOT_TIMES = (process.env.VIEWING_TIMES || "11:00,13:00,15:00,17:00").split(",").map(s => s.trim()); // India time
const SLOT_DAYS = (process.env.VIEWING_DAYS || "1,2,3,4,5,6").split(",").map(Number); // 0 = Sunday … 6 = Saturday
const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

// ---- registered collectors ----
export type Collector = { id: string; name: string; email: string; phone: string };
export const collectorOf = async (key: unknown) => typeof key === "string" && key.length >= 32
  ? one<Collector>(`SELECT c.id, c.name, c.email, c.phone FROM collector_keys k JOIN collectors c ON c.id = k.collector_id WHERE k.key_hash = $1`, [hash(key)]) : undefined;
export const pricesAll = async () => Object.fromEntries((await q<{ slug: string; price: string }>(`SELECT slug, price FROM prices`)).map(r => [r.slug, r.price]));
export const priceOf = async (slug: string) => (await one<{ price: string }>(`SELECT price FROM prices WHERE slug = $1`, [slug]))?.price || "";

// ---- reservations: who holds a work now, if anyone ----
type Held = { id: string; until: string; slug: string; title: string; name: string; email: string; phone: string; collector_id: string };
export const reservedBy = (slug: string) => one<Held>(`SELECT r.id, r.until, r.slug, r.title, r.collector_id, c.name, c.email, c.phone FROM reservations r JOIN collectors c ON c.id = r.collector_id
  WHERE r.slug = $1 AND r.created_at <= now() AND r.until > now()`, [slug]);
const heldNow = async () => (await q<{ slug: string }>(`SELECT DISTINCT slug FROM reservations WHERE created_at <= now() AND until > now()`)).map(r => r.slug);

// ---- exchange rates, for showing prices to visitors abroad in their own currency (a guide; prices are set in rupees) ----
// From ExchangeRate-API's free daily rates (https://www.exchangerate-api.com, no key needed), fetched at most twice a day and kept
// in the database, so the gallery still has rates if the service is down. Visitors' browsers never call the service themselves.
const CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SAR", "QAR", "SGD", "HKD", "JPY", "CNY", "KRW", "AUD", "NZD", "CAD", "CHF", "SEK", "NOK", "DKK", "ZAR", "NPR", "LKR", "BDT", "MYR", "THB"];
let fx: { at: number; rates: Record<string, number> } | null = null, fxBusy: Promise<void> | null = null;
async function rates() {
  if (!fx) { const r = await one<{ fetched_at: Date; rates: Record<string, number> }>(`SELECT fetched_at, rates FROM exchange_rates WHERE id = 1`); if (r) fx = { at: +r.fetched_at, rates: r.rates } }
  if ((!fx || Date.now() - fx.at > 12 * 36e5) && !fxBusy) fxBusy = (async () => {
    try { const j: any = await (await fetch("https://open.er-api.com/v6/latest/INR")).json();
      if (j?.result === "success" && j.rates) { fx = { at: Date.now(), rates: Object.fromEntries(CURRENCIES.filter(c => typeof j.rates[c] === "number").map(c => [c, j.rates[c]])) };
        await q(`INSERT INTO exchange_rates (id, fetched_at, rates) VALUES (1, $1, $2) ON CONFLICT (id) DO UPDATE SET fetched_at = EXCLUDED.fetched_at, rates = EXCLUDED.rates`, [new Date(fx.at), fx.rates]) } }
    catch (e) { console.error("rates:", (e as Error).message) } finally { fxBusy = null } })();
  if (!fx && fxBusy) await fxBusy; // the very first time: wait for them
  return fx;
}

// ---- private-viewing slots (India time, the next 10 days, not within the next 3 hours, not already booked) ----
async function slots() {
  const booked = new Set((await q<{ slot: Date }>(`SELECT slot FROM viewings WHERE slot > now()`)).map(v => v.slot.toISOString())), out: { iso: string; label: string }[] = [], now = Date.now();
  for (let d = 0; d < 11; d++) {
    const day = new Date(now + d * 864e5), ymd = day.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), dow = new Date(ymd + "T12:00:00+05:30").getUTCDay();
    if (!SLOT_DAYS.includes(dow)) continue;
    for (const t of SLOT_TIMES) { const iso = new Date(`${ymd}T${t}:00+05:30`).toISOString(); if (Date.parse(iso) < now + 3 * 36e5 || booked.has(iso)) continue; out.push({ iso, label: indiaTime(iso) }) }
  }
  return out.slice(0, 24);
}

const W = (w: ReturnType<typeof workOf>) => (w ? `${w.title}${w.series ? ` (${w.series})` : ""}` : "");

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url || "/", "http://x"), p = url.pathname;
  const routes = ["/rates", "/callback", "/slots", "/viewing", "/collector/start", "/collector/verify", "/prices", "/prices/set", "/status", "/reserve", "/manager", "/enquiries", "/follow", "/stats"];
  if (!routes.includes(p)) return false;
  const okOrigin = cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return true }
  const ip = ipOf(req);

  // ---- for anyone ----
  if (p === "/status" && req.method === "GET") { send(res, 200, { ok: true, reserved: await heldNow(), hours: HOURS, payments: paymentsOn(), deposit: DEPOSIT }); return true }
  if (p === "/rates" && req.method === "GET") { const f = await rates(); send(res, f ? 200 : 503, f ? { ok: true, base: "INR", at: f.at, rates: f.rates, source: "ExchangeRate-API" } : { ok: false }); return true }
  if (p === "/slots" && req.method === "GET") { send(res, 200, { ok: true, slots: await slots() }); return true }

  // ---- the manager ----
  if (p === "/manager" || p === "/enquiries") {
    if (!ADMIN_KEY || url.searchParams.get("key") !== ADMIN_KEY) { send(res, 403, { ok: false, error: "not allowed" }); return true }
    const [enq, cbs, vws, rsv, cols] = await Promise.all([enquiries(),
      q(`SELECT id, created_at AS at, name, phone, when_text AS "when", work, likes, tz, match_id FROM callbacks`),
      q(`SELECT id, created_at AS at, name, phone, email, mode, slot, link, work, tz FROM viewings`),
      q(`SELECT r.id, r.created_at AS at, r.until, r.slug, r.title, c.name, c.email, c.phone FROM reservations r JOIN collectors c ON c.id = r.collector_id`),
      q(`SELECT id, created_at AS at, name, email, phone FROM collectors`)]);
    const all = [...enq.map(e => ({ kind: "Enquiry", ...e })), ...cbs.map(e => ({ kind: "Call back", ...e })), ...vws.map(e => ({ kind: "Private viewing", ...e })),
      ...rsv.map(e => ({ kind: "Reservation", ...e })), ...cols.map(e => ({ kind: "New collector", ...e }))].sort((a: any, b: any) => +new Date(b.at) - +new Date(a.at));
    if (p === "/enquiries") { send(res, 200, { ok: true, enquiries: all }); return true }
    // what visitors love, the last 30 days: from the anonymous statistics
    const [loved, visits] = await Promise.all([
      q<{ slug: string; opens: number; looks: number; secs: number; favs: number; walls: number; voice: number }>(`SELECT slug,
        count(*) FILTER (WHERE kind = 'open') AS opens, count(*) FILTER (WHERE kind = 'look') AS looks, coalesce(sum(value) FILTER (WHERE kind = 'look'), 0) AS secs,
        coalesce(sum(CASE WHEN value > 0 THEN 1 ELSE -1 END) FILTER (WHERE kind = 'fav'), 0) AS favs, count(*) FILTER (WHERE kind = 'wall') AS walls, count(*) FILTER (WHERE kind = 'voice') AS voice
        FROM visit_events WHERE at > now() - interval '30 days' GROUP BY slug`),
      one<{ n: number }>(`SELECT count(DISTINCT session) AS n FROM visit_events WHERE at > now() - interval '30 days'`)]);
    loved.sort((a, b) => (b.opens * 3 + b.looks + b.favs * 5 + b.walls * 4) - (a.opens * 3 + a.looks + a.favs * 5 + a.walls * 4)).splice(30);
    const follows = await q(`SELECT f.created_at AS at, c.name, c.email, f.series FROM follows f JOIN collectors c ON c.id = f.collector_id ORDER BY f.created_at DESC`);
    const prices = await q<{ slug: string; price: string; updated_at: Date }>(`SELECT slug, price, updated_at FROM prices ORDER BY slug`);
    const nVisits = visits?.n || 0, named = (w: string) => w.split("-").map(x => x.charAt(0).toUpperCase() + x.slice(1)).join(" "); // a work's link name, read as its title
    const statRows = loved.map(v => `<tr><td>${esc(named(v.slug))}</td><td>${v.opens}</td><td>${v.looks}${v.looks ? ` <small>(${Math.round(v.secs / v.looks)} s each)</small>` : ""}</td><td>${Math.max(0, v.favs)}</td><td>${v.walls}</td><td>${v.voice}</td></tr>`).join("");
    const rows = all.map((e: any) => `<tr><td>${esc(indiaTime(e.at))}</td><td><b>${esc(e.kind)}</b></td><td>${esc(e.work?.title || e.title || e.topic || "")}</td><td>${esc(e.name)}</td>
      <td>${e.phone ? `<a href="tel:${esc(e.phone)}">${esc(e.phone)}</a>` : ""}${e.email ? `<br><a href="mailto:${esc(e.email)}">${esc(e.email)}</a>` : ""}</td>
      <td>${esc(e.when || (e.slot ? indiaTime(e.slot) + (e.mode === "video" ? " · video call" : " · at the Art House") : "") || (e.until ? "held until " + indiaTime(e.until) : "") || e.message || "")}${e.likes?.length ? `<br><small>Also saved: ${esc(e.likes.join(", "))}</small>` : ""}${abroadTz(e.tz) ? `<br><small>Their time zone: ${esc(e.tz)}</small>` : ""}${e.link ? `<br><a href="${esc(e.link)}">${esc(e.link)}</a>` : ""}${e.match_id ? `<br><a href="#m-${esc(e.match_id)}">What they told the advisor</a>` : ""}</td></tr>`).join("");
    const K = JSON.stringify(ADMIN_KEY);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
    res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Requests · Anjaan’s Art House</title>
<style>body{font:15px Georgia,serif;margin:24px;color:#1c1c1c;background:#f6f4ef}h1{font-weight:400}table{border-collapse:collapse;width:100%;background:#fff}td,th{border-bottom:1px solid #e3ded4;padding:10px;text-align:left;vertical-align:top}th{font:11px sans-serif;letter-spacing:.15em;text-transform:uppercase;color:#7a6a4a}a{color:#7a5a20}
.decide{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin:10px 0 16px}.decide input{font:14px Georgia,serif;padding:6px}.decide button{padding:8px 18px;background:#1c1c1c;color:#fff;border:0;cursor:pointer}td button.rm{background:none;border:0;color:#a33;cursor:pointer;text-decoration:underline}</style>
<h1>What visitors love</h1><p>The last 30 days: ${nVisits} ${nVisits === 1 ? "visit" : "visits"}. Opened = story panel opened; looked = stood before it 4 s or more; saved = in favourites; on a wall = tried on a wall; listened = played the artist's voice.</p>
<table><tr><th>Work</th><th>Opened</th><th>Looked</th><th>Saved</th><th>On a wall</th><th>Listened</th></tr>${statRows || '<tr><td colspan="6">No visits yet.</td></tr>'}</table>
${follows.length ? `<h1>Collectors following a series</h1><table><tr><th>When</th><th>Name</th><th>Email</th><th>Series</th></tr>${follows.map((f: any) => `<tr><td>${esc(indiaTime(f.at))}</td><td>${esc(f.name)}</td><td><a href="mailto:${esc(f.email)}">${esc(f.email)}</a></td><td>${esc(f.series)}</td></tr>`).join("")}</table>` : ""}
<h1>Requests from the gallery</h1><p>${all.length} in all, newest first.</p><table><tr><th>When</th><th>What</th><th>Work</th><th>Name</th><th>Contact</th><th>Details</th></tr>${rows}</table>
<h1>Prices</h1><p>Shown only to registered collectors. Use each work’s link name (the end of its share link, e.g. <i>bal-hanuman</i>). A work without a price is shown “on request”.</p>
<form id="price" class="decide"><label>Link name <input name="slug" required placeholder="bal-hanuman"></label><label>Price <input name="price" required placeholder="₹ 4,50,000"></label><button>Save price</button></form>
${prices.length ? `<table><tr><th>Work</th><th>Price</th><th>Changed</th><th></th></tr>${prices.map(r => `<tr><td>${esc(r.slug)}</td><td>${esc(r.price)}</td><td>${esc(indiaTime(r.updated_at))}</td><td><button class="rm" data-slug="${esc(r.slug)}">Remove</button></td></tr>`).join("")}</table>` : ""}
<script>const setPrice=async(slug,price)=>{const r=await fetch('/prices/set',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:${K},slug,price})}),j=await r.json().catch(()=>({}));if(j.ok)location.reload();else alert(j.error||'Could not save that.')};
 document.getElementById('price').onsubmit=e=>{e.preventDefault();setPrice(e.target.slug.value.trim().toLowerCase(),e.target.price.value.trim())};
 document.querySelectorAll('button.rm[data-slug]').forEach(b=>b.onclick=()=>{if(confirm('Remove the price of '+b.dataset.slug+'? It will show “on request”.'))setPrice(b.dataset.slug,'')})</script>
${await matchesHtml()}
${await applicationsHtml(ADMIN_KEY, baseOf(req))}
${await trustHtml(ADMIN_KEY)}`);
    return true;
  }

  if (req.method !== "POST") { send(res, 405, { ok: false }); return true }
  let b: any; try { b = await readBody(req) } catch { send(res, 400, { ok: false, error: "Could not read the form." }); return true }
  const bad = (m: string, code = 400) => { send(res, code, { ok: false, error: m }); return true };

  // ---- the manager sets a price (from the manager's page, served from here: the key is the lock) ----
  if (p === "/prices/set") {
    if (!ADMIN_KEY || b?.key !== ADMIN_KEY) return bad("not allowed", 403);
    const slug = clean(b.slug, 80).toLowerCase(), price = clean(b.price, 40);
    if (!/^[a-z0-9-]{2,80}$/.test(slug)) return bad("That link name doesn’t look right (small letters, numbers and dashes).");
    if (price) await q(`INSERT INTO prices (slug, price) VALUES ($1, $2) ON CONFLICT (slug) DO UPDATE SET price = EXCLUDED.price, updated_at = now()`, [slug, price]);
    else await q(`DELETE FROM prices WHERE slug = $1`, [slug]);
    send(res, 200, { ok: true }); return true;
  }

  if (!okOrigin) { send(res, 403, { ok: false, error: "not allowed" }); return true }
  if (clean(b?.website, 200)) { send(res, 200, { ok: true }); return true } // robots

  // ---- anonymous statistics: which works people open, stand before, save, try on a wall, or listen to (no names or addresses kept) ----
  if (p === "/stats") {
    if (!allow("stats", ip, 30, 60 * 1000)) { send(res, 429, { ok: false }); return true }
    const sid = clean(b.s, 24), kinds = new Set(["open", "look", "fav", "wall", "voice"]), ev: [string, string, number][] = [];
    for (const e of Array.isArray(b.e) ? b.e.slice(0, 200) : []) {
      const [w, k, v] = Array.isArray(e) ? e : [];
      if (typeof w !== "string" || !/^[a-z0-9-]{1,80}$/.test(w) || !kinds.has(k)) continue;
      ev.push([w, k, Math.max(-1, Math.min(3600, Math.round(Number(v) || 0)))]);
    }
    if (ev.length) await q(`INSERT INTO visit_events (session, slug, kind, value) SELECT $1, * FROM unnest($2::text[], $3::text[], $4::int[])`, [sid, ev.map(e => e[0]), ev.map(e => e[1]), ev.map(e => e[2])]);
    send(res, 200, { ok: true }); return true;
  }

  // ---- a call back ----
  if (p === "/callback") {
    if (!allow("callback", ip, 5, 15 * 60 * 1000)) return bad("Too many requests just now. Please try again a little later.", 429);
    const name = clean(b.name, 80), phone = clean(b.phone, 30), when = clean(b.when, 60) || "As soon as possible", w = workOf(b), tz = tzOf(b.tz);
    if (name.length < 2) return bad("Please write your name.");
    if (!isPhone(phone)) return bad("Please give a phone number we can call you on.");
    const likes = (Array.isArray(b.likes) ? b.likes : []).slice(0, 20).map((x: unknown) => clean(x, 120)).filter(Boolean);
    const matchId = clean(b.match, 40), talked = await matchExists(matchId).catch(() => false); // they first talked with the advisor about what they are looking for
    await q(`INSERT INTO callbacks (id, name, phone, when_text, work, likes, tz, ip, match_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [newId(), name, phone, when, w, JSON.stringify(likes), tz, ip, talked ? matchId : null]);
    await notifyManager(`📞 Call back requested — ${name}`, [`Call:    ${phone}`, `When:    ${when}${abroadTz(tz) ? " (their time)" : ""}`, abroadTz(tz) ? `Their time now: ${theirTime(Date.now(), tz)}` : "", w ? `About:   ${W(w)}` : "", w?.url ? `Link:    ${w.url}` : "", likes.length ? `Also saved: ${likes.join(", ")}` : "",
      talked ? `They told the online advisor what they are looking for: see “What visitors are looking for” on the manager page.` : ""].filter(Boolean));
    send(res, 200, { ok: true, hours: HOURS }); return true;
  }

  // ---- a private viewing (the database refuses a slot that is already booked) ----
  if (p === "/viewing") {
    if (!allow("viewing", ip, 4, 60 * 60 * 1000)) return bad("Too many bookings just now. Please try again a little later.", 429);
    const name = clean(b.name, 80), phone = clean(b.phone, 30), email = clean(b.email, 120), mode = b.mode === "video" ? "video" : "visit", slot = clean(b.slot, 40), w = workOf(b), tz = tzOf(b.tz), abroad = abroadTz(tz);
    if (name.length < 2) return bad("Please write your name.");
    if (!isPhone(phone)) return bad("Please give a phone number.");
    if (email && !isEmail(email)) return bad("That email address doesn’t look right.");
    if (mode === "video" && !email) return bad("Please give your email, so we can send you the video-call link.");
    if (!(await slots()).some(s => s.iso === slot)) return bad("That time has just been taken. Please choose another.", 409);
    const link = mode === "video" ? `https://meet.jit.si/AnjaansArtHouse-${crypto.randomBytes(5).toString("hex")}` : "";
    try { await q(`INSERT INTO viewings (id, name, phone, email, mode, slot, link, work, tz, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [newId(), name, phone, email, mode, slot, link, w, tz, ip]) }
    catch (e) { if (isConflict(e)) return bad("That time has just been taken. Please choose another.", 409); throw e }
    const when = indiaTime(slot), where = mode === "video" ? `Video call: ${link}` : "At Anjaan’s Art House, Bhopal";
    await notifyManager(`🖼 Private viewing booked — ${name}`, [`When:    ${when} (India time)`, abroad ? `Their time: ${theirTime(slot, tz)}` : "", `Where:   ${where}`, `Call:    ${phone}`, email ? `Email:   ${email}` : "", w ? `Work:    ${W(w)}` : ""].filter(Boolean), email);
    if (email) try { await mail(email, "Your private viewing · Anjaan’s Art House", [`Dear ${name},`, "", `Thank you for booking a private viewing${w ? ` of “${w.title}”` : ""}.`, "",
      `When:   ${abroad ? `${theirTime(slot, tz)}, which is ${when} in India` : `${when} (India time)`}`, `Where:  ${where}`, "", "Your advisor will call you beforehand to confirm.", "", "Anjaan’s Art House, Bhopal"].join("\n")) } catch (err) { console.error("email:", (err as Error).message) }
    send(res, 200, { ok: true, when, link, confirmation: !!email && canMail() }); return true;
  }

  // ---- becoming a registered collector: a code by email, then a key ----
  if (p === "/collector/start") {
    const name = clean(b.name, 80), email = clean(b.email, 120).toLowerCase(), phone = clean(b.phone, 30);
    if (name.length < 2) return bad("Please write your name.");
    if (!isEmail(email)) return bad("Please give your email address.");
    if (!isPhone(phone)) return bad("Please give your mobile number.");
    if (!allow("code-ip", ip, 6, 60 * 60 * 1000) || !allow("code-mail", email, 3, 15 * 60 * 1000)) return bad("Too many codes requested. Please wait a few minutes.", 429);
    const code = String(crypto.randomInt(100000, 1000000));
    await q(`INSERT INTO login_codes (email, code_hash, name, phone, expires_at, tries) VALUES ($1, $2, $3, $4, now() + interval '10 minutes', 0)
      ON CONFLICT (email) DO UPDATE SET code_hash = EXCLUDED.code_hash, name = EXCLUDED.name, phone = EXCLUDED.phone, expires_at = EXCLUDED.expires_at, tries = 0`, [email, hash(email + ":" + code), name, phone]);
    let sent = false;
    try { sent = await mail(email, `${code} is your code · Anjaan’s Art House`, [`Dear ${name},`, "", `Your code is ${code}. It is valid for 10 minutes.`, "",
      "Enter it in the gallery to complete your registration as a collector of Anjaan’s Art House.", "", "If you did not ask for this, you can ignore this email."].join("\n")) } catch (err) { console.error("email:", (err as Error).message) }
    if (!sent) console.log(`collector code for ${email}: ${code} (email not set up)`);
    // email not set up yet: on your own computer (or with DEV_CODES=1) the page is given the code, so registering can be tried; never on the live server
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(String(req.headers.host || ""));
    send(res, 200, { ok: true, ...((process.env.DEV_CODES === "1" || local) && !sent ? { devCode: code } : {}) }); return true;
  }
  if (p === "/collector/verify") {
    const email = clean(b.email, 120).toLowerCase(), code = clean(b.code, 10);
    const pen = await one<{ code_hash: string; name: string; phone: string; live: boolean; tries: number }>(
      `UPDATE login_codes SET tries = tries + 1 WHERE email = $1 RETURNING code_hash, name, phone, expires_at > now() AS live, tries`, [email]);
    if (!pen || !pen.live) return bad("That code has expired. Please ask for a new one.");
    if (pen.tries > 5) { await q(`DELETE FROM login_codes WHERE email = $1`, [email]); return bad("Too many tries. Please ask for a new code.", 429) }
    if (hash(email + ":" + code) !== pen.code_hash) return bad("That code isn’t right. Please check the email and try again.");
    await q(`DELETE FROM login_codes WHERE email = $1`, [email]);
    // one collector per email (their name and phone kept up to date); this browser gets its own key
    const c = await one<Collector & { fresh: boolean }>(`INSERT INTO collectors (id, name, email, phone) VALUES ($1, $2, $3, $4)
      ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, phone = EXCLUDED.phone RETURNING id, name, email, phone, (xmax = 0) AS fresh`, [newId(), pen.name, email, pen.phone]);
    const key = crypto.randomBytes(24).toString("hex");
    await q(`INSERT INTO collector_keys (key_hash, collector_id) VALUES ($1, $2)`, [hash(key), c!.id]);
    if (c!.fresh) await notifyManager(`✨ New registered collector — ${c!.name}`, [`Email:   ${email}`, `Mobile:  ${c!.phone}`]);
    send(res, 200, { ok: true, key, name: c!.name, prices: await pricesAll() }); return true; // the prices come straight back: shown the moment the code is right
  }

  // ---- for registered collectors ----
  const col = await collectorOf(b.key);
  if (p === "/prices") {
    if (!col) return bad("Please register as a collector to view prices.", 401);
    send(res, 200, { ok: true, prices: await pricesAll(), name: col.name, holdHours: HOLD_HOURS }); return true;
  }
  if (p === "/follow") {
    if (!col) return bad("Please register as a collector first.", 401);
    const series = clean(b.series, 120); if (!series) return bad("Which series?");
    await q(`INSERT INTO follows (collector_id, series) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [col.id, series]);
    send(res, 200, { ok: true }); return true;
  }
  if (p === "/reserve") {
    if (!col) return bad("Please register as a collector to reserve a work.", 401);
    const w = workOf(b), tz = tzOf(b.tz), abroad = abroadTz(tz); if (!w || !w.slug) return bad("Which work would you like to reserve?");
    if (!allow("reserve", col.email, 3, 24 * 36e5)) return bad("You have reserved several works today. Your advisor will be in touch about them first.", 429);
    const taken = () => bad("This work has just been reserved by another collector. Your advisor can tell you about similar works.", 409);
    let held = await reservedBy(w.slug);
    if (held && held.collector_id !== col.id) return taken();
    if (!held) {
      // the database refuses an overlapping hold, so two collectors reserving at the same moment cannot both win
      try { held = await one<Held>(`INSERT INTO reservations (id, until, slug, title, url, collector_id) VALUES ($1, now() + make_interval(hours => $2), $3, $4, $5, $6)
          RETURNING id, until, slug, title, collector_id, $7::text AS name, $8::text AS email, $9::text AS phone`, [newId(), HOLD_HOURS, w.slug, w.title, w.url, col.id, col.name, col.email, col.phone]) }
      catch (e) { if (isConflict(e)) return taken(); throw e }
      const price = (await priceOf(w.slug)) || "on request";
      await notifyManager(`🔴 Reserved — “${w.title}” for ${col.name}`, [`Price:   ${price}`, `Held until ${indiaTime(held!.until)} (India time)`, `Call:    ${col.phone}`, `Email:   ${col.email}`, w.url ? `Link:    ${w.url}` : ""].filter(Boolean), col.email);
    }
    const until = new Date(held!.until).toISOString();
    try { await mail(col.email, `Reserved for you: “${w.title}” · Anjaan’s Art House`, [`Dear ${col.name},`, "", `“${w.title}” is reserved for you until ${abroad ? `${theirTime(until, tz)}, which is ${indiaTime(until)} in India` : `${indiaTime(until)} (India time)`}.`, "",
      "Your advisor will call you to confirm the details, payment and delivery.", "", "Anjaan’s Art House, Bhopal"].join("\n")) } catch (err) { console.error("email:", (err as Error).message) }
    send(res, 200, { ok: true, until, untilText: indiaTime(until), hours: HOURS }); return true;
  }
  return bad("not found", 404);
}

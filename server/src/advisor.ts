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
//   (the manager's page, /admin?key=ADMIN_KEY, is the admin panel: admin.ts)
//   GET  /enquiries?key=ADMIN_KEY                                   the requests, as JSON
//   POST /prices/set          {key: ADMIN_KEY, slug, price}          set a work's price ("" removes it: "on request")
//
// Prices are kept by each work's link name (the end of its share link), e.g. bal-hanuman → "₹ 4,50,000"; a work without one is
// shown "on request" (the advisor shares it). Everything is kept in the database (db.ts).
import type { IncomingMessage, ServerResponse } from "node:http";
import crypto from "node:crypto";
import { tzOf, theirTime, abroadTz, clean, isEmail, isPhone, ipOf, newId, cors, send, readBody, allow, notifyManager, mail, canMail, indiaTime, ADMIN_KEY } from "./util";
import { matchExists } from "./match";
import { q, one, isConflict } from "./db";
import { workOf, list as enquiries } from "./enquiry";
import { paymentsOn, DEPOSIT } from "./trust";
import { visitSeen } from "./admin";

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
  const routes = ["/rates", "/callback", "/slots", "/viewing", "/collector/start", "/collector/verify", "/prices", "/prices/set", "/status", "/reserve", "/enquiries", "/follow", "/stats"];
  if (!routes.includes(p)) return false;
  const okOrigin = cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return true }
  const ip = ipOf(req);

  // ---- for anyone ----
  if (p === "/status" && req.method === "GET") { send(res, 200, { ok: true, reserved: await heldNow(), hours: HOURS, payments: paymentsOn(), deposit: DEPOSIT }); return true }
  if (p === "/rates" && req.method === "GET") { const f = await rates(); send(res, f ? 200 : 503, f ? { ok: true, base: "INR", at: f.at, rates: f.rates, source: "ExchangeRate-API" } : { ok: false }); return true }
  if (p === "/slots" && req.method === "GET") { send(res, 200, { ok: true, slots: await slots() }); return true }

  // ---- the requests, as JSON (the manager's own page is the admin panel, admin.ts) ----
  if (p === "/enquiries") {
    if (!ADMIN_KEY || url.searchParams.get("key") !== ADMIN_KEY) { send(res, 403, { ok: false, error: "not allowed" }); return true }
    const [enq, cbs, vws, rsv, cols] = await Promise.all([enquiries(),
      q(`SELECT id, created_at AS at, name, phone, when_text AS "when", work, likes, tz, match_id FROM callbacks`),
      q(`SELECT id, created_at AS at, name, phone, email, mode, slot, link, work, tz FROM viewings`),
      q(`SELECT r.id, r.created_at AS at, r.until, r.slug, r.title, c.name, c.email, c.phone FROM reservations r JOIN collectors c ON c.id = r.collector_id`),
      q(`SELECT id, created_at AS at, name, email, phone FROM collectors`)]);
    const all = [...enq.map(e => ({ kind: "Enquiry", ...e })), ...cbs.map(e => ({ kind: "Call back", ...e })), ...vws.map(e => ({ kind: "Private viewing", ...e })),
      ...rsv.map(e => ({ kind: "Reservation", ...e })), ...cols.map(e => ({ kind: "New collector", ...e }))].sort((a: any, b: any) => +new Date(b.at) - +new Date(a.at));
    send(res, 200, { ok: true, enquiries: all }); return true;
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
    if (/^[a-z0-9]{6,24}$/.test(sid)) await visitSeen(sid, b.v); // the visit itself: arrived (once), and still here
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
      talked ? `They told the online advisor what they are looking for: see Visitors → “What visitors are looking for” in the admin panel.` : ""].filter(Boolean));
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

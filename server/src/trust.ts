// Trust for buyers far away: every painting has a registry number; a sold work gets a numbered Certificate of Authenticity with a
// private check code that anyone can verify in the gallery; and a reserved work can be secured with a 20% deposit through
// Razorpay (cards from India and abroad, UPI, net banking), the rest before shipping. Without Razorpay keys the deposit stays
// off and the advisor sends bank details with the invoice.
//   POST /certificate/issue   {key: ADMIN_KEY, slug, title, year, medium, size, buyer, country, date}   (from the manager's page)
//   GET  /certificate/<no>    ?key=ADMIN_KEY: the certificate, ready to print and sign
//   GET  /verify              ?no=…&code=…: is this certificate genuine? (no buyer's name is ever shown)
//   POST /pay/deposit         {key: collector key, slug}: a Razorpay order for 20% of the price of a work they have reserved
//   POST /pay/verify          {order, payment, signature}: Razorpay's confirmation, checked with the secret
// Settings: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, DEPOSIT_PERCENT (20), SITE_URL (the gallery's address, printed on certificates).
import type { IncomingMessage, ServerResponse } from "node:http";
import crypto from "node:crypto";
import { ADMIN_KEY, clean, ipOf, cors, send, readBody, allow, notifyManager, mail, indiaTime } from "./util";
import { collectorOf, reservedBy, priceOf } from "./advisor";
import { q, one, isConflict } from "./db";

const RZP_ID = process.env.RAZORPAY_KEY_ID || "", RZP_SECRET = process.env.RAZORPAY_KEY_SECRET || "";
export const DEPOSIT = Math.max(1, Math.min(100, Number(process.env.DEPOSIT_PERCENT) || 20));
export const paymentsOn = () => !!(RZP_ID && RZP_SECRET);
const SITE = (process.env.SITE_URL || "").replace(/\/$/, "");
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

// a painting's registry number, from its link name: the same everywhere (the gallery page works it out the same way)
export function registryNo(slug: string) {
  let h = 0x811c9dc5; for (const ch of slug) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193) >>> 0 }
  const A = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; let s = ""; for (let i = 0; i < 6; i++) { s += A[h & 31]; h >>>= 5 }
  return "AAH-" + s;
}

export type Cert = { no: string; code: string; at: Date; slug: string; registry: string; title: string; year: string; medium: string; size: string; buyer: string; country: string; date: string };
const CERT = `no, code, created_at AS at, slug, registry, title, year, medium, size, buyer, country, to_char(sale_date, 'YYYY-MM-DD') AS date`;
const certOf = (no: string) => one<Cert>(`SELECT ${CERT} FROM certificates WHERE no = $1`, [no]);
// the next number this year (if two are issued at the same instant, the second simply takes the number after)
const nextNo = async (tries = 0): Promise<string> => { const y = new Date().getFullYear(), r = await one<{ n: number }>(`SELECT count(*) AS n FROM certificates WHERE no LIKE $1`, [`AAH-C-${y}-%`]);
  return `AAH-C-${y}-${String((r?.n || 0) + 1 + tries).padStart(4, "0")}` };
const newCode = () => { const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; return Array.from(crypto.randomBytes(8), b => A[b % 32]).join("") };
const priceInr = (s: string) => { const m = String(s || "").replace(/[,\s]/g, "").match(/(\d+(?:\.\d+)?)(l|lakh|cr|crore)?/i); if (!m) return 0; let v = +m[1]; if (/^l/i.test(m[2] || "")) v *= 1e5; if (/^c/i.test(m[2] || "")) v *= 1e7; return v };

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url || "/", "http://x"), p = url.pathname, admin = () => !!ADMIN_KEY && url.searchParams.get("key") === ADMIN_KEY;

  // ---- the certificate itself, to print (manager only) ----
  const cm = p.match(/^\/certificate\/(AAH-C-\d{4}-\d{4})$/);
  if (cm && req.method === "GET") {
    const c = admin() ? await certOf(cm[1]) : undefined; if (!c) { res.writeHead(404); res.end(); return true }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }); res.end(certificateHtml(c)); return true;
  }
  // ---- is this certificate genuine? ----
  if (p === "/verify" && req.method === "GET") {
    cors(req, res);
    if (!allow("verify", ipOf(req), 30, 10 * 60 * 1000)) { send(res, 429, { ok: false, error: "Too many checks just now. Please try again in a few minutes." }); return true }
    const no = clean(url.searchParams.get("no"), 20).toUpperCase(), code = clean(url.searchParams.get("code"), 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const c = await certOf(no), real = !!c && c.code === code;
    send(res, 200, real ? { ok: true, genuine: true, no: c!.no, registry: c!.registry, title: c!.title, year: c!.year, medium: c!.medium, size: c!.size, artist: "Anjaan Vivek", issued: c!.date }
      : { ok: true, genuine: false }); return true;
  }
  if (!["/certificate/issue", "/pay/deposit", "/pay/verify"].includes(p)) return false;
  const okOrigin = cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return true }
  if (req.method !== "POST") { send(res, 405, { ok: false }); return true }
  const bad = (error: string, code = 400) => { send(res, code, { ok: false, error }); return true };
  let b: any; try { b = await readBody(req) } catch { return bad("Could not read that.") }

  // ---- the manager issues a certificate ----
  if (p === "/certificate/issue") {
    if (!ADMIN_KEY || b?.key !== ADMIN_KEY) return bad("not allowed", 403);
    const slug = clean(b.slug, 80).toLowerCase(), title = clean(b.title, 160);
    if (!title) return bad("Which work? Please give its title.");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(clean(b.date, 10)) ? clean(b.date, 10) : new Date().toISOString().slice(0, 10), code = newCode();
    for (let t = 0; t < 5; t++) { const no = await nextNo(t);
      try { await q(`INSERT INTO certificates (no, code, slug, registry, title, year, medium, size, buyer, country, sale_date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [no, code, slug, slug ? registryNo(slug) : "", title, clean(String(b.year ?? ""), 4), clean(b.medium, 80), clean(b.size, 80), clean(b.buyer, 120), clean(b.country, 80), date]);
        send(res, 200, { ok: true, no, code }); return true }
      catch (e) { if (!isConflict(e)) throw e } }
    return bad("Could not number the certificate just now. Please try again.", 503);
  }

  if (!okOrigin) return bad("not allowed", 403);
  // ---- a 20% deposit for a work this collector has reserved ----
  if (p === "/pay/deposit") {
    if (!paymentsOn()) return bad("Online payment is not available yet. Your advisor will send you the bank details.", 503);
    const col = await collectorOf(b.key); if (!col) return bad("Please register as a collector first.", 401);
    const slug = clean(b.slug, 80), held = await reservedBy(slug);
    if (!held || held.collector_id !== col.id) return bad("Please reserve this work first.", 409);
    const price = priceInr(await priceOf(slug));
    if (!price) return bad("Your advisor will confirm the price with you before you pay.", 409);
    if (!allow("pay", col.email, 10, 60 * 60 * 1000)) return bad("Please wait a few minutes before trying again.", 429);
    const amount = Math.round(price * DEPOSIT / 100) * 100; // in paise
    const r = await fetch("https://api.razorpay.com/v1/orders", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${RZP_ID}:${RZP_SECRET}`).toString("base64") },
      body: JSON.stringify({ amount, currency: "INR", receipt: `dep-${Date.now().toString(36)}`, notes: { work: held.title, slug, collector: col.email, kind: `${DEPOSIT}% deposit` } }) }).catch(() => null);
    const o: any = r && r.ok ? await r.json() : null; if (!o?.id) { console.error("razorpay order:", r?.status); return bad("Payment could not be started just now. Please try again, or ask your advisor.", 502) }
    await q(`INSERT INTO payments (order_id, slug, title, collector_id, amount_paise) VALUES ($1, $2, $3, $4, $5)`, [o.id, slug, held.title, col.id, amount]);
    send(res, 200, { ok: true, order: o.id, amount, currency: "INR", keyId: RZP_ID, percent: DEPOSIT, name: col.name, email: col.email, phone: col.phone, title: held.title }); return true;
  }
  // ---- Razorpay says it is paid: check its signature with our secret before believing it ----
  if (p === "/pay/verify") {
    if (!paymentsOn()) return bad("Online payment is not available.", 503);
    const order = clean(b.order, 40), payment = clean(b.payment, 40), sig = clean(b.signature, 128);
    const rec = await one<{ status: string; amount: number; title: string; name: string; email: string; phone: string }>(`SELECT p.status, p.amount_paise AS amount, p.title, c.name, c.email, c.phone
      FROM payments p JOIN collectors c ON c.id = p.collector_id WHERE p.order_id = $1`, [order]); if (!rec) return bad("Unknown payment.", 404);
    const want = crypto.createHmac("sha256", RZP_SECRET).update(`${order}|${payment}`).digest("hex");
    if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return bad("The payment could not be confirmed. If money was taken, your advisor will sort it out at once.", 400);
    const rupees = "₹ " + (rec.amount / 100).toLocaleString("en-IN");
    // marked paid once only: a second confirmation of the same payment says so again and records nothing twice
    const now = await one(`UPDATE payments SET status = 'paid', payment_id = $2, paid_at = now() WHERE order_id = $1 AND status = 'created' RETURNING order_id`, [order, payment]);
    if (!now) { send(res, 200, { ok: true, amount: rupees }); return true }
    await notifyManager(`💳 Deposit paid — “${rec.title}” by ${rec.name}`, [`Amount:  ${rupees} (${DEPOSIT}% deposit)`, `Payment: ${payment}`, `Call:    ${rec.phone}`, `Email:   ${rec.email}`], rec.email);
    try { await mail(rec.email, `Deposit received: “${rec.title}” · Anjaan’s Art House`, [`Dear ${rec.name},`, "", `Thank you. We have received your deposit of ${rupees} for “${rec.title}”. The work is now held for you.`, "",
      "Your advisor will be in touch to arrange the balance and the insured delivery.", "", "Anjaan’s Art House, Bhopal"].join("\n")) } catch (e) { console.error("email:", (e as Error).message) }
    send(res, 200, { ok: true, amount: rupees }); return true;
  }
  return false;
}

// the certificate, on one A4 page: printed, then signed by hand by the artist
// sample: the sample shown to visitors (legal.ts): marked SAMPLE across the page, no print button
export function certificateHtml(c: Cert, sample = false) {
  const d = new Date(c.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return `<!doctype html><meta charset="utf-8"><title>${esc(c.no)} · Certificate of Authenticity</title>
<style>@page{size:A4;margin:0}body{margin:0;background:#e9e5dc;font-family:Georgia,'Times New Roman',serif;color:#1c1a17;font-variant-numeric:lining-nums}
.page{width:210mm;height:297mm;box-sizing:border-box;margin:0 auto;background:#fbf8f1;padding:22mm 24mm;position:relative}.frame{position:absolute;inset:10mm;border:1px solid #b08d3c;outline:1px solid #b08d3c;outline-offset:3mm}
.top{text-align:center;letter-spacing:.32em;font:12px Georgia;text-transform:uppercase;color:#8a6d2e;margin-top:8mm}h1{text-align:center;font-weight:400;font-size:34px;margin:10mm 0 2mm;letter-spacing:.04em}
.sub{text-align:center;font-style:italic;color:#555;margin-bottom:12mm}.lead{font-size:16px;line-height:1.7;text-align:center;margin:0 10mm 10mm}
table{width:100%;border-collapse:collapse;font-size:15px}td{padding:7px 0;border-bottom:1px solid #e3dccb;vertical-align:top}td:first-child{width:38%;color:#7a6a4a;font:11px sans-serif;letter-spacing:.14em;text-transform:uppercase;padding-top:10px}
.sign{display:flex;justify-content:space-between;margin-top:22mm}.sign div{width:44%;border-top:1px solid #1c1a17;padding-top:6px;font-size:13px;color:#555}
.ver{position:absolute;left:24mm;right:24mm;bottom:20mm;font:12px/1.6 sans-serif;color:#555;text-align:center}.ver b{color:#1c1a17;letter-spacing:.08em}
@media print{body{background:none}.page{margin:0}.noprint{display:none}}.noprint{text-align:center;padding:14px;font:14px sans-serif}
.wm{position:absolute;left:0;right:0;top:44%;text-align:center;font:700 120px Georgia,serif;letter-spacing:.2em;color:rgba(176,141,60,.16);transform:rotate(-24deg);pointer-events:none}
.page{max-width:100%}@media (max-width:800px){.page{width:auto;height:auto;min-height:297mm;padding:18mm 12mm 60mm}.wm{font-size:64px}}</style>
${sample ? `<meta name="viewport" content="width=device-width,initial-scale=1"><p class="noprint">A <b>sample</b>: every original sold comes with a certificate like this, numbered, printed on fine paper and signed by hand by the artist. Its number and check code can be checked by anyone, in the gallery under <i>Verify a certificate</i>.</p>`
  : `<p class="noprint"><button onclick="print()">Print this certificate</button> · print on good paper, then have the artist sign it.</p>`}
<div class="page"><div class="frame"></div>${sample ? `<div class="wm">SAMPLE</div>` : ""}<div class="top">Anjaan’s Art House · Bhopal</div><h1>Certificate of Authenticity</h1><div class="sub">No. ${esc(c.no)}</div>
<p class="lead">This certifies that the work described below is an original work created by the artist <b>Anjaan Vivek</b>, and that it is authentic.</p>
<table><tr><td>Title</td><td>${esc(c.title)}</td></tr>${c.year ? `<tr><td>Year</td><td>${esc(c.year)}</td></tr>` : ""}${c.medium ? `<tr><td>Medium</td><td>${esc(c.medium)}</td></tr>` : ""}${c.size ? `<tr><td>Size</td><td>${esc(c.size)}</td></tr>` : ""}
${c.registry ? `<tr><td>Registry number</td><td>${esc(c.registry)}</td></tr>` : ""}${c.buyer ? `<tr><td>Issued to</td><td>${esc(c.buyer)}${c.country ? `, ${esc(c.country)}` : ""}</td></tr>` : ""}<tr><td>Date of issue</td><td>${esc(d)}</td></tr></table>
<div class="sign"><div>Anjaan Vivek, the artist</div><div>For Anjaan’s Art House</div></div>
<div class="ver">To check this certificate, open ${SITE ? `<b>${esc(SITE)}</b>` : "the Anjaan’s Art House website"} and choose <i>Verify a certificate</i>.<br>Certificate number <b>${esc(c.no)}</b> · check code <b>${esc(c.code.replace(/(.{4})/, "$1-"))}</b></div></div>`;
}

// the manager's page: issue a certificate; the certificates issued; deposits paid
export async function trustHtml(key: string) {
  const list = await q<Cert>(`SELECT ${CERT} FROM certificates ORDER BY created_at DESC`), k = encodeURIComponent(key);
  const pays = await q(`SELECT p.paid_at AS at, p.title, c.name, c.email, p.amount_paise AS amount, p.payment_id AS payment FROM payments p JOIN collectors c ON c.id = p.collector_id WHERE p.status = 'paid' ORDER BY p.paid_at DESC`);
  return `<h1>Certificates of Authenticity</h1><p>Issue one when a work is sold. Print it, have the artist sign it, and send it with the work. Anyone can check it in the gallery (<i>Verify a certificate</i>) with its number and check code; the buyer’s name is never shown there.</p>
<form id="issue" class="decide"><label>Title <input name="title" required></label><label>Link name <input name="slug" placeholder="e.g. bal-hanuman (end of its share link)"></label><label>Year <input name="year" size="5"></label>
<label>Medium <input name="medium" placeholder="Acrylic on canvas"></label><label>Size <input name="size" placeholder="36 × 48 in (91 × 122 cm)"></label><label>Buyer <input name="buyer"></label><label>Country <input name="country"></label><label>Date of sale <input name="date" type="date"></label><button>Issue certificate</button></form>
${list.length ? `<table><tr><th>Number</th><th>Work</th><th>Issued to</th><th>Date</th><th>Check code</th><th></th></tr>${list.map(c => `<tr><td>${esc(c.no)}</td><td>${esc(c.title)}${c.registry ? `<br><small>${esc(c.registry)}</small>` : ""}</td><td>${esc(c.buyer)}${c.country ? `, ${esc(c.country)}` : ""}</td><td>${esc(c.date)}</td><td>${esc(c.code)}</td><td><a href="/certificate/${esc(c.no)}?key=${k}" target="_blank">Open to print</a></td></tr>`).join("")}</table>` : ""}
${pays.length ? `<h1>Deposits paid online</h1><table><tr><th>When</th><th>Work</th><th>Collector</th><th>Amount</th><th>Razorpay payment</th></tr>${pays.map(x => `<tr><td>${esc(indiaTime(x.at))}</td><td>${esc(x.title)}</td><td>${esc(x.name)}<br><a href="mailto:${esc(x.email)}">${esc(x.email)}</a></td><td>₹ ${(x.amount / 100).toLocaleString("en-IN")}</td><td>${esc(x.payment)}</td></tr>`).join("")}</table>` : ""}
<script>document.getElementById('issue').onsubmit=async e=>{e.preventDefault();const f=e.target,b=Object.fromEntries(new FormData(f));b.key=${JSON.stringify(key)};
 const r=await fetch('/certificate/issue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}),j=await r.json().catch(()=>({}));
 if(j.ok){window.open('/certificate/'+j.no+'?key='+encodeURIComponent(${JSON.stringify(key)}),'_blank');location.reload()}else alert(j.error||'Could not issue it.')}</script>`;
}

// Written enquiries from the gallery: a visitor fills in the short form in a painting's story panel and it arrives here. Each one is
// saved (the enquiries table, never lost) and the manager hears at once (Telegram) with an email as the record (see util.ts).
//   POST /enquiry    the form (JSON). Answers {ok:true} or {ok:false, error}.
import type { IncomingMessage, ServerResponse } from "node:http";
import { tzOf, theirTime, abroadTz, clean, isEmail, isPhone, ipOf, newId, cors, send, readBody, allow, notifyManager } from "./util";
import { q } from "./db";

export type Enquiry = { id: string; at: string; topic: string; work: { title: string; series: string; url: string } | null;
  name: string; email: string; phone: string; message: string; page: string; tz: string; ip: string; mailed: boolean };

export const list = () => q<Enquiry>(`SELECT id, created_at AS at, topic, work, name, email, phone, message, page, tz, ip, mailed FROM enquiries ORDER BY created_at DESC`);
export function workOf(b: any) {
  const w = b?.work && typeof b.work === "object" ? { title: clean(b.work.title, 200), series: clean(b.work.series, 120), url: clean(b.work.url, 400), slug: clean(b.work.slug, 120) } : null;
  return w && w.title ? w : null;
}

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url || "/", "http://x");
  if (url.pathname !== "/enquiry") return false;
  const ok = cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return true }
  if (req.method !== "POST") { send(res, 405, { ok: false }); return true }
  if (!ok) { send(res, 403, { ok: false, error: "not allowed" }); return true }
  if (!allow("enquiry", ipOf(req), 5, 15 * 60 * 1000)) { send(res, 429, { ok: false, error: "Too many enquiries just now. Please try again a little later." }); return true }
  let b: any; try { b = await readBody(req) } catch { send(res, 400, { ok: false, error: "Could not read the form." }); return true }
  if (clean(b?.website, 200)) { send(res, 200, { ok: true }); return true } // the hidden field only robots fill in: thank them, keep nothing
  const name = clean(b?.name, 80), contact = clean(b?.contact, 120), message = clean(b?.message, 2000), topic = clean(b?.topic, 200) || "General enquiry";
  const email = isEmail(contact) ? contact : "", phone = isPhone(contact) ? contact : "";
  if (name.length < 2) { send(res, 400, { ok: false, error: "Please write your name." }); return true }
  if (!email && !phone) { send(res, 400, { ok: false, error: "Please give an email address or a phone number we can reach you on." }); return true }
  const w = workOf(b), now = Date.now(), tz = tzOf(b?.tz), id = newId(), text = message || (w ? `I am interested in “${w.title}”.` : topic);
  // saved first, so nothing is lost even if the alerts fail
  await q(`INSERT INTO enquiries (id, topic, work, name, email, phone, message, page, tz, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, topic, w ? { title: w.title, series: w.series, url: w.url } : null, name, email, phone, text, clean(b?.page, 400), tz, ipOf(req)]);
  const n = await notifyManager(`Enquiry: ${w ? `“${w.title}”` : topic} — ${name}`,
    [`About:   ${w ? `${w.title}${w.series ? ` (${w.series})` : ""}` : topic}`, w?.url ? `Link:    ${w.url}` : "", `Name:    ${name}`, email ? `Email:   ${email}` : "", phone ? `Phone:   ${phone}` : "", abroadTz(tz) ? `Their time now: ${theirTime(now, tz)}` : "", "", text].filter(Boolean), email);
  if (n.emailed) await q(`UPDATE enquiries SET mailed = true WHERE id = $1`, [id]);
  send(res, 200, { ok: true, id }); return true;
}

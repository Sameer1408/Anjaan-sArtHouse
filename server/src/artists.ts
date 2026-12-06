// Artists anywhere can apply to exhibit in the Exhibition Halls: the "Exhibit with us" form in the gallery sends their details,
// a statement and photos of their works here. Each application is saved (the applications and application_works tables; the
// photos in data/applications/<id>/ until Cloudinary is connected), the manager hears at once, and the artist gets an email that
// it arrived. On the manager's page the manager accepts (choosing a hall and dates) or declines; the artist is told by email, and
// an accepted show comes with its ready-made entry for the gallery's EXHIBITIONS list, its photos served from here.
//   POST /apply                 the form (JSON, photos as JPEG data, up to 8)          → {ok, id}
//   POST /applications/decide   {key: ADMIN_KEY, id, decision: "accepted"|"declined", hall, dates, note}
//   GET  /art/<id>/<n>.jpg      a photo: public once the application is accepted, else only with ?key=ADMIN_KEY
import type { IncomingMessage, ServerResponse } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { DATA, ADMIN_KEY, clean, isEmail, ipOf, newId, cors, send, readBody, allow, notifyManager, mail, indiaTime } from "./util";
import { q, one, tx } from "./db";

type Work = { t: string; y: string; mat: string; w: number; h: number; price: string; cur: string; file: string };
export type Application = { id: string; at: Date; name: string; email: string; country: string; city: string; phone: string; web: string;
  bio: string; title: string; statement: string; dates: string; status: "new" | "accepted" | "declined"; hall: number | null; show_dates: string; note: string; works: Work[] };

const dir = (id: string) => path.join(DATA, "applications", id);
const num = (v: unknown, lo: number, hi: number) => { const n = Number(v); return isFinite(n) && n >= lo && n <= hi ? Math.round(n * 10) / 10 : 0 };
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
// the address people reach this server at (PUBLIC_URL if set, else what the request came to)
export const baseOf = (req: IncomingMessage) => (process.env.PUBLIC_URL || `${String(req.headers["x-forwarded-proto"] || "http").split(",")[0]}://${req.headers.host}`).replace(/\/$/, "");

// every application with its works, newest first (or one)
export async function applications(id?: string): Promise<Application[]> {
  return q<Application>(`SELECT a.id, a.created_at AS at, a.name, a.email, a.country, a.city, a.phone, a.web, a.bio, a.title, a.statement, a.dates, a.status, a.hall, a.show_dates, a.note,
      coalesce((SELECT json_agg(json_build_object('t', w.title, 'y', w.year, 'mat', w.medium, 'w', w.w_cm, 'h', w.h_cm, 'price', w.price, 'cur', w.currency, 'file', w.file) ORDER BY w.n)
        FROM application_works w WHERE w.application_id = a.id), '[]') AS works
    FROM applications a ${id ? "WHERE a.id = $1" : ""} ORDER BY a.created_at DESC`, id ? [id] : []);
}

// an accepted application, as an entry for the gallery's EXHIBITIONS list (sizes in inches, as the gallery uses)
export function exhibitionEntry(a: Application, base: string) {
  const inch = (cm: number) => Math.round(cm / 2.54 * 10) / 10;
  return { hall: a.hall || 1, artist: a.name, title: a.title, dates: a.show_dates || a.dates, statement: a.statement.split(/\n\s*\n|\n/).map(s => s.trim()).filter(Boolean),
    works: a.works.map(w => ({ t: w.t, y: Number(w.y) || undefined, wi: inch(w.w), hi: inch(w.h), mat: w.mat, img: [`${base}/art/${a.id}/${w.file}`], sold: 0 })) };
}

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url || "/", "http://x"), p = url.pathname;
  // a photo
  const pic = p.match(/^\/art\/([a-z0-9]{6,20})\/(\d{1,2}\.jpg)$/);
  if (pic && req.method === "GET") {
    const [, id, file] = pic, admin = !!ADMIN_KEY && url.searchParams.get("key") === ADMIN_KEY, f = path.join(dir(id), file);
    const st = admin ? null : await one<{ status: string }>(`SELECT status FROM applications WHERE id = $1`, [id]);
    if ((!admin && st?.status !== "accepted") || !fs.existsSync(f)) { res.writeHead(404); res.end(); return true }
    res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": admin ? "private, no-store" : "public, max-age=86400", "Access-Control-Allow-Origin": "*" });
    fs.createReadStream(f).pipe(res); return true;
  }
  if (p !== "/apply" && p !== "/applications/decide") return false;
  const okOrigin = cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return true }
  if (req.method !== "POST") { send(res, 405, { ok: false }); return true }
  const bad = (error: string, code = 400) => { send(res, code, { ok: false, error }); return true };

  // ---- the manager decides (from the manager's page, which is served from here: no origin check, the key is the lock) ----
  if (p === "/applications/decide") {
    let b: any; try { b = await readBody(req) } catch { return bad("Could not read that.") }
    if (!ADMIN_KEY || b?.key !== ADMIN_KEY) return bad("not allowed", 403);
    const decision = b.decision === "accepted" ? "accepted" : b.decision === "declined" ? "declined" : null; if (!decision) return bad("Accept or decline?");
    const hall = Math.max(1, Math.min(4, Number(b.hall) || 1)), dates = clean(b.dates, 80), note = clean(b.note, 1000);
    const upd = await one(`UPDATE applications SET status = $2, decided_at = now(), hall = $3, show_dates = $4, note = $5 WHERE id = $1 RETURNING id`, [clean(b.id, 20), decision, hall, dates, note]);
    if (!upd) return bad("No such application.", 404);
    const [a] = await applications(upd.id), first = a.name.split(" ")[0];
    try {
      await mail(a.email, decision === "accepted" ? "Your exhibition at Anjaan’s Art House" : "Your application to Anjaan’s Art House", (decision === "accepted"
        ? [`Dear ${first},`, "", `We are delighted to offer you an exhibition, “${a.title}”, in Hall ${hall} of Anjaan’s Art House${dates ? `, ${dates}` : ""}.`, "",
           note, "We will write to you shortly with the terms and the next steps.", "", "With warm regards,", "Anjaan’s Art House"]
        : [`Dear ${first},`, "", `Thank you for applying to exhibit “${a.title}” at Anjaan’s Art House, and for sharing your work with us.`, "",
           note || "We are not able to offer an exhibition this time. We receive many applications and can only show a few; we hope you will apply again with new work.",
           "", "With warm regards,", "Anjaan’s Art House"]).join("\n"), process.env.MANAGER_EMAIL || undefined);
    } catch (e) { console.error("email:", (e as Error).message) }
    send(res, 200, { ok: true, entry: decision === "accepted" ? exhibitionEntry(a, baseOf(req)) : null }); return true;
  }

  // ---- an artist applies ----
  if (!okOrigin) return bad("not allowed", 403);
  if (!allow("apply", ipOf(req), 3, 60 * 60 * 1000)) return bad("Too many applications just now. Please try again a little later.", 429);
  let b: any; try { b = await readBody(req, 7 * 1024 * 1024) } catch { return bad("The photos are too large to send. Please try fewer or smaller photos.", 413) }
  if (clean(b?.website, 200)) { send(res, 200, { ok: true }); return true } // the hidden field only robots fill in
  const a = { id: newId(), name: clean(b.name, 100), email: clean(b.email, 120).toLowerCase(), country: clean(b.country, 80), city: clean(b.city, 80), phone: clean(b.phone, 30),
    web: clean(b.web, 200), bio: clean(b.bio, 2000), title: clean(b.title, 120), statement: clean(b.statement, 4000), dates: clean(b.dates, 120), works: [] as Work[] };
  if (a.name.length < 2) return bad("Please write your name.");
  if (!isEmail(a.email)) return bad("Please give your email address.");
  if (!a.country) return bad("Which country are you in?");
  if (a.bio.length < 40) return bad("Please tell us a little more about yourself (a few sentences).");
  if (!a.title) return bad("Please give your exhibition a working title.");
  if (a.statement.length < 60) return bad("Please describe the exhibition you have in mind (a few sentences).");
  if (b.agree !== true) return bad("Please confirm that the works are your own.");
  const list = Array.isArray(b.works) ? b.works.slice(0, 8) : [];
  if (list.length < 3) return bad("Please add photos of at least 3 works.");
  const pics: Buffer[] = [];
  for (const [i, w] of list.entries()) {
    const m = typeof w?.img === "string" && w.img.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/), buf = m ? Buffer.from(m[1], "base64") : null;
    if (!buf || buf.length < 2000 || buf.length > 1.6 * 1024 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8) return bad(`The photo for work ${i + 1} could not be read. Please choose it again.`);
    const t = clean(w.t, 120); if (!t) return bad(`Please give work ${i + 1} a title.`);
    a.works.push({ t, y: clean(String(w.y ?? ""), 4), mat: clean(w.mat, 80), w: num(w.w, 1, 2000), h: num(w.h, 1, 2000), price: clean(String(w.price ?? ""), 20), cur: clean(w.cur, 3).toUpperCase(), file: `${i + 1}.jpg` });
    pics.push(buf);
  }
  fs.mkdirSync(dir(a.id), { recursive: true }); pics.forEach((buf, i) => fs.writeFileSync(path.join(dir(a.id), `${i + 1}.jpg`), buf));
  await tx(async c => {
    await c.query(`INSERT INTO applications (id, name, email, country, city, phone, web, bio, title, statement, dates, ip) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [a.id, a.name, a.email, a.country, a.city, a.phone, a.web, a.bio, a.title, a.statement, a.dates, ipOf(req)]);
    for (const [i, w] of a.works.entries()) await c.query(`INSERT INTO application_works (application_id, n, title, year, medium, w_cm, h_cm, price, currency, file) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [a.id, i + 1, w.t, w.y, w.mat, w.w, w.h, w.price, w.cur, w.file]);
  });
  await notifyManager(`🎨 Exhibition application — ${a.name} (${a.country})`, [`Exhibition: ${a.title}`, `Email:   ${a.email}`, a.phone ? `Phone:   ${a.phone}` : "", a.web ? `Online:  ${a.web}` : "",
    `Works:   ${a.works.length}`, a.dates ? `Dates:   ${a.dates}` : "", "", "Review it in the admin panel (Artists)."].filter(Boolean), a.email);
  try { await mail(a.email, "We have your application · Anjaan’s Art House", [`Dear ${a.name.split(" ")[0]},`, "", `Thank you for applying to exhibit “${a.title}” at Anjaan’s Art House.`,
    "", "Our curators look at every application and will reply by email, usually within two weeks.", "", "With warm regards,", "Anjaan’s Art House"].join("\n"), process.env.MANAGER_EMAIL || undefined) } catch (e) { console.error("email:", (e as Error).message) }
  send(res, 200, { ok: true, id: a.id }); return true;
}

// the manager's page: applications, newest first, with their photos and Accept / Decline
export async function applicationsHtml(key: string, base: string) {
  const all = await applications(); if (!all.length) return "";
  const k = encodeURIComponent(key);
  const one = (a: Application) => { const st = a.status;
    return `<div class="app ${st}"><h2>${esc(a.title)} <small>· ${esc(a.name)}, ${esc([a.city, a.country].filter(Boolean).join(", "))}</small> <span class="st">${st === "new" ? "New" : st === "accepted" ? `Accepted · Hall ${a.hall}` : "Declined"}</span></h2>
<p class="meta">${esc(indiaTime(a.at))} · <a href="mailto:${esc(a.email)}">${esc(a.email)}</a>${a.phone ? ` · <a href="tel:${esc(a.phone)}">${esc(a.phone)}</a>` : ""}${a.web ? ` · <a href="${esc(/^https?:/.test(a.web) ? a.web : "https://" + a.web)}" target="_blank" rel="noopener">${esc(a.web)}</a>` : ""}${a.dates ? ` · would like: ${esc(a.dates)}` : ""}</p>
<p><b>About the artist.</b> ${esc(a.bio)}</p><p><b>The exhibition.</b> ${esc(a.statement)}</p>
<div class="works">${a.works.map(w => `<figure><a href="/art/${a.id}/${w.file}?key=${k}" target="_blank"><img loading="lazy" src="/art/${a.id}/${w.file}?key=${k}" alt=""></a><figcaption><b>${esc(w.t)}</b>${[w.y, w.mat, w.w && w.h ? `${w.w} × ${w.h} cm` : "", w.price ? `${w.cur} ${w.price}` : ""].filter(Boolean).map(x => " · " + esc(x)).join("")}</figcaption></figure>`).join("")}</div>
${st === "new" ? `<form class="decide" data-id="${a.id}"><label>Hall <select name="hall"><option>1</option><option>2</option><option>3</option><option>4</option></select></label> <label>Dates <input name="dates" placeholder="e.g. 1–31 March 2027" value="${esc(a.dates)}"></label> <label class="wide">A personal note for the email (optional) <textarea name="note" rows="2"></textarea></label>
<button name="decision" value="accepted">Accept</button> <button name="decision" value="declined" class="no">Decline</button></form>`
  : st === "accepted" ? `<details><summary>The entry for the gallery (paste it into EXHIBITIONS in index.html)</summary><textarea readonly rows="10">${esc(JSON.stringify(exhibitionEntry(a, base), null, 1))}</textarea></details>` : ""}</div>` };
  return `<h1>Artists applying to exhibit</h1><p>${all.filter(a => a.status === "new").length} waiting for a decision, ${all.length} in all. Accepting or declining sends the artist an email.</p>${all.map(one).join("")}
<style>.app{background:#fff;padding:18px 20px;margin:0 0 16px;border-left:4px solid #c9a24e}.app.declined{opacity:.6;border-color:#bbb}.app.accepted{border-color:#3d7a4a}.app h2{font-weight:400;margin:0 0 4px}.app h2 small{color:#666}.st{font:11px sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#7a6a4a;margin-left:8px}
.meta{color:#666;font-size:13px}.works{display:flex;flex-wrap:wrap;gap:12px}.works figure{margin:0;width:170px}.works img{width:170px;height:150px;object-fit:contain;background:#eee}.works figcaption{font-size:12px;color:#555}
.app .decide .wide{flex-basis:100%}.app .decide textarea,.app textarea{width:100%;font:13px monospace}.decide button.no{background:#888}</style>
<script>document.querySelectorAll('form.decide[data-id]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();const d=e.submitter.value;if(!confirm(d==='accepted'?'Accept this application and email the artist?':'Decline this application and email the artist?'))return;
 const r=await fetch('/applications/decide',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:${JSON.stringify(key)},id:f.dataset.id,decision:d,hall:f.hall.value,dates:f.dates.value,note:f.note.value})});
 const j=await r.json().catch(()=>({}));if(j.ok)location.reload();else alert(j.error||'Could not save that.')})</script>`;
}

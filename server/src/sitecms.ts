// Site management: the gallery's own content (its paintings, series, rooms and walls, and the artist), edited in the admin panel
// instead of in index.html.
//
//   GET  /admin/site?key=…            the editor (sitecms-page.ts)
//   GET  /admin/site/data?key=…       the draft, whether it differs from what is live, and the versions that went live
//   POST /admin/site/save             {key, rev, content}: the draft (the editor saves by itself as you work)
//   POST /admin/site/publish          {key, note}: the draft goes live (every version that went live is kept)
//   POST /admin/site/restore          {key, id}: an earlier version becomes the draft again
//   POST /admin/site/discard          {key}: the draft goes back to what is live
//   POST /admin/site/upload           {key, big, small, w, h, name}: a photo (JPEG as base64, already shrunk in the browser)
//   GET  /media/<id>.jpg, <id>-s.jpg  the photos (the large one, and a small copy for lists and thumbnails)
//
// index.html keeps its own copy of everything, as before. Once something has been published here, the server hands the page the
// published content as it serves it (site.ts puts it in window.AH_SITE) and the page uses that instead. Until the first publish the
// gallery shows its built-in copy. A draft is seen only through its preview link (/?draft=<token>), never by visitors.
import type { IncomingMessage, ServerResponse } from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { ADMIN_KEY, send, readBody, esc } from "./util";
import { q, one, tx, dbOn } from "./db";
import { sitePageHtml } from "./sitecms-page";
import { POLICY_TEXT } from "./legal";
import { cityAt, CITY_NAMES } from "./globe";

export const SITE_ROOT = path.resolve(process.env.SITE_DIR || path.join(__dirname, "..", ".."));

// ---- the content ----
export type Work = { id: string; t: string; s: string; y: number | ""; wi: number; hi: number; mat: string; sold: 0 | 1; img: string[]; story: string;
  hide: boolean; room: string; wall: "" | "L" | "R"; n: number | null; fresh?: boolean }; // (fresh: added since the last publish; its link name comes from its name then)
export type Series = { id: string; name: string };
export type Room = { id: string; name: string; series: string[]; arch: string };
export type Proof = { img: string; caption: string; link: string }; // a photo from an exhibition or a press cutting
export type Artist = { name: string; place: string; portrait: string; bio: string[]; education: string[]; exhibitions: string[]; press: string[]; instagram: string;
  proof: Proof[]; video: string };
export type Person = { name: string; role: string; photo: string; line: string }; // "Who we are"
export type Words = { quote: string; name: string; place: string; work: string }; // a collector's words (real buyers only, with their permission)
export type Policies = { privacy: string; terms: string; shipping: string; returns: string }; // "" = the standard text (legal.ts)
export type Home = { work: string; city: string }; // where a sold painting lives now (a work's id, a city): an arc on the landing page's globe
// the gallery itself: how to reach it, the business behind it (for the policy pages), its people, its collectors' words
export type House = { email: string; phone: string; whatsapp: string; address: string; legal: string; gstin: string; gName: string; gEmail: string;
  team: Person[]; words: Words[]; policies: Policies; homes: Home[] };
export type Content = { v: 1; series: Series[]; works: Work[]; rooms: Room[]; artist: Artist; house: House };

export const slugOf = (t: string) => String(t).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "work"; // (as the page's slugOf)

// text as typed: no control characters and no angle brackets (nothing here may become markup on the public page), trimmed, cut to size
const txt = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v) : "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, "").trim().slice(0, max);
const story = (v: unknown) => txt(v, 12000).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n");
const lines = (v: unknown, max: number, each: number) => (Array.isArray(v) ? v : []).map(x => txt(x, each)).filter(Boolean).slice(0, max);
const num = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 100) / 100 : null };
const isImg = (u: string) => /^https:\/\/[^\s"'<>\\]{4,600}$/.test(u) || /^\/media\/[a-z0-9]{8,40}\.jpg$/.test(u);
const link = (v: unknown) => { const u = txt(v, 600); return /^https:\/\/[^\s"'<>\\]{4,600}$/.test(u) ? u : "" };
const para = (v: unknown, max: number) => txt(v, max).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n"); // text with line breaks kept
const sid = (v: unknown) => { const s = txt(v, 24).toLowerCase(); return /^[a-z0-9]{1,24}$/.test(s) ? s : "" };

// anything sent to be saved is checked and tidied here; references that no longer exist are dropped rather than refused
export function tidy(raw: any): Content {
  if (!raw || typeof raw !== "object") throw new Error("Nothing to save.");
  const series: Series[] = [], seenS = new Set<string>();
  for (const s of (Array.isArray(raw.series) ? raw.series : []).slice(0, 80)) {
    let id = sid(s?.id) || "s" + (series.length + 1); while (seenS.has(id)) id += "x";
    const name = txt(s?.name, 80); if (!name) continue; seenS.add(id); series.push({ id, name });
  }
  if (!series.length) throw new Error("There must be at least one series.");
  const rooms: Room[] = [], seenR = new Set<string>();
  for (const r of (Array.isArray(raw.rooms) ? raw.rooms : []).slice(0, 20)) {
    let id = sid(r?.id) || "r" + (rooms.length + 1); while (seenR.has(id)) id += "x"; seenR.add(id);
    rooms.push({ id, name: txt(r?.name, 80), series: (Array.isArray(r?.series) ? r.series : []).map(sid).filter((x: string) => seenS.has(x)), arch: txt(r?.arch, 80) });
  }
  for (const s of series) { const inR = rooms.filter(r => r.series.includes(s.id)); inR.slice(1).forEach(r => r.series = r.series.filter(x => x !== s.id)) } // (a series hangs in one room)
  const works: Work[] = [], seenW = new Set<string>();
  for (const w of (Array.isArray(raw.works) ? raw.works : []).slice(0, 600)) {
    const t = txt(w?.t, 140); if (!t) throw new Error("Every painting needs a name.");
    let id = slugOf(txt(w?.id, 80) || t).slice(0, 80), k = 2; const base = id; while (seenW.has(id)) id = base + "-" + k++; seenW.add(id);
    const y = num(w?.y, 1800, 2200), wall = w?.wall === "L" || w?.wall === "R" ? w.wall : "";
    works.push({ id, t, s: seenS.has(sid(w?.s)) ? sid(w?.s) : series[0].id, y: y == null ? "" : y, wi: num(w?.wi, 1, 2000) ?? 24, hi: num(w?.hi, 1, 2000) ?? 24,
      mat: txt(w?.mat, 120), sold: w?.sold ? 1 : 0, img: (Array.isArray(w?.img) ? w.img : []).map((u: unknown) => txt(u, 600)).filter(isImg).slice(0, 12),
      story: story(w?.story), hide: !!w?.hide, room: seenR.has(sid(w?.room)) ? sid(w?.room) : "", wall, n: wall ? (num(w?.n, 1, 999) ?? null) : null, ...(w?.fresh ? { fresh: true } : {}) });
  }
  for (const r of rooms) if (!seenW.has(r.arch)) r.arch = "";
  const a = raw.artist || {};
  const artist: Artist = { name: txt(a.name, 80) || "Anjaan Vivek", place: txt(a.place, 80), portrait: isImg(txt(a.portrait, 600)) ? txt(a.portrait, 600) : "",
    bio: lines(a.bio, 20, 3000), education: lines(a.education, 30, 300), exhibitions: lines(a.exhibitions, 60, 400), press: lines(a.press, 60, 300),
    instagram: txt(a.instagram, 60).replace(/^@/, "").replace(/[^\w.]/g, ""),
    proof: (Array.isArray(a.proof) ? a.proof : []).slice(0, 24).map((x: any) => ({ img: txt(x?.img, 600), caption: txt(x?.caption, 200), link: link(x?.link) })).filter((x: Proof) => isImg(x.img)),
    video: link(a.video) };
  const h = raw.house || {}, pol = h.policies || {};
  const house: House = { email: txt(h.email, 120), phone: txt(h.phone, 40), whatsapp: txt(h.whatsapp, 24).replace(/\D/g, ""), address: para(h.address, 400),
    legal: txt(h.legal, 120), gstin: txt(h.gstin, 20).toUpperCase().replace(/[^A-Z0-9]/g, ""), gName: txt(h.gName, 80), gEmail: txt(h.gEmail, 120),
    team: (Array.isArray(h.team) ? h.team : []).slice(0, 12).map((x: any) => ({ name: txt(x?.name, 80), role: txt(x?.role, 80), photo: isImg(txt(x?.photo, 600)) ? txt(x?.photo, 600) : "", line: para(x?.line, 400) })).filter((x: Person) => x.name),
    words: (Array.isArray(h.words) ? h.words : []).slice(0, 30).map((x: any) => ({ quote: para(x?.quote, 700), name: txt(x?.name, 80), place: txt(x?.place, 80), work: txt(x?.work, 140) })).filter((x: Words) => x.quote && x.name),
    policies: { privacy: para(pol.privacy, 30000), terms: para(pol.terms, 30000), shipping: para(pol.shipping, 30000), returns: para(pol.returns, 30000) },
    homes: (Array.isArray(h.homes) ? h.homes : []).slice(0, 300).map((x: any) => ({ work: txt(x?.work, 140), city: txt(x?.city, 80) })).filter((x: Home) => x.work && x.city) };
  return { v: 1, series, works, rooms, artist, house };
}

// what the page is given (window.AH_SITE), in the page's own shapes: ART, SECS, MROOMS, ARTIST
export function forPage(c: Content) {
  const si = new Map(c.series.map((s, i) => [s.id, i])), ri = new Map(c.rooms.map((r, i) => [r.id, i])), sn = new Map(c.series.map(s => [s.id, s.name]));
  return {
    series: c.series.map(s => s.name),
    art: c.works.filter(w => !w.hide && (w.img.length || sn.get(w.s) === "The Golden Frames")).map(w => { // no photo: not on the walls (the Golden Frame is unveiled later)
      const o: Record<string, unknown> = { t: w.t, sec: si.get(w.s) ?? 0, y: w.y, wi: w.wi, hi: w.hi, mat: w.mat, sold: w.sold, img: w.img,
        b: w.story.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => ({ p })), slug: w.id };
      if (w.room && ri.has(w.room)) o.rm = ri.get(w.room);
      if (w.wall) { o.wall = w.wall; o.n = w.n }
      return o;
    }),
    rooms: c.rooms.map(r => ({ s: r.series.map(id => sn.get(id)).filter(Boolean), ...(r.arch ? { arch: r.arch } : {}), ...(r.name ? { name: r.name } : {}) })),
    artist: c.artist,
    house: { email: c.house.email, phone: c.house.phone, whatsapp: c.house.whatsapp, address: c.house.address, legal: c.house.legal, team: c.house.team, words: c.house.words,
      // the globe's arcs: only cities it knows (the editor warns about the others)
      homes: c.house.homes.map(h => { const at = cityAt(h.city); return at ? { work: h.work, city: h.city, at } : null }).filter(Boolean) },
  };
}
const forScript = (o: unknown) => JSON.stringify(o).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

// ---- the starting point: the gallery as index.html has it now ----
// (reads `const ART=[…]`, `SECS=[…]`, `const ARTIST={…}` and `const MROOMS=[…]` out of the page; they are plain literals)
function literalAfter(src: string, marker: string) {
  const i = src.indexOf(marker); if (i < 0) throw new Error("not found in index.html: " + marker);
  let j = i + marker.length; while (/\s/.test(src[j])) j++;
  if (src[j] !== "[" && src[j] !== "{") throw new Error("not a list or an object after " + marker);
  let depth = 0;
  for (let k = j; k < src.length; k++) {
    const c = src[k];
    if (c === "'" || c === '"' || c === "`") { const qt = c; k++; while (k < src.length && src[k] !== qt) { if (src[k] === "\\") k++; k++ } continue }
    if (c === "/" && src[k + 1] === "/") { while (k < src.length && src[k] !== "\n") k++; continue }
    if (c === "/" && src[k + 1] === "*") { k = src.indexOf("*/", k + 2) + 1; continue }
    if (c === "[" || c === "{") depth++; else if ((c === "]" || c === "}") && --depth === 0) return src.slice(j, k + 1);
  }
  throw new Error("unterminated after " + marker);
}
export function fromPage(): Content {
  const html = fs.readFileSync(path.join(SITE_ROOT, "index.html"), "utf8");
  const val = (m: string) => vm.runInNewContext("(" + literalAfter(html, m) + ")", Object.create(null), { timeout: 500 });
  const ART: any[] = JSON.parse(literalAfter(html, "const ART=")), SECS: string[] = JSON.parse(literalAfter(html, "SECS=")), ARTIST = val("const ARTIST="), MROOMS: any[] = val("const MROOMS=");
  const ids: string[] = [];
  const works = ART.map(a => { const s0 = slugOf(a.t); let s = s0, k = 2; while (ids.includes(s)) s = s0 + "-" + k++; ids.push(s);
    return { id: s, t: a.t, s: "s" + (a.sec + 1), y: a.y, wi: a.wi, hi: a.hi, mat: a.mat, sold: a.sold, img: a.img || [], story: (a.b || []).map((b: any) => b.p).filter(Boolean).join("\n\n"), hide: false, room: "", wall: "", n: null } });
  const rooms = MROOMS.map((r, k) => ({ id: "r" + (k + 1), name: "", series: (r.s || []).map((n: string) => "s" + (SECS.indexOf(n) + 1)).filter((x: string) => x !== "s0"),
    arch: r.arch ? (works.find(w => w.t === r.arch)?.id || "") : "" }));
  return tidy({ series: SECS.map((name, i) => ({ id: "s" + (i + 1), name })), works, rooms, artist: ARTIST });
}

// ---- kept in memory for serving the page (one server); read from the database when the server starts and on every change ----
let LIVE: { rev: number; script: string; content: Content; at: Date } | null = null, DRAFT: { token: string; script: string } | null = null;
const tag = (c: Content, preview: boolean) => `<script>window.AH_SITE=${forScript(forPage(c))};</script>` + (preview ? `<div id="ahPreview" style="position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 74px);transform:translateX(-50%);z-index:2147483000;background:#9a7428;color:#fff;font:13px/1.3 -apple-system,Segoe UI,sans-serif;padding:7px 14px;border-radius:16px;box-shadow:0 4px 16px rgba(0,0,0,.35);pointer-events:none;white-space:nowrap">Preview of your draft · visitors don’t see this yet</div>` : "");
async function refresh() {
  if (!dbOn()) return;
  const rows = await q<{ state: string; content: Content; rev: number; token: string; updated_at: Date }>(`SELECT state, content, rev, token, updated_at FROM site_content`);
  const l = rows.find(r => r.state === "live"), d = rows.find(r => r.state === "draft");
  const lc = l && tidy(l.content); // (tidy: content saved before a field existed gets it, empty)
  LIVE = l && lc ? { rev: l.rev, script: tag(lc, false), content: lc, at: new Date(l.updated_at) } : null;
  DRAFT = d ? { token: d.token, script: tag(tidy(d.content), true) } : null;
}
export const loadSite = () => refresh().catch(e => console.error("site content:", e.message));
// what is live, for the policy pages and the sample certificate (legal.ts); null: nothing published yet
export const liveContent = () => LIVE ? { content: LIVE.content, at: LIVE.at } : null;
// for site.ts: what goes into the page in place of <!--AH_SITE--> (null: nothing published, the page's own copy), and a key for caching it
export function pageInsert(draftToken: string | null): { key: string; html: string } | null {
  if (draftToken && DRAFT && draftToken.length > 10 && draftToken === DRAFT.token) return { key: "", html: DRAFT.script };
  return LIVE ? { key: "live" + LIVE.rev, html: LIVE.script } : null;
}
// a painting's share page (a link's preview: picture, title, description), from what is live; null: use the file in w/ (or none)
export function sharePage(slug: string, base: string): string | null {
  if (!LIVE) return null;
  const c = LIVE.content, w = c.works.find(x => x.id === slug && !x.hide); if (!w || !w.img.length) return null;
  const series = c.series.find(s => s.id === w.s)?.name || "", by = c.artist.name || "Anjaan Vivek";
  const desc = `${series} · ${[w.mat, `${w.wi} × ${w.hi} in`].filter(Boolean).join(", ")}${w.y ? ` · ${w.y}` : ""}. By ${by}${c.artist.place ? ", " + c.artist.place : ""}. Walk up to it in the 3D gallery of Anjaan’s Art House.` +
    (series === "The World Frames" ? ` An artistic tribute by ${by}, not affiliated with or endorsed by the person portrayed.` : series === "The Golden Frames" ? ` An artistic tribute by ${by}.` : "");
  const im = w.img[0], pic = im.includes("/upload/") ? im.replace("/upload/", "/upload/c_pad,w_1200,h_630,b_rgb:0b0a09,q_auto:good,f_jpg/") : im.startsWith("/media/") ? base + im.replace(/\.jpg$/, "-s.jpg") : base + im; // (the small copy: link previews skip big pictures)
  const go = `../index.html?work=${w.id}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(w.t)} · ${esc(by)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Anjaan’s Art House">
<meta property="og:title" content="${esc(w.t)} · ${esc(by)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(pic)}">${im.includes("/upload/") ? `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : ""}
<meta property="og:url" content="${esc(base + "/w/" + w.id + ".html")}"><link rel="canonical" href="${esc(base + "/w/" + w.id + ".html")}"><meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${esc(go)}">
<script>location.replace(${JSON.stringify(go)})</script>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0a09;color:#efe9dd;font:15px Georgia,serif}a{color:inherit}</style>
</head><body><a href="${esc(go)}">Open “${esc(w.t)}” in the gallery</a></body></html>`;
}

// paintings added since the last publish get their lasting link name from their name, as they go live
function settle(c: Content): Content {
  const taken = new Set(c.works.filter(w => !w.fresh).map(w => w.id));
  for (const w of c.works) if (w.fresh) {
    const b = slugOf(w.t).slice(0, 80); let id = b, k = 2; while (taken.has(id)) id = b + "-" + k++; taken.add(id);
    for (const r of c.rooms) if (r.arch === w.id) r.arch = id;
    w.id = id; delete w.fresh;
  }
  return c;
}

// ---- the database ----
const token = () => crypto.randomBytes(18).toString("base64url");
async function draftRow() {
  let d = await one<{ content: Content; rev: number; token: string; updated_at: string }>(`SELECT content, rev, token, updated_at FROM site_content WHERE state = 'draft'`);
  if (!d) { // the first time: the draft starts as the gallery is now (what is live, or the page's built-in copy)
    const l = await one<{ content: Content }>(`SELECT content FROM site_content WHERE state = 'live'`);
    await q(`INSERT INTO site_content (state, content, token) VALUES ('draft', $1, $2) ON CONFLICT (state) DO NOTHING`, [l?.content || fromPage(), token()]);
    d = await one(`SELECT content, rev, token, updated_at FROM site_content WHERE state = 'draft'`); await refresh();
  }
  return d!;
}
async function overview() {
  const d = await draftRow();
  const l = await one<{ updated_at: string; same: boolean }>(`SELECT l.updated_at, l.content = d.content AS same FROM site_content l, site_content d WHERE l.state = 'live' AND d.state = 'draft'`);
  const versions = await q(`SELECT id, at, note FROM site_versions ORDER BY id DESC LIMIT 30`);
  return { ok: true, content: tidy(d.content), policyText: POLICY_TEXT, cities: CITY_NAMES, rev: d.rev, token: d.token, savedAt: d.updated_at, live: l ? { at: l.updated_at, same: l.same } : null, versions };
}

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url || "/", "http://x"), p = url.pathname;
  // the photos
  const m = p.match(/^\/media\/([a-z0-9]{8,40})(-s)?\.jpg$/);
  if (m && (req.method === "GET" || req.method === "HEAD")) {
    const r = await one<{ b: Buffer }>(`SELECT ${m[2] ? "small" : "big"} AS b FROM media WHERE id = $1`, [m[1]]);
    if (!r) { res.writeHead(404); res.end(); return true }
    res.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": r.b.length, "Cache-Control": "public, max-age=31536000, immutable", "Access-Control-Allow-Origin": "*" });
    res.end(req.method === "HEAD" ? undefined : r.b); return true;
  }
  if (!p.startsWith("/admin/site")) return false;
  const html = (code: number, body: string) => { res.writeHead(code, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" }); res.end(body) };
  if (p === "/admin/site") {
    if (!ADMIN_KEY || url.searchParams.get("key") !== ADMIN_KEY) { res.writeHead(302, { Location: "/admin" }); res.end(); return true }
    html(200, sitePageHtml(ADMIN_KEY)); return true;
  }
  if (p === "/admin/site/data") {
    if (!ADMIN_KEY || url.searchParams.get("key") !== ADMIN_KEY) { send(res, 403, { ok: false, error: "not allowed" }); return true }
    res.setHeader("Cache-Control", "no-store"); send(res, 200, await overview()); return true;
  }
  if (req.method !== "POST") { send(res, 405, { ok: false }); return true }
  let b: any; try { b = await readBody(req, p === "/admin/site/upload" ? 16 * 1024 * 1024 : 4 * 1024 * 1024) } catch { send(res, 400, { ok: false, error: "That was too large, or couldn’t be read." }); return true }
  if (!ADMIN_KEY || b?.key !== ADMIN_KEY) { send(res, 403, { ok: false, error: "not allowed" }); return true }

  if (p === "/admin/site/save") {
    let c: Content; try { c = tidy(b.content) } catch (e) { send(res, 400, { ok: false, error: (e as Error).message }); return true }
    await draftRow();
    const r = await one<{ rev: number; updated_at: string }>(`UPDATE site_content SET content = $1, rev = rev + 1, updated_at = now() WHERE state = 'draft' AND rev = $2 RETURNING rev, updated_at`, [c, Number(b.rev) || 0]);
    if (!r) { send(res, 409, { ok: false, error: "This was changed in another window. Reload the page to see the latest." }); return true }
    await refresh(); send(res, 200, { ok: true, rev: r.rev, savedAt: r.updated_at, content: c }); return true;
  }
  if (p === "/admin/site/publish") {
    await draftRow();
    await tx(async t => {
      const c = settle(tidy((await t.query(`SELECT content FROM site_content WHERE state = 'draft' FOR UPDATE`)).rows[0].content));
      await t.query(`UPDATE site_content SET content = $1, rev = rev + 1, updated_at = now() WHERE state = 'draft'`, [c]);
      await t.query(`INSERT INTO site_content (state, content) VALUES ('live', $1) ON CONFLICT (state) DO UPDATE SET content = EXCLUDED.content, rev = site_content.rev + 1, updated_at = now()`, [c]);
      await t.query(`INSERT INTO site_versions (note, content) VALUES ($1, $2)`, [txt(b.note, 200), c]);
    });
    await refresh(); send(res, 200, await overview()); return true;
  }
  if (p === "/admin/site/restore" || p === "/admin/site/discard") {
    let c: Content | undefined;
    if (p === "/admin/site/restore") c = (await one<{ content: Content }>(`SELECT content FROM site_versions WHERE id = $1`, [Number(b.id) || 0]))?.content;
    else if (b.builtin) c = fromPage(); else c = (await one<{ content: Content }>(`SELECT content FROM site_content WHERE state = 'live'`))?.content || fromPage();
    if (!c) { send(res, 404, { ok: false, error: "That version isn’t there." }); return true }
    await draftRow(); await q(`UPDATE site_content SET content = $1, rev = rev + 1, updated_at = now() WHERE state = 'draft'`, [c]);
    await refresh(); send(res, 200, await overview()); return true;
  }
  if (p === "/admin/site/upload") {
    const big = Buffer.from(String(b.big || ""), "base64"), small = Buffer.from(String(b.small || ""), "base64");
    const jpeg = (x: Buffer) => x.length > 100 && x[0] === 0xff && x[1] === 0xd8 && x[2] === 0xff;
    if (!jpeg(big) || !jpeg(small) || big.length > 12 * 1024 * 1024 || small.length > 2 * 1024 * 1024) { send(res, 400, { ok: false, error: "That photo couldn’t be used. Please try a JPEG or PNG photo." }); return true }
    const id = crypto.randomBytes(9).toString("hex");
    await q(`INSERT INTO media (id, name, w, h, big, small) VALUES ($1, $2, $3, $4, $5, $6)`, [id, txt(b.name, 120), num(b.w, 1, 20000) ?? 0, num(b.h, 1, 20000) ?? 0, big, small]);
    send(res, 200, { ok: true, url: `/media/${id}.jpg` }); return true;
  }
  send(res, 404, { ok: false }); return true;
}

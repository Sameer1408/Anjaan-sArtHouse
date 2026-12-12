// The website itself, served by this server, so the gallery and its services share one address (on Railway, for example).
// Only the public files are served: the page (index.html, and classic.html at /classic: the earlier design), assets/ and the share pages in w/ (plus catalogue.json if there is
// one). Nothing else in the project folder (notes, marketing, the server's own code) can be reached.
// The page is told to use this same server for live visitors and the buyer services (LIVE_URL becomes the page's own address).
// SITE_DIR can point elsewhere; by default it is the project folder, one level above server/.
import type { IncomingMessage, ServerResponse } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { pageInsert, sharePage, liveContent, fromPage, type Content } from "./sitecms";
import { legalPage } from "./legal";
import { baseOf } from "./artists";

const ROOT = path.resolve(process.env.SITE_DIR || path.join(__dirname, "..", ".."));
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".txt": "text/plain; charset=utf-8",
};
const pages: Record<string, { b: Buffer, at: number }> = {};

// a page of the site (index.html, or classic.html: the earlier design kept at /classic), read again whenever it changes
function pageHtml(name: string): Buffer | null {
  const f = path.join(ROOT, name);
  try {
    const t = fs.statSync(f).mtimeMs, c = pages[name];
    if (c && c.at === t) return c.b;
    const html = fs.readFileSync(f, "utf8").replace("const LIVE_URL='';", "const LIVE_URL=location.origin;");
    pages[name] = { b: Buffer.from(html), at: t };
    return pages[name].b;
  } catch { return null }
}

// the page with the content put in at its marker (kept while neither changes)
let made: { key: string; page: Buffer; b: Buffer } | null = null;
function withContent(page: Buffer, ins: { key: string; html: string }): Buffer {
  if (ins.key && made && made.key === ins.key && made.page === page) return made.b;
  const b = Buffer.from(page.toString("utf8").replace("<!--AH_SITE-->", () => ins.html));
  if (ins.key) made = { key: ins.key, page, b };
  return b;
}

// the gallery's built-in content (index.html), read once, for the sample certificate before anything is published
let BUILT: Content | null = null;
const builtIn = () => BUILT || (BUILT = fromPage());

// answers true if it served the request (a page or file of the website)
export function site(req: IncomingMessage, res: ServerResponse): boolean {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  let p: string;
  try { p = decodeURIComponent(new URL(req.url || "/", "http://x").pathname) } catch { return false }
  if (p === "/" || p === "/index.html" || p === "/classic" || p === "/classic.html") {
    const classic = p.startsWith("/classic"); let b = pageHtml(classic ? "classic.html" : "index.html"); if (!b) return false;
    // the gallery's content as published in the admin panel (sitecms.ts), or the draft on its preview link; nothing yet: the page's own copy
    const draft = new URL(req.url || "/", "http://x").searchParams.get("draft"), ins = classic ? null : pageInsert(draft);
    if (ins) b = withContent(b, ins);
    res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": ins && !ins.key ? "no-store" : "no-cache" }); res.end(req.method === "HEAD" ? undefined : b); return true;
  }
  if (p === "/favicon.ico") p = "/assets/favicon.png";
  { const lc = liveContent(), h = legalPage(p, lc && lc.content, builtIn, baseOf(req)); // the policy pages and the sample certificate (legal.ts)
    if (h) { res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" }); res.end(req.method === "HEAD" ? undefined : h); return true } }
  { const m = p.match(/^\/w\/([\w-]+)\.html$/), h = m && sharePage(m[1], baseOf(req)); // a painting's share page, from what is published (else the file in w/)
    if (h) { res.writeHead(200, { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" }); res.end(req.method === "HEAD" ? undefined : h); return true } }
  const ok = /^\/assets\/[\w.-]+$/.test(p) || /^\/w\/[\w.-]+\.html$/.test(p) || p === "/catalogue.json";
  if (!ok || p.includes("..")) return false;
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT + path.sep)) return false;
  let st: fs.Stats; try { st = fs.statSync(f) } catch { return false }
  if (!st.isFile()) return false;
  res.writeHead(200, { "Content-Type": TYPES[path.extname(f).toLowerCase()] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": p.startsWith("/assets/") ? "public, max-age=86400" : "no-cache" });
  if (req.method === "HEAD") { res.end(); return true }
  fs.createReadStream(f).pipe(res); return true;
}

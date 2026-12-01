// Makes one small page per painting in w/, so a shared link shows that painting's own preview (picture, title, description)
// on WhatsApp, Instagram, Facebook, X... Each page sends the visitor straight on to the gallery, standing in front of the work.
//
// Run it again whenever paintings are added or renamed:   node tools/share-pages.js
// Optionally give the site's address, so the pages also carry it:   node tools/share-pages.js https://anjaansarthouse.com
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, ".."), site = (process.argv[2] || "").replace(/\/$/, "");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

// read `const ART=[...]` and `SECS=[...]` (plain JSON) out of index.html
function jsonAfter(marker) {
  const i = html.indexOf(marker); if (i < 0) throw new Error("not found in index.html: " + marker);
  let k = i + marker.length, depth = 0, inStr = false;
  for (let j = k; j < html.length; j++) {
    const c = html[j];
    if (inStr) { if (c === "\\") j++; else if (c === '"') inStr = false; continue }
    if (c === '"') inStr = true; else if (c === "[") depth++; else if (c === "]" && --depth === 0) return JSON.parse(html.slice(k, j + 1));
  }
  throw new Error("unterminated list after " + marker);
}
const ART = jsonAfter("const ART="), SECS = jsonAfter("SECS=");

// the same names the gallery uses for ?work= (keep in step with slugOf in index.html)
const slugOf = t => String(t).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "work";
ART.forEach(a => { let s = slugOf(a.t), k = 2; while (ART.some(b => b !== a && b.slug === s)) s = slugOf(a.t) + "-" + k++; a.slug = s });

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// the whole painting on a dark band, 1200 × 630 (the size link previews use); nothing cropped, colours untouched
const preview = u => u.replace("/upload/", "/upload/c_pad,w_1200,h_630,b_rgb:0b0a09,q_auto:good,f_jpg/");

const out = path.join(root, "w"); fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) if (f.endsWith(".html")) fs.unlinkSync(path.join(out, f)); // drop pages of removed works
let n = 0;
for (const a of ART) {
  if (!a.img || !a.img.length) continue;
  const series = SECS[a.sec] || "";
  const desc = `${series} · ${[a.mat, `${a.wi} × ${a.hi} in`].filter(Boolean).join(", ")} · ${a.y}. By Anjaan Vivek, Bhopal. Walk up to it in the 3D gallery of Anjaan’s Art House.` +
    (series === "The World Frames" ? " An artistic tribute by Anjaan Vivek, not affiliated with or endorsed by the person portrayed." // living people
      : series === "The Golden Frames" ? " An artistic tribute by Anjaan Vivek." : ""); // historical figures
  const go = `../index.html?work=${a.slug}`, url = site ? `${site}/w/${a.slug}.html` : "";
  fs.writeFileSync(path.join(out, a.slug + ".html"), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(a.t)} · Anjaan Vivek</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Anjaan’s Art House">
<meta property="og:title" content="${esc(a.t)} · Anjaan Vivek"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(preview(a.img[0]))}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
${url ? `<meta property="og:url" content="${esc(url)}"><link rel="canonical" href="${esc(url)}">\n` : ""}<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${esc(go)}">
<script>location.replace(${JSON.stringify(go)})</script>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0a09;color:#efe9dd;font:15px Georgia,serif}a{color:inherit}</style>
</head><body><a href="${esc(go)}">Open “${esc(a.t)}” in the gallery</a></body></html>
`);
  n++;
}
console.log(`Wrote ${n} share pages to w/` + (site ? ` for ${site}` : " (run again with the site address once it is live)"));

// The policy pages a buyer (and Razorpay) looks for: /privacy, /terms, /shipping, /returns, and a sample Certificate of
// Authenticity at /certificate/sample. Served with the website (site.ts).
//
// Each policy is the standard text below unless it was changed in the admin panel (Site → The gallery → Policies). The gallery's
// details (business name, address, email, phone, GSTIN, grievance officer) are added at the foot of every page from what is
// published there; any left empty are simply not shown.
//
// DRAFT: written from what the family has decided (deposit, 48-hour hold, 14-day returns, insured delivery). A lawyer or CA must
// check it before the site goes public. In the text, {deposit} and {hold} become the deposit percentage and the hold in hours.
// Text format: a line starting "## " is a heading, lines starting "- " are a list, other text is paragraphs (blank line between).
import type { Content } from "./sitecms";
import { esc } from "./util";
import { certificateHtml, registryNo, DEPOSIT } from "./trust";

const HOLD = Number(process.env.RESERVE_HOURS) || 48;

export const POLICY_TITLE = { privacy: "Privacy policy", terms: "Terms of sale", shipping: "Shipping & delivery", returns: "Returns & refunds" } as const;
export type PolicyKey = keyof typeof POLICY_TITLE;

export const POLICY_TEXT: Record<PolicyKey, string> = {
  privacy: `## Who we are
Anjaan’s Art House is an online gallery of original paintings by Anjaan Vivek and invited artists, run from Bhopal, India. This page explains what we collect when you visit the gallery or get in touch, why we collect it, and what you can ask us to do with it.

## What we collect, and why
- When you write to us, reserve a work, ask for a call back or a private viewing, or register as a collector: your name, your email or phone, your time zone, and what you write. We use it only to answer you and to arrange what you asked for.
- When you buy: what we need to invoice you and deliver the work, such as your delivery address, and the name to print on the Certificate of Authenticity.
- Card and UPI payments are handled by Razorpay. We never see or keep your card details; we only receive confirmation that a payment was made.
- When an artist applies to exhibit: their details, statement and photos of their work, to consider the application.
- “Find your painting”: your answers are kept so that an advisor can follow up if you ask. To suggest paintings, they may be sent to an AI service (Claude, by Anthropic), which uses them only to make the suggestion.
- Visits: to understand how the gallery is used, each visit is recorded without your name: your time zone (to estimate the country), how you arrived (for example from a link on Instagram), phone or computer, language, and which paintings were opened, saved or looked at.
- Walking with other visitors: if you give a name when you enter, visitors in the same hall see it beside your figure. It is not kept after you leave.
- On your own device: the gallery remembers your favourites, your print cart, your language and similar settings in your browser’s storage. You can clear them in your browser at any time. We use no advertising or tracking cookies.

## Who else sees it
- Our own team, to answer you.
- The services that help us run the gallery: our hosting provider (servers and database), the email and messaging services that tell our team about a new request, Razorpay for payments, the AI service above, and the fine-art shipper who delivers your work.
- The gallery loads pictures and fonts from Cloudinary and Google Fonts, and code from public libraries (jsDelivr, cdnjs). Like any website, these see your device’s internet address.
- We do not sell or rent your details. We send you news only if you ask for it (for example “Tell me first about new works in a series”).
- Anyone the law requires us to tell.

## How long we keep it
We keep what you send for as long as we need it to answer you and, for a sale, for as long as the law requires us to keep sales records. You can ask us to delete anything we don’t need for that.

## Your choices
You can ask to see the details we hold about you, to correct them or to delete them, and you can ask us to stop contacting you at any time: write to us at the address below. If you are not satisfied with our answer, write to our Grievance Officer.

## Children
The gallery is not meant for children to buy from. Please don’t send us a child’s details.

## Changes
If we change this policy, the new version appears on this page.`,

  terms: `## About these terms
These terms apply when you buy an original work, a print or a commission from Anjaan’s Art House. Your advisor confirms the details of each sale in writing; if anything in that written confirmation differs from these terms, the written confirmation applies.

## The works
- Every original is one of a kind, by the artist named. Each original sold comes with a numbered Certificate of Authenticity signed by the artist, which anyone can check on this website under “Verify a certificate”.
- We photograph every work carefully, but colours on a screen can differ a little from the painting itself. Before you buy you can ask for more photos, or for a private viewing in Bhopal or by video call.

## Prices
- Prices are shown to registered collectors, in Indian rupees (₹). An amount shown in another currency is only a guide.
- The price, the cost of delivery to your address and any taxes are confirmed to you in writing before you pay anything.

## Reserving and buying an original
- Reserve: a registered collector can reserve a work. It is held for you for {hold} hours, at no cost and with no obligation.
- Confirm: your advisor confirms the price, the delivery and the timing in writing.
- Deposit: {deposit}% of the price secures the work for you. If the sale does not go ahead for a reason on our side, the deposit is refunded in full.
- Balance: the rest is paid before the work is shipped.
- Delivery: see our Shipping & delivery page.

If you decide not to go ahead after paying a deposit, please tell your advisor as soon as you can. What happens to the deposit then is set out in your written confirmation.

## Payment
By card or UPI through Razorpay where it is offered, or by bank transfer to the gallery’s own account (SWIFT from abroad). We never ask you to pay into a personal account.

## Returns
You may return an original within 14 days of delivery: see our Returns & refunds page.

## Copyright
Buying a work gives you the work itself. The artist keeps the copyright, so it may not be reproduced (for example as prints or on products) without the artist’s written permission. You are of course welcome to photograph it in your home and share the photos.

## Prints and commissions
Prints are made to order: their price, delivery and payment are confirmed by our team before anything is charged. A commission, such as a Pictorial Biography, is agreed in writing, including its timing and payments.

## Tributes
The World Frames are artistic tributes by Anjaan Vivek. They are not affiliated with or endorsed by the people portrayed.

## The law
These terms are governed by the laws of India, and the courts at Bhopal have jurisdiction.`,

  shipping: `## Where we deliver
Every original is packed by fine-art handlers and sent door to door, fully insured, to anywhere in India or the world.

## What it costs
The cost of delivery to your address is quoted with the price, in writing, before you pay anything.

## How long it takes
Usually 5–10 working days within India, and 2–4 weeks to other countries, including customs.

## Packing and paperwork
Each original travels framed, in a crate made to fit it, with its invoice, its Certificate of Authenticity and the export papers customs need.

## Duties and taxes abroad
For deliveries outside India, any import duty and local tax is set by your country and paid on arrival. Your advisor will tell you what to expect before you buy.

## If something arrives damaged
Please tell us straight away, with photos if you can, and keep the packing. The work is insured on its way to you, and we will put it right.

## Prints
Prints are sent separately. The delivery time is confirmed with your order.`,

  returns: `## Originals: 14 days to be sure
If a work is not right for you, you may return it within 14 days of delivery. Please tell your advisor first. The work must come back unharmed, in its original packing.

## Your refund
Once the work has reached us and been checked, we refund the price of the work, in the same way you paid. The cost of the return shipping and its insurance is paid by the buyer.

## Reservations and deposits
You can cancel a reservation at any time before paying a deposit, at no cost. If a sale does not go ahead for a reason on our side, your deposit is refunded in full.

## Damage on the way
If a work arrives damaged, see “If something arrives damaged” on our Shipping & delivery page.

## Prints and commissions
The terms for prints and for commissions are confirmed in writing with each order.`,
};

const fill = (t: string) => t.replace(/\{deposit\}/g, String(DEPOSIT)).replace(/\{hold\}/g, String(HOLD));
// the text as HTML: "## " headings, "- " lists, paragraphs
function body(t: string) {
  const out: string[] = [];
  for (const block of fill(t).split(/\n\s*\n/)) {
    const ls = block.split("\n").map(l => l.trim()).filter(Boolean); let list: string[] = [], para: string[] = [];
    const flush = () => { if (para.length) out.push(`<p>${para.map(esc).join("<br>")}</p>`); if (list.length) out.push(`<ul>${list.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`); para = []; list = [] };
    for (const l of ls) {
      if (l.startsWith("## ")) { flush(); out.push(`<h2>${esc(l.slice(3))}</h2>`) }
      else if (l.startsWith("- ")) { if (para.length) { out.push(`<p>${para.map(esc).join("<br>")}</p>`); para = [] } list.push(l.slice(2)) }
      else { if (list.length) { out.push(`<ul>${list.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`); list = [] } para.push(l) }
    }
    flush();
  }
  return out.join("\n");
}
const okEmail = (e: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

// the gallery's details, at the foot of every page; only what has been filled in
function details(c: Content | null) {
  const h = c?.house, rows: string[] = [];
  if (h) {
    if (h.legal) rows.push(`<b>${esc(h.legal)}</b>`);
    if (h.address) rows.push(esc(h.address).replace(/\n/g, "<br>"));
    if (okEmail(h.email)) rows.push(`Email: <a href="mailto:${esc(h.email)}">${esc(h.email)}</a>`);
    if (h.phone) rows.push(`Phone: <a href="tel:${esc(h.phone.replace(/[^\d+]/g, ""))}">${esc(h.phone)}</a>`);
    if (h.whatsapp) rows.push(`WhatsApp: <a href="https://wa.me/${esc(h.whatsapp)}" rel="noopener">message us</a>`);
    if (h.gstin) rows.push(`GSTIN: ${esc(h.gstin)}`);
  }
  let g = "";
  if (h && (h.gName || okEmail(h.gEmail))) g = `<h2>Grievance Officer</h2><p>${[h.gName && esc(h.gName), okEmail(h.gEmail) && `<a href="mailto:${esc(h.gEmail)}">${esc(h.gEmail)}</a>`].filter(Boolean).join("<br>")}</p>`;
  return `<h2>Contact us</h2><p>${rows.length ? rows.join("<br>") : ""}${rows.length ? "<br>" : ""}Or open <a href="/">the gallery</a> and choose <i>Contact us</i>, or <i>Speak to an Advisor</i> beside any painting.</p>${g}`;
}

const CSS = `body{margin:0;background:#f7f3ea;color:#24211c;font:17px/1.7 Georgia,'Times New Roman',serif}a{color:#7a5d22}
header{background:#0f0e0c;color:#efe7d6;padding:16px 22px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}header a{color:inherit;text-decoration:none}
header .b{font:15px Georgia,serif;letter-spacing:.3em;text-transform:uppercase}header .sp{flex:1}header nav{display:flex;flex-wrap:wrap;gap:4px 16px}header nav a{font:13px -apple-system,Segoe UI,sans-serif;opacity:.8;white-space:nowrap}header nav a.on{opacity:1;border-bottom:1px solid #c9a46a}
main{max-width:740px;margin:0 auto;padding:34px 22px 70px}h1{font-weight:400;font-size:38px;margin:0 0 6px}.k{font:12px -apple-system,Segoe UI,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#8a6d2e}
h2{font-weight:400;font-size:23px;margin:34px 0 8px;border-top:1px solid #e2d9c5;padding-top:20px}ul{padding-left:22px}li{margin:6px 0}footer{font:13px -apple-system,Segoe UI,sans-serif;color:#6d6658;border-top:1px solid #e2d9c5;margin-top:40px;padding-top:16px}`;

function page(title: string, inner: string, on: string, base: string, path: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Anjaan’s Art House</title><link rel="canonical" href="${esc(base + path)}"><link rel="icon" href="/assets/favicon.png"><style>${CSS}</style></head>
<body><header><a class="b" href="/">Anjaan’s Art House</a><span class="sp"></span><nav>${(Object.keys(POLICY_TITLE) as PolicyKey[]).map(k => `<a href="/${k}"${k === on ? ' class="on"' : ""}>${esc(POLICY_TITLE[k])}</a>`).join("")}</nav></header>
<main>${inner}<footer><a href="/">← Back to the gallery</a></footer></main></body></html>`;
}

// a page for site.ts, or null when the address is not one of these. content: what is published (null: nothing yet);
// fallback(): the gallery's built-in content, for the sample certificate before anything is published
export function legalPage(p: string, content: Content | null, fallback: () => Content, base: string): string | null {
  const k = p.replace(/^\//, "").replace(/\.html$/, "") as PolicyKey;
  if (k in POLICY_TITLE) {
    const t = (content?.house.policies[k] || "").trim() || POLICY_TEXT[k];
    return page(POLICY_TITLE[k], `<p class="k">Anjaan’s Art House</p><h1>${esc(POLICY_TITLE[k])}</h1>\n${body(t)}\n${details(content)}`, k, base, "/" + k);
  }
  if (p === "/certificate/sample") {
    const c = content || fallback(), w = c.works.find(x => x.id === "udaan-1-red" && x.img.length) || c.works.find(x => !x.hide && x.img.length);
    if (!w) return null;
    const year = new Date().getFullYear();
    return certificateHtml({ no: `AAH-C-${year}-0000`, code: "00000000", at: new Date(), slug: w.id, registry: registryNo(w.id), title: w.t, year: String(w.y || ""), medium: w.mat,
      size: `${w.wi} × ${w.hi} in (${Math.round(w.wi * 2.54)} × ${Math.round(w.hi * 2.54)} cm)`, buyer: "", country: "", date: new Date().toISOString().slice(0, 10) }, true);
  }
  return null;
}

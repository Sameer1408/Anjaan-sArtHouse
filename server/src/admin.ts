// The admin panel: everything happening in the gallery, for the manager, in one place.
//
//   GET  /admin?key=ADMIN_KEY      the panel (tabs: Today, Requests, Visitors, Collectors, Prices, Artists, Certificates, and a link to the
//                                  Site section, where the paintings, rooms and the artist's text are edited: sitecms.ts); it refreshes itself
//   GET  /admin/data?key=ADMIN_KEY what the panel shows, as JSON (asked for every 20 seconds)
//   POST /admin/status             {key, kind, id, status, note}: the manager's progress on a request (new → contacted → done)
//   GET  /manager?key=…            the old manager's page: now opens the panel
//
// Visitors stay anonymous: a visit is a random number, the country guessed from the browser's time zone, where they came from
// (Instagram, Google, a shared link…) and whether it is a phone or a computer. No names, no addresses, unless they register themselves.
import type { IncomingMessage, ServerResponse } from "node:http";
import { ADMIN_KEY, clean, esc, send, readBody, indiaTime } from "./util";
import { q, one } from "./db";
import { liveNow } from "./GalleryRoom";
import { matchesHtml } from "./match";
import { applicationsHtml, baseOf } from "./artists";
import { trustHtml } from "./trust";

// ---- a visit: the country from the time zone (a guess, good enough to see where people come from) ----
const TZ_COUNTRY: Record<string, string> = {
  "Asia/Kolkata": "India", "Asia/Calcutta": "India", "Asia/Dubai": "UAE", "Asia/Muscat": "Oman", "Asia/Qatar": "Qatar", "Asia/Riyadh": "Saudi Arabia",
  "Asia/Kuwait": "Kuwait", "Asia/Bahrain": "Bahrain", "Asia/Karachi": "Pakistan", "Asia/Dhaka": "Bangladesh", "Asia/Kathmandu": "Nepal", "Asia/Katmandu": "Nepal",
  "Asia/Colombo": "Sri Lanka", "Asia/Thimphu": "Bhutan", "Indian/Maldives": "Maldives", "Asia/Singapore": "Singapore", "Asia/Kuala_Lumpur": "Malaysia",
  "Asia/Bangkok": "Thailand", "Asia/Jakarta": "Indonesia", "Asia/Manila": "Philippines", "Asia/Ho_Chi_Minh": "Vietnam", "Asia/Hong_Kong": "Hong Kong",
  "Asia/Shanghai": "China", "Asia/Taipei": "Taiwan", "Asia/Tokyo": "Japan", "Asia/Seoul": "South Korea", "Asia/Jerusalem": "Israel", "Asia/Tehran": "Iran",
  "Asia/Kabul": "Afghanistan", "Asia/Tashkent": "Uzbekistan", "Asia/Almaty": "Kazakhstan", "Europe/Istanbul": "Turkey",
  "Europe/London": "United Kingdom", "Europe/Dublin": "Ireland", "Europe/Paris": "France", "Europe/Berlin": "Germany", "Europe/Madrid": "Spain",
  "Europe/Rome": "Italy", "Europe/Amsterdam": "Netherlands", "Europe/Brussels": "Belgium", "Europe/Zurich": "Switzerland", "Europe/Vienna": "Austria",
  "Europe/Stockholm": "Sweden", "Europe/Oslo": "Norway", "Europe/Copenhagen": "Denmark", "Europe/Helsinki": "Finland", "Europe/Lisbon": "Portugal",
  "Europe/Warsaw": "Poland", "Europe/Prague": "Czechia", "Europe/Budapest": "Hungary", "Europe/Athens": "Greece", "Europe/Bucharest": "Romania",
  "Europe/Kyiv": "Ukraine", "Europe/Kiev": "Ukraine", "Europe/Moscow": "Russia", "Europe/Luxembourg": "Luxembourg", "Europe/Monaco": "Monaco",
  "America/New_York": "United States", "America/Chicago": "United States", "America/Denver": "United States", "America/Phoenix": "United States",
  "America/Los_Angeles": "United States", "America/Anchorage": "United States", "America/Detroit": "United States", "Pacific/Honolulu": "United States",
  "America/Toronto": "Canada", "America/Vancouver": "Canada", "America/Edmonton": "Canada", "America/Winnipeg": "Canada", "America/Halifax": "Canada",
  "America/Mexico_City": "Mexico", "America/Sao_Paulo": "Brazil", "America/Argentina/Buenos_Aires": "Argentina", "America/Bogota": "Colombia",
  "America/Lima": "Peru", "America/Santiago": "Chile", "America/Port_of_Spain": "Trinidad and Tobago", "America/Guyana": "Guyana", "America/Paramaribo": "Suriname",
  "Australia/Sydney": "Australia", "Australia/Melbourne": "Australia", "Australia/Brisbane": "Australia", "Australia/Perth": "Australia", "Australia/Adelaide": "Australia",
  "Pacific/Auckland": "New Zealand", "Pacific/Fiji": "Fiji", "Africa/Johannesburg": "South Africa", "Africa/Nairobi": "Kenya", "Africa/Lagos": "Nigeria",
  "Africa/Cairo": "Egypt", "Africa/Casablanca": "Morocco", "Africa/Dar_es_Salaam": "Tanzania", "Africa/Kampala": "Uganda", "Indian/Mauritius": "Mauritius",
};
const countryOf = (tz: string) => TZ_COUNTRY[tz] || (tz.includes("/") ? tz.split("/").pop()!.replace(/_/g, " ") : "");
// where they came from, in plain words
function sourceOf(raw: string) {
  const s = raw.toLowerCase().replace(/^www\./, "");
  if (!s) return "Direct (typed in, or a saved link)";
  const known: [RegExp, string][] = [[/instagram|^ig$|l\.instagram/, "Instagram"], [/facebook|^fb$|fb\.me|m\.facebook/, "Facebook"], [/whatsapp|wa\.me/, "WhatsApp"],
    [/google/, "Google"], [/youtube|youtu\.be/, "YouTube"], [/^t\.co$|twitter|^x\.com$|^x$/, "X (Twitter)"], [/linkedin|lnkd/, "LinkedIn"], [/pinterest/, "Pinterest"],
    [/bing/, "Bing"], [/reddit/, "Reddit"], [/telegram|t\.me/, "Telegram"], [/threads/, "Threads"]];
  for (const [re, name] of known) if (re.test(s)) return name;
  return s.slice(0, 60);
}
// called by POST /stats (advisor.ts): the first time a visit is heard of, it is written down; after that only "still here"
export async function visitSeen(session: string, v: unknown) {
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>, tz = clean(o.tz, 60), dev = ["phone", "tablet", "computer"].includes(o.dev as string) ? o.dev as string : "";
    await q(`INSERT INTO visits (session, tz, country, source, device, lang) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (session) DO UPDATE SET last_at = now()`,
      [session, tz, countryOf(tz), sourceOf(clean(o.src, 80)), dev, clean(o.lang, 5)]);
  } else await q(`UPDATE visits SET last_at = now() WHERE session = $1`, [session]);
}

// ---- what the panel shows ----
const KINDS = { Enquiry: "enquiry", "Call back": "callback", "Private viewing": "viewing", Reservation: "reservation", "New collector": "collector" } as const;
const named = (slug: string) => slug.split("-").map(x => x.charAt(0).toUpperCase() + x.slice(1)).join(" "); // a work's link name, read as its title
const TODAY = `(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')`; // midnight, India time
const VERB: Record<string, (v: number) => string> = { open: () => "opened the story of", look: v => `stood ${v} s before`, fav: v => v > 0 ? "saved to favourites" : "removed from favourites", wall: () => "tried on their wall", voice: () => "listened to the artist on" };

async function data() {
  const [enq, cbs, vws, rsv, cols, st] = await Promise.all([
    q(`SELECT id, created_at AS at, topic, work, name, email, phone, message, tz FROM enquiries ORDER BY created_at DESC LIMIT 500`),
    q(`SELECT id, created_at AS at, name, phone, when_text AS "when", work, likes, tz, match_id FROM callbacks ORDER BY created_at DESC LIMIT 500`),
    q(`SELECT id, created_at AS at, name, phone, email, mode, slot, link, work, tz FROM viewings ORDER BY created_at DESC LIMIT 500`),
    q(`SELECT r.id, r.created_at AS at, r.until, r.slug, r.title, c.name, c.email, c.phone FROM reservations r JOIN collectors c ON c.id = r.collector_id ORDER BY r.created_at DESC LIMIT 500`),
    q(`SELECT c.id, c.created_at AS at, c.name, c.email, c.phone, (SELECT count(*) FROM reservations r WHERE r.collector_id = c.id) AS holds,
       (SELECT coalesce(string_agg(f.series, ', '), '') FROM follows f WHERE f.collector_id = c.id) AS follows FROM collectors c ORDER BY c.created_at DESC LIMIT 1000`),
    q<{ kind: string; id: string; status: string; note: string }>(`SELECT kind, id, status, note FROM request_status`)]);
  const stOf = new Map(st.map(s => [s.kind + "|" + s.id, s]));
  const tag = (kind: keyof typeof KINDS, rows: any[]) => rows.map(e => { const k = KINDS[kind], s = stOf.get(k + "|" + e.id); return { kind, k, status: s?.status || "new", note: s?.note || "", ...e } });
  const requests = [...tag("Enquiry", enq), ...tag("Call back", cbs), ...tag("Private viewing", vws), ...tag("Reservation", rsv), ...tag("New collector", cols)]
    .sort((a: any, b: any) => +new Date(b.at) - +new Date(a.at));

  const [today, daily, countries, sources, devices, loved, arrivals, events, talks, apps, waiting] = await Promise.all([
    one(`SELECT count(*) AS visits, count(*) FILTER (WHERE device IN ('phone','tablet')) AS phones, count(*) FILTER (WHERE country NOT IN ('India','')) AS abroad,
         coalesce(round(avg(LEAST(extract(epoch FROM last_at - at), 10800))), 0) AS secs FROM visits WHERE at >= ${TODAY}`),
    q(`SELECT to_char(d, 'YYYY-MM-DD') AS day, (SELECT count(*) FROM visits v WHERE v.at >= d AT TIME ZONE 'Asia/Kolkata' AND v.at < (d + interval '1 day') AT TIME ZONE 'Asia/Kolkata') AS n
       FROM generate_series(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') - interval '29 days', date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata'), interval '1 day') AS d ORDER BY d`),
    q(`SELECT coalesce(nullif(country, ''), 'Unknown') AS name, count(*) AS n FROM visits WHERE at > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 15`),
    q(`SELECT source AS name, count(*) AS n FROM visits WHERE at > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC LIMIT 15`),
    q(`SELECT coalesce(nullif(device, ''), 'Unknown') AS name, count(*) AS n FROM visits WHERE at > now() - interval '30 days' GROUP BY 1 ORDER BY 2 DESC`),
    q<{ slug: string; opens: number; looks: number; secs: number; favs: number; walls: number; voice: number }>(`SELECT slug,
        count(*) FILTER (WHERE kind = 'open') AS opens, count(*) FILTER (WHERE kind = 'look') AS looks, coalesce(sum(value) FILTER (WHERE kind = 'look'), 0) AS secs,
        coalesce(sum(CASE WHEN value > 0 THEN 1 ELSE -1 END) FILTER (WHERE kind = 'fav'), 0) AS favs, count(*) FILTER (WHERE kind = 'wall') AS walls, count(*) FILTER (WHERE kind = 'voice') AS voice
        FROM visit_events WHERE at > now() - interval '30 days' GROUP BY slug`),
    q(`SELECT at, country, source, device FROM visits ORDER BY at DESC LIMIT 40`),
    q(`SELECT e.at, e.slug, e.kind, e.value, v.country FROM visit_events e LEFT JOIN visits v ON v.session = e.session ORDER BY e.at DESC LIMIT 60`),
    q(`SELECT created_at AS at, source FROM matches ORDER BY created_at DESC LIMIT 20`),
    q(`SELECT created_at AS at, name, country, title FROM applications ORDER BY created_at DESC LIMIT 20`),
    one(`SELECT count(*) AS n FROM applications WHERE status = 'new'`)]);
  loved.sort((a, b) => (b.opens * 3 + b.looks + b.favs * 5 + b.walls * 4) - (a.opens * 3 + a.looks + a.favs * 5 + a.walls * 4)).splice(30);

  // everything that happened, newest first, in one list
  const from = (c: string) => c && c !== "India" ? ` from ${c}` : c === "India" ? " from India" : "";
  const work = (e: any) => e.work?.title || e.title || "";
  const activity = [
    ...arrivals.map((v: any) => ({ at: v.at, kind: "visit", text: `A visitor${from(v.country)} came in${v.source && !v.source.startsWith("Direct") ? ` via ${v.source}` : ""}${v.device ? ` · ${v.device}` : ""}` })),
    ...events.map((e: any) => ({ at: e.at, kind: "art", text: `A visitor${from(e.country)} ${(VERB[e.kind] || (() => e.kind))(e.value)} “${named(e.slug)}”` })),
    ...talks.map((m: any) => ({ at: m.at, kind: "talk", text: `A visitor answered “Find your painting”${m.source === "ai" ? " (AI advisor)" : ""}` })),
    ...apps.map((a: any) => ({ at: a.at, kind: "request", text: `${a.name} (${a.country}) applied to exhibit “${a.title}”` })),
    ...requests.slice(0, 40).map((r: any) => ({ at: r.at, kind: "request", text: r.kind === "New collector" ? `${r.name} registered as a collector` : `${r.kind}: ${r.name}${work(r) ? ` · “${work(r)}”` : ""}` })),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 80);

  const live = liveNow();
  return {
    at: new Date(),
    live: { n: live.length, upstairs: live.filter(v => v.y > 3).length, names: live.map(v => v.name).filter(Boolean).slice(0, 12) },
    today, waitingApps: waiting?.n || 0, daily, countries, sources, devices, activity, requests,
    loved: loved.map(v => ({ ...v, title: named(v.slug), favs: Math.max(0, v.favs) })),
    reserved: rsv.filter((r: any) => new Date(r.until) > new Date()).sort((a: any, b: any) => +new Date(a.until) - +new Date(b.until)),
    viewings: vws.filter((v: any) => new Date(v.slot) > new Date()).sort((a: any, b: any) => +new Date(a.slot) - +new Date(b.slot)).slice(0, 20),
    collectors: cols,
  };
}

// ---- the parts of the panel made on the server (they keep their own forms) ----
async function pricesHtml() {
  const prices = await q<{ slug: string; price: string; updated_at: Date }>(`SELECT slug, price, updated_at FROM prices ORDER BY slug`);
  return `<h1>Prices</h1><p>Shown only to registered collectors, never on the public page. Use each work’s link name (the end of its share link, e.g. <i>bal-hanuman</i>). A work without a price is shown “on request”.</p>
<form id="price" class="decide"><label>Link name <input name="slug" required placeholder="bal-hanuman"></label><label>Price <input name="price" required placeholder="₹ 4,50,000"></label><button>Save price</button></form>
${prices.length ? `<div class="scroll"><table><tr><th>Work</th><th>Price</th><th>Changed</th><th></th></tr>${prices.map(r => `<tr><td>${esc(named(r.slug))}<br><small>${esc(r.slug)}</small></td><td>${esc(r.price)}</td><td>${esc(indiaTime(r.updated_at))}</td><td><button class="rm" data-slug="${esc(r.slug)}">Remove</button></td></tr>`).join("")}</table></div>` : `<p class="empty">No prices yet.</p>`}`;
}

const CLIENT = String.raw`
const $=s=>document.querySelector(s),E=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const T=d=>new Date(d).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const ago=d=>{const s=(Date.now()-new Date(d))/1000;if(s<60)return'just now';if(s<3600)return Math.round(s/60)+' min ago';if(s<86400)return Math.round(s/3600)+' h ago';return T(d)};
const left=d=>{const s=(new Date(d)-Date.now())/1000;if(s<=0)return'ended';const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return(h?h+' h ':'')+m+' min left'};
const mins=s=>s<60?Math.round(s)+' s':Math.round(s/60)+' min';
const contact=e=>[e.phone?'<a href="tel:'+E(e.phone)+'">'+E(e.phone)+'</a>':'',e.email?'<a href="mailto:'+E(e.email)+'">'+E(e.email)+'</a>':''].filter(Boolean).join('<br>');
const workOf=e=>(e.work&&e.work.title)||e.title||e.topic||'';
const abroad=tz=>tz&&tz!=='Asia/Kolkata'&&tz!=='Asia/Calcutta';
function detail(e){const out=[];
 if(e.when)out.push(E(e.when));
 if(e.slot)out.push(E(T(e.slot))+(e.mode==='video'?' · video call':' · at the Art House'));
 if(e.until)out.push(new Date(e.until)>new Date()?'Held · '+left(e.until):'Hold ended '+E(T(e.until)));
 if(e.message)out.push(E(e.message));
 if(e.likes&&e.likes.length)out.push('<small>Also saved: '+E(e.likes.join(', '))+'</small>');
 if(abroad(e.tz))out.push('<small>Their time zone: '+E(e.tz)+'</small>');
 if(e.link)out.push('<a href="'+E(e.link)+'" target="_blank" rel="noopener">Video-call link</a>');
 if(e.match_id)out.push('<a href="#visitors" data-m="'+E(e.match_id)+'">What they told the advisor</a>');
 if(e.follows)out.push('<small>Follows: '+E(e.follows)+'</small>');
 return out.join('<br>')}
let D=null,FILTER='new';
function tab(){const t=location.hash.slice(1)||'today';document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#'+t));document.querySelectorAll('main>section').forEach(s=>s.hidden=s.id!==t);if(D&&t==='visitors')visitors()}
addEventListener('hashchange',tab);let rsz;addEventListener('resize',()=>{clearTimeout(rsz);rsz=setTimeout(()=>{if(D&&location.hash==='#visitors')visitors()},200)});
const tile=(n,label,sub,href)=>'<a class="tile" href="'+(href||'#today')+'"><b>'+n+'</b><span>'+label+'</span>'+(sub?'<small>'+sub+'</small>':'')+'</a>';
function today(){const t=D.today,nNew=D.requests.filter(r=>r.status==='new').length;
 const tiles=tile(D.live.n,'in the gallery now',D.live.upstairs?D.live.upstairs+' upstairs in the Salon':'','#today')+tile(t.visits,'visits today',t.visits?(t.phones+' on a phone · '+t.abroad+' from abroad · '+mins(t.secs)+' average'):'','#visitors')
  +tile(nNew,'new requests',nNew?'waiting for a reply':'all answered','#requests')+tile(D.reserved.length,'works reserved now',D.reserved[0]?'next ends: '+left(D.reserved[0].until):'','#today')
  +tile(D.viewings.length,'viewings coming up',D.viewings[0]?'next: '+T(D.viewings[0].slot):'','#today')+tile(D.waitingApps,'artists waiting',D.waitingApps?'for a decision':'','#artists');
 const needs=[...D.reserved.map(r=>'<li><b>Reserved</b> “'+E(r.title)+'” for '+E(r.name)+' · <span class="warn">'+left(r.until)+'</span><br>'+contact(r)+'</li>'),
  ...D.viewings.map(v=>'<li><b>'+(v.mode==='video'?'Video viewing':'Viewing at the Art House')+'</b> '+E(T(v.slot))+' · '+E(v.name)+(workOf(v)?' · “'+E(workOf(v))+'”':'')+'<br>'+contact(v)+'</li>'),
  ...D.requests.filter(r=>r.status==='new'&&!D.reserved.some(x=>x.id===r.id&&r.k==='reservation')&&!D.viewings.some(x=>x.id===r.id&&r.k==='viewing')).slice(0,8).map(r=>'<li><b>'+E(r.kind)+'</b> · '+E(r.name)+(workOf(r)?' · “'+E(workOf(r))+'”':'')+' <small>'+ago(r.at)+'</small><br>'+contact(r)+'</li>')];
 $('#today').innerHTML='<div class="tiles">'+tiles+'</div><div class="two"><div><h2>Needs you</h2>'+(needs.length?'<ul class="list">'+needs.join('')+'</ul>':'<p class="empty">Nothing waiting. All calm.</p>')+'</div>'
  +'<div><h2>Live activity</h2>'+(D.activity.length?'<ul class="feed">'+D.activity.map(a=>'<li class="'+a.kind+'"><i></i><span>'+E(a.text)+'</span><small>'+ago(a.at)+'</small></li>').join('')+'</ul>':'<p class="empty">No activity yet. When visitors walk the gallery, it shows here.</p>')+'</div></div>'}
function requests(){const f=document.activeElement;if(f&&$('#requests').contains(f)&&/INPUT|SELECT|TEXTAREA/.test(f.tagName))return;
 const count=s=>D.requests.filter(r=>s==='all'||r.status===s).length,rows=D.requests.filter(r=>FILTER==='all'||r.status===FILTER);
 $('#requests').innerHTML='<h1>Requests</h1><p>Everything visitors asked for, newest first. Mark each one as you go.</p><div class="chips">'+['new','contacted','done','all'].map(s=>'<button data-f="'+s+'" class="'+(FILTER===s?'on':'')+'">'+s[0].toUpperCase()+s.slice(1)+' <small>'+count(s)+'</small></button>').join('')+'</div>'
  +(rows.length?'<div class="scroll"><table><tr><th>When</th><th>What</th><th>Name</th><th>Contact</th><th>Details</th><th>Progress</th></tr>'+rows.map(r=>'<tr class="st-'+r.status+'"><td>'+E(T(r.at))+'</td><td><b>'+E(r.kind)+'</b>'+(workOf(r)?'<br>'+E(workOf(r)):'')+'</td><td>'+E(r.name)+'</td><td>'+contact(r)+'</td><td>'+detail(r)+'</td>'
  +'<td><select data-k="'+r.k+'" data-id="'+E(r.id)+'">'+['new','contacted','done'].map(s=>'<option'+(s===r.status?' selected':'')+' value="'+s+'">'+s[0].toUpperCase()+s.slice(1)+'</option>').join('')+'</select><input placeholder="Note" value="'+E(r.note)+'" data-k="'+r.k+'" data-id="'+E(r.id)+'"></td></tr>').join('')+'</table></div>'
  :'<p class="empty">'+(FILTER==='new'?'No new requests. Well done.':'Nothing here.')+'</p>')}
function bars(rows){if(!rows.some(r=>r.n))return '<p class="empty">No visits in the last 30 days yet.</p>';
 const box=$('#vis-live'),W=Math.max(300,Math.round((box.clientWidth||720)-26)),H=W<500?150:190,P=28,max=Math.max(...rows.map(r=>r.n)),top=Math.max(4,Math.ceil(max/4)*4),bw=(W-P)/rows.length,y=v=>H-20-(H-34)*v/top;let g='';
 for(let i=0;i<=4;i++){const v=top*i/4;g+='<line x1="'+P+'" x2="'+W+'" y1="'+y(v)+'" y2="'+y(v)+'" class="grid"/><text x="'+(P-6)+'" y="'+(y(v)+4)+'" class="ax" text-anchor="end">'+v+'</text>'}
 rows.forEach((r,i)=>{const x=P+i*bw+2,w=Math.max(2,bw-4),h=H-20-y(r.n),rr=Math.min(4,w/2,h);const d=new Date(r.day+'T12:00:00');
  if(r.n)g+='<path class="bar" d="M'+x+','+(H-20)+'v'+(-(h-rr))+'q0,'+(-rr)+' '+rr+','+(-rr)+'h'+(w-2*rr)+'q'+rr+',0 '+rr+','+rr+'v'+(h-rr)+'z"/>';
  g+='<rect class="hit" x="'+(P+i*bw)+'" y="0" width="'+bw+'" height="'+(H-20)+'" data-tip="'+E(d.toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short'}))+': '+r.n+' visit'+(r.n===1?'':'s')+'"/>';
  if((rows.length-1-i)%(W<500?10:7)===0)g+='<text x="'+(i===rows.length-1?x+w:x+w/2)+'" y="'+(H-4)+'" class="ax" text-anchor="'+(i===rows.length-1?'end':'middle')+'">'+E(d.toLocaleDateString('en-IN',{day:'numeric',month:'short'}))+'</text>'});
 return '<div class="chart"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Visits per day, last 30 days">'+g+'</svg><div class="tip" hidden></div></div>'}
const share=(rows,label)=>{const tot=rows.reduce((a,r)=>a+r.n,0);return rows.length?'<table class="share"><tr><th>'+label+'</th><th>Visits</th><th></th></tr>'+rows.map(r=>'<tr><td>'+E(r.name)+'</td><td>'+r.n+'</td><td class="meter"><span style="width:'+Math.round(100*r.n/tot)+'%"></span></td></tr>').join('')+'</table>':'<p class="empty">No visits yet.</p>'};
function visitors(){$('#vis-live').innerHTML='<h1>Visitors</h1><p>The last 30 days. Anonymous: no names or addresses. The country is guessed from each visitor’s time zone.</p>'+bars(D.daily)
  +'<div class="three"><div><h2>Where they are</h2>'+share(D.countries,'Country')+'</div><div><h2>How they found us</h2>'+share(D.sources,'From')+'</div><div><h2>What they use</h2>'+share(D.devices,'Device')+'</div></div>'
  +'<h2>Paintings people love</h2><p><small>Opened = story opened · Looked = stood before it 4 s or more · Saved = favourites · On a wall = tried on their own wall · Listened = played the artist’s voice</small></p>'
  +(D.loved.length?'<div class="scroll"><table><tr><th>Work</th><th>Opened</th><th>Looked</th><th>Saved</th><th>On a wall</th><th>Listened</th></tr>'+D.loved.map(v=>'<tr><td>'+E(v.title)+'</td><td>'+v.opens+'</td><td>'+v.looks+(v.looks?' <small>('+Math.round(v.secs/v.looks)+' s each)</small>':'')+'</td><td>'+v.favs+'</td><td>'+v.walls+'</td><td>'+v.voice+'</td></tr>').join('')+'</table></div>':'<p class="empty">No visits yet.</p>')}
function collectors(){$('#collectors').innerHTML='<h1>Collectors</h1><p>'+D.collectors.length+' registered. They can see prices and reserve works.</p>'
  +(D.collectors.length?'<div class="scroll"><table><tr><th>Since</th><th>Name</th><th>Contact</th><th>Reserved</th><th>Follows</th></tr>'+D.collectors.map(c=>'<tr><td>'+E(T(c.at))+'</td><td>'+E(c.name)+'</td><td>'+contact(c)+'</td><td>'+c.holds+'</td><td>'+E(c.follows)+'</td></tr>').join('')+'</table></div>':'<p class="empty">No collectors yet.</p>')}
function header(){$('#live').innerHTML='<i class="'+(D.live.n?'on':'')+'"></i>'+D.live.n+' in the gallery now'+(D.live.names.length?' <small>· '+E(D.live.names.join(', '))+'</small>':'');
 $('#upd').textContent='Updated '+new Date(D.at).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'});
 const n=D.requests.filter(r=>r.status==='new').length,b=document.querySelector('nav a[href="#requests"] small');b.textContent=n||'';document.title=(n?'('+n+') ':'')+'Admin · Anjaan’s Art House'}
async function load(){try{const r=await fetch('/admin/data?key='+encodeURIComponent(K),{cache:'no-store'});if(!r.ok)throw 0;D=await r.json();header();today();requests();visitors();collectors();$('#off').hidden=true}catch(e){$('#off').hidden=false}}
document.addEventListener('click',e=>{const f=e.target.closest('[data-f]');if(f){FILTER=f.dataset.f;requests()}
 const m=e.target.closest('[data-m]');if(m){setTimeout(()=>{const t=document.getElementById('m-'+m.dataset.m);if(t){t.scrollIntoView({block:'center'});t.classList.add('flash')}},50)}});
async function save(k,id){const sel=document.querySelector('select[data-k="'+k+'"][data-id="'+CSS.escape(id)+'"]'),inp=document.querySelector('input[data-k="'+k+'"][data-id="'+CSS.escape(id)+'"]');
 const r=await fetch('/admin/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:K,kind:k,id,status:sel.value,note:inp.value})}),j=await r.json().catch(()=>({}));
 if(!j.ok){alert(j.error||'Could not save that.');return}const row=D.requests.find(x=>x.k===k&&x.id===id);if(row){row.status=sel.value;row.note=inp.value}sel.blur();inp.blur();header();requests();today()}
document.addEventListener('change',e=>{const el=e.target;if(el.dataset&&el.dataset.k&&$('#requests').contains(el))save(el.dataset.k,el.dataset.id)});
document.addEventListener('keydown',e=>{const el=e.target;if(e.key==='Enter'&&el.tagName==='INPUT'&&el.dataset.k)el.blur()});
document.addEventListener('mousemove',e=>{const h=e.target.closest&&e.target.closest('.hit'),c=h&&h.closest('.chart');document.querySelectorAll('.chart .tip').forEach(t=>{if(!c||!c.contains(t))t.hidden=true});
 if(!h)return;const t=c.querySelector('.tip'),b=c.getBoundingClientRect();t.textContent=h.dataset.tip;t.hidden=false;t.style.left=Math.min(b.width-150,Math.max(0,e.clientX-b.left-60))+'px';t.style.top=(e.clientY-b.top-40)+'px'});
document.addEventListener('touchstart',e=>{const h=e.target.closest&&e.target.closest('.hit');if(!h)return;const c=h.closest('.chart'),t=c.querySelector('.tip'),b=c.getBoundingClientRect(),x=e.touches[0].clientX;t.textContent=h.dataset.tip;t.hidden=false;t.style.left=Math.min(b.width-150,Math.max(0,x-b.left-60))+'px';t.style.top='-6px'},{passive:true});
// the prices form (its own reload keeps the tab)
const setPrice=async(slug,price)=>{const r=await fetch('/prices/set',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:K,slug,price})}),j=await r.json().catch(()=>({}));if(j.ok)location.reload();else alert(j.error||'Could not save that.')};
const pf=document.getElementById('price');if(pf)pf.onsubmit=e=>{e.preventDefault();setPrice(e.target.slug.value.trim().toLowerCase(),e.target.price.value.trim())};
document.querySelectorAll('button.rm[data-slug]').forEach(b=>b.onclick=()=>{if(confirm('Remove the price of '+b.dataset.slug+'? It will show “on request”.'))setPrice(b.dataset.slug,'')});
tab();load();setInterval(()=>{if(!document.hidden)load()},20000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)load()});
`;

export const CSS = `
:root{--ink:#1c1b19;--soft:#6b655b;--line:#e6e0d4;--paper:#f7f4ee;--card:#fff;--gold:#9a7428;--gold-l:#efe4cc;--warn:#9b3d1c;--ok:#3d6b45}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--paper)}
.top{position:sticky;top:0;z-index:5}header{background:#141311;color:#f3eee4;padding:14px 24px;display:flex;align-items:center;gap:18px;flex-wrap:wrap}
header h1{font:400 20px Georgia,serif;margin:0;letter-spacing:.02em}header h1 small{font:11px sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#b9a77f;margin-left:8px}
#live{font-size:14px;display:flex;align-items:center;gap:8px;margin-left:auto}#live i{width:9px;height:9px;border-radius:50%;background:#6b655b}#live i.on{background:#7fc28a;box-shadow:0 0 0 0 #7fc28a;animation:pulse 2s infinite}#live small{color:#b9a77f}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(127,194,138,.6)}70%{box-shadow:0 0 0 8px rgba(127,194,138,0)}100%{box-shadow:0 0 0 0 rgba(127,194,138,0)}}
#upd{font-size:12px;color:#8d8471}
nav{background:#1f1d1a;display:flex;gap:2px;padding:0 16px;overflow-x:auto}nav a{color:#cfc6b4;text-decoration:none;padding:11px 14px;font-size:14px;white-space:nowrap;border-bottom:2px solid transparent}
nav a.on{color:#fff;border-color:#c9a24e}nav a small{background:#c9a24e;color:#141311;border-radius:9px;padding:0 6px;margin-left:5px;font-size:11px;font-weight:600}nav a small:empty{display:none}
main{max-width:1200px;margin:0 auto;padding:24px}main h1{font:400 26px Georgia,serif;margin:8px 0 4px}main h2{font:400 19px Georgia,serif;margin:22px 0 10px}p{color:var(--soft)}
#off{background:#fbeee8;color:var(--warn);padding:10px 24px;font-size:14px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}.tile{background:var(--card);border:1px solid var(--line);padding:14px 16px;text-decoration:none;color:inherit;display:flex;flex-direction:column}
.tile b{font:400 34px Georgia,serif;line-height:1.1}.tile span{font-size:13px;color:var(--soft)}.tile small{font-size:12px;color:var(--gold);margin-top:4px}.tile:hover{border-color:var(--gold)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:28px}.three{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}
@media(max-width:860px){.two,.three{grid-template-columns:1fr}main{padding:16px}header{padding:12px 16px}#live{margin-left:0;flex:1}header{gap:6px 14px}header h1{width:100%}}
ul.list,ul.feed{list-style:none;margin:0;padding:0;background:var(--card);border:1px solid var(--line)}ul.list li{padding:10px 14px;border-bottom:1px solid var(--line);font-size:14px}ul.list li:last-child{border:0}.warn{color:var(--warn)}
ul.feed{max-height:560px;overflow:auto}ul.feed li{display:grid;grid-template-columns:10px 1fr auto;gap:10px;align-items:baseline;padding:8px 14px;border-bottom:1px solid var(--line);font-size:14px}
ul.feed i{width:8px;height:8px;border-radius:50%;background:#c8c0b0}ul.feed .visit i{background:#7fa6c2}ul.feed .art i{background:var(--gold)}ul.feed .talk i{background:#9b86b8}ul.feed .request i{background:var(--warn)}ul.feed .request span{font-weight:600}
ul.feed small{color:var(--soft);white-space:nowrap;font-size:12px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;background:var(--card);border:1px solid var(--line)}td,th{border-bottom:1px solid var(--line);padding:9px 11px;text-align:left;vertical-align:top;font-size:14px}
th{font:600 11px sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#8a7650;background:#fbf9f5}td small{color:var(--soft)}a{color:var(--gold)}
tr.st-done{opacity:.55}tr.st-contacted td:first-child{box-shadow:inset 3px 0 var(--gold)}tr.st-new td:first-child{box-shadow:inset 3px 0 var(--warn)}
td select,td input{font:inherit;font-size:13px;padding:4px 6px;border:1px solid var(--line);background:#fff;display:block;margin:0 0 4px;width:130px}
.chips{display:flex;gap:8px;margin:10px 0 14px;flex-wrap:wrap}.chips button{font:inherit;font-size:14px;padding:6px 14px;border:1px solid var(--line);background:#fff;cursor:pointer;border-radius:16px}.chips button.on{background:var(--ink);color:#fff;border-color:var(--ink)}.chips small{opacity:.7}
.empty{background:var(--card);border:1px dashed var(--line);padding:18px;text-align:center}
.chart{position:relative;background:var(--card);border:1px solid var(--line);padding:12px 12px 4px}.chart svg{width:100%;height:auto;display:block}.bar{fill:var(--gold)}.hit{fill:transparent;cursor:default}.hit:hover{fill:rgba(154,116,40,.08)}
.grid{stroke:#eee8dc;stroke-width:1}.ax{font:11px sans-serif;fill:#8d8471}.tip{position:absolute;background:var(--ink);color:#fff;font-size:12px;padding:5px 9px;pointer-events:none;white-space:nowrap}
table.share td.meter{width:40%;vertical-align:middle}#visitors>h1{margin-top:36px}.meter span{display:block;height:6px;background:var(--gold);border-radius:0 3px 3px 0;min-width:2px}
.decide{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin:10px 0 16px}.decide label{font-size:13px;color:var(--soft);display:flex;flex-direction:column;gap:3px}.decide input,.decide select,.decide textarea{font:14px sans-serif;padding:7px;border:1px solid var(--line)}
.decide button{padding:9px 18px;background:var(--ink);color:#fff;border:0;cursor:pointer;font:inherit}td button.rm{background:none;border:0;color:var(--warn);cursor:pointer;text-decoration:underline;font:inherit}
tr.flash{animation:flash 2.5s}@keyframes flash{from{background:var(--gold-l)}to{background:transparent}}
.login{max-width:380px;margin:12vh auto;background:#fff;border:1px solid var(--line);padding:28px}.login input{width:100%;font:16px sans-serif;padding:10px;margin:10px 0;border:1px solid var(--line)}.login button{width:100%;padding:11px;background:var(--ink);color:#fff;border:0;font:inherit;cursor:pointer}
`;

const page = (title: string, body: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title}</title><style>${CSS}</style>${body}</html>`;

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url || "/", "http://x"), p = url.pathname;
  if (!["/admin", "/admin/data", "/admin/status", "/manager"].includes(p)) return false;
  const html = (code: number, body: string) => { res.writeHead(code, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" }); res.end(body) };
  const key = url.searchParams.get("key") || "", allowed = !!ADMIN_KEY && key === ADMIN_KEY;

  if (p === "/manager") { res.writeHead(302, { Location: "/admin" + (key ? "?key=" + encodeURIComponent(key) : "") }); res.end(); return true }

  if (p === "/admin") {
    if (!allowed) { html(key ? 403 : 200, page("Admin · Anjaan’s Art House", `<form class="login" method="get" action="/admin"><h1 style="font:400 24px Georgia,serif;margin:0">Anjaan’s Art House</h1>
<p>${!ADMIN_KEY ? "The admin panel is switched off: set ADMIN_KEY on the server." : key ? "That key isn’t right. Please try again." : "Enter the admin key to open the panel."}</p><input name="key" type="password" autocomplete="current-password" placeholder="Admin key" autofocus><button>Open</button></form>`)); return true }
    const tabs: [string, string][] = [["today", "Today"], ["requests", "Requests"], ["visitors", "Visitors"], ["collectors", "Collectors"], ["prices", "Prices"], ["artists", "Artists"], ["certificates", "Certificates"]];
    const [prices, talks, apps, trust] = await Promise.all([pricesHtml(), matchesHtml(), applicationsHtml(ADMIN_KEY, baseOf(req)), trustHtml(ADMIN_KEY)]);
    html(200, page("Admin · Anjaan’s Art House", `<div class="top"><header><h1>Anjaan’s Art House <small>Admin</small></h1><div id="live"><i></i>…</div><span id="upd"></span></header>
<nav>${tabs.map(([id, t]) => `<a href="#${id}">${t}${id === "requests" ? "<small></small>" : ""}</a>`).join("")}<a href="/admin/site?key=${encodeURIComponent(ADMIN_KEY)}">Site: paintings, rooms, artist</a></nav></div><div id="off" hidden>Can’t reach the server just now. Trying again…</div>
<main><section id="today"><p>Loading…</p></section><section id="requests" hidden></section><section id="visitors" hidden><div id="vis-live"></div>${talks}</section><section id="collectors" hidden></section>
<section id="prices" hidden>${prices}</section><section id="artists" hidden>${apps || `<h1>Artists applying to exhibit</h1><p class="empty">No applications yet. Artists apply at <i>?apply</i> on the gallery.</p>`}</section><section id="certificates" hidden>${trust}</section></main>
<script>const K=${JSON.stringify(ADMIN_KEY).replace(/</g, "\\u003c")};${CLIENT}</script>`)); return true;
  }

  if (p === "/admin/data") {
    if (!allowed) { send(res, 403, { ok: false, error: "not allowed" }); return true }
    res.setHeader("Cache-Control", "no-store"); send(res, 200, await data()); return true;
  }

  // p === "/admin/status"
  if (req.method !== "POST") { send(res, 405, { ok: false }); return true }
  let b: any; try { b = await readBody(req) } catch { send(res, 400, { ok: false, error: "Could not read that." }); return true }
  if (!ADMIN_KEY || b?.key !== ADMIN_KEY) { send(res, 403, { ok: false, error: "not allowed" }); return true }
  const kind = clean(b.kind, 20), id = clean(b.id, 40), status = clean(b.status, 20), note = clean(b.note, 300);
  if (!Object.values(KINDS).includes(kind as any) || !id || !["new", "contacted", "done"].includes(status)) { send(res, 400, { ok: false, error: "That doesn’t look right." }); return true }
  await q(`INSERT INTO request_status (kind, id, status, note) VALUES ($1,$2,$3,$4) ON CONFLICT (kind, id) DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note, updated_at = now()`, [kind, id, status, note]);
  send(res, 200, { ok: true }); return true;
}

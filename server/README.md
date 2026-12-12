# Art House — live visitors server

Lets people who are in the 3D gallery at the same time see each other walk around: soft ivory silhouettes,
a name when you point at (or tap) someone, and "N visitors here" in the corner. Up to 30 people share one
copy of the gallery; when it is full a second copy opens by itself.

If this server is off or unreachable, the gallery still works exactly as before, one visitor alone.

Nothing personal is stored. A visitor is a random id, an optional first name (filtered, max 16 letters)
and a position, kept in memory only while they are connected. There is no chat.

## Try it on your computer

```
cd server
npm install
npm run dev
```

Then open `index.html` with VS Code Live Server. On `127.0.0.1` / `localhost` the page finds this server
by itself. Open it in two browser windows side by side (or a normal and a private window) and walk around in one.

To join from your phone on the same Wi-Fi, open the Live Server address with your PC's IP and add
`?live=http://<your-PC-IP>:2567`, for example `http://192.168.1.20:5500/index.html?live=http://192.168.1.20:2567`.

## Put it live (Railway)

1. `railway login`, then inside `server/`: `railway init` (new project) and `railway up`.
   Railway runs `npm run build` and `npm start` by itself.
2. In the Railway dashboard: **Settings → Networking → Generate Domain**. You get an address such as
   `https://art-house-live.up.railway.app`.
3. Still in Railway, **Variables**: set `ALLOWED_ORIGINS` to your website's address, e.g.
   `https://anjaansarthouse.com` (comma-separate several). Only pages from there can connect.
4. In `index.html`, set `const LIVE_URL='https://art-house-live.up.railway.app';` and publish the page.

Check it is up: opening the Railway address in a browser shows `ok`.

## Buying: "Speak to an Advisor"

Every painting's story panel has a **Speak to an Advisor** section:

- **View price & reserve** — a buyer registers once as a *collector* (name, email, mobile; a 6-digit code is emailed to confirm).
  From then on they see prices across the collection and can **reserve** a work: it is held for them for 48 hours, shown
  as *Reserved* in the gallery, and the advisor calls to arrange payment and delivery.
- **Request a call back** — name, phone, and when (as soon as possible, this evening, tomorrow morning…).
- **Book a private viewing** — at the Art House or by video call, in a free slot (the next 10 days); a video call gets its
  own meeting link (Jitsi, free, nothing to install), and the buyer gets a confirmation email.
- **Send an enquiry** — the written form.

Every request is **saved** in the PostgreSQL database (see *The database* below) and the manager hears **at once**:

- **Telegram** (instant, free): create a bot with @BotFather, send it a message from the manager's phone, then set
  `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` (the chat id: open `https://api.telegram.org/bot<token>/getUpdates`).
- **Email** as the written record (settings below). Replies go straight to the buyer.

**Prices** are kept only on the server, never in the public page. Set them on the **manager's page** (section *Prices*), by each work's link name
(the end of its share link), for example *bal-hanuman* → *₹ 4,50,000*. A work without a price is shown to collectors as
*"On request · your advisor will share it"*.

**The admin panel:** `https://<server>/admin?key=<ADMIN_KEY>` (or open `/admin` and type the key; the old `/manager` address
opens it too). It refreshes itself every 20 seconds and works on a phone. Tabs:

- **Today**: how many people are in the gallery right now, visits today (on a phone, from abroad, average length), new requests,
  works reserved (with the time left), viewings coming up, artists waiting; a *Needs you* list and a *Live activity* feed
  (visitors arriving, opening, saving and standing before paintings, and every request as it comes in).
- **Requests**: every reservation, call back, viewing, enquiry and new collector, with one tap to call or email. Mark each one
  *New → Contacted → Done* and add a short note.
- **Visitors**: visits per day (30 days), where visitors are (the country guessed from their time zone), how they found the
  gallery (Instagram, Google, WhatsApp…; add `?utm_source=instagram` to links you post), phone or computer, the paintings people
  love, and what they told the *find your painting* advisor.
- **Collectors**, **Prices**, **Artists** (applications, accept or decline) and **Certificates**.
- **Site: paintings, rooms, artist** (`/admin/site?key=…`): changes the gallery itself without touching `index.html`.
  See *Site management* below.

### Site management

Six tabs: **Paintings** (name, series, year, size, medium, available or sold, show or hide, photos, story, and where it
hangs), **Rooms & walls** (each room's name for visitors, its series, its end-arch painting, and the left and right walls in
order, 1 = nearest the entrance), **Series** (rename, order, which room), **The artist** (name, city, Instagram, photo,
biography, education, exhibitions, press, photos from exhibitions and press cuttings with a caption and link, and a studio
video by YouTube link), **The gallery** (see below) and **Versions**.

**The gallery tab** holds what makes the gallery look real and trustworthy. Each piece appears on the website only once
it is filled in (nothing shows a blank or a made-up value):

- *Contact*: email, phone, WhatsApp number, address. Shown in *Contact us*; the email and phone are also used by the buying
  sheets. Empty, the website shows only the call-back and enquiry forms.
- *Business*: registered name, GSTIN, and the grievance officer's name and email (Indian e-commerce rules ask for one).
  Printed on the policy pages; the registered name also shows in *Contact us*.
- *Who we are*: people with photo, role and one line. Adds *About us → Who we are* to the menu.
- *From our collectors*: real buyers' words (quote, name, city, the painting they bought). Shown in *How buying works* and
  *Who we are*. Only with the buyer's permission.
- *Where our paintings live*: each painting sold and the city it went to (the city only, never the buyer). Gold lines from
  Bhopal on the landing page's globe, once there are 3 or more. The city must be one the globe knows (`src/geo.ts`, with a
  list to choose from); the editor says when it isn't.
- *Policies*: Privacy, Terms of sale, Shipping & delivery, Returns & refunds. Each box starts with the standard text;
  edit it, or *Back to the standard text* to undo your edits. Leaving a box unchanged keeps the standard text, so later improvements
  to the standard text reach it.

**The landing page** (the list view, `index.html`: `landHero` … `landFoot`, `landMenu`, and `GLOBE`): *View as list* opens a page of
its own, in the style of dagworld.com (the user's choice, 12 Dec 2026; our own words and pictures): the user's photo at the top
(`LPHOTO`, beside the name, never under it), sliders for the collections on view and for paintings in focus, the collection with its search
and filters, the house, the artist, the gallery in 3D, a globe, collectors' words, the people, and a foot with every way to reach
the gallery. Each part that needs details from the admin shows only once they are filled in. The globe asks `GET /globe` (`src/globe.ts`): visits by country from the
`visits` table (right now = heard from in the last 75 s; and the last 30 days), placed by time zone (`src/geo.ts`, made from
the IANA time zone table), worked out at most every 20 s. No names or exact places. "N people are in the gallery right
now" shows from 2 people, "N visits from M countries" from 100 visits. The land is drawn from a small map made once from
Natural Earth's public data.

**Policy pages** (`src/legal.ts`): `/privacy`, `/terms`, `/shipping`, `/returns` (also with `.html`). They use the published
text (or the standard text), fill in the deposit percentage and reservation hours from the settings, and end with the
business and contact details that are filled in. Links to them are in *Contact us*, *How buying works*, *Who we are* and at
the foot of the menu. **The standard text is a draft written for this gallery, not legal advice: have a lawyer or CA read
it before launch.** `/certificate/sample` shows what a buyer's Certificate of Authenticity looks like (marked SAMPLE,
with no buyer and check code 00000000); it is linked from *How buying works* and *Verify a certificate*.

- **Draft, Preview, Publish.** Every change saves itself as a draft a moment later. *Preview* opens the gallery with the
  draft (`/?draft=<token>`, with a "Preview of your draft" label; nobody else can see it). *Publish* makes it live; visitors
  get it the next time they open or reload the gallery. Before publishing it lists anything that may look wrong (a painting
  with no photo, a room with fewer than 3 paintings, an arch painting in the wrong room).
- **Versions.** Each publish is kept; *Open as draft* brings one back (then Preview, Publish). *Undo all changes not yet
  published* and *Start again from the website's built-in copy* are there too.
- **Photos** are made smaller in the browser (2800 px and a 900 px copy, JPEG) and kept in the database (table `media`),
  served from `/media/<id>.jpg` and `/media/<id>-s.jpg`, cached for a year. Photo 1 hangs on the wall; photo 2 is the
  painting in a room (the Prints shop uses it). A photo can also be added by its web link (Cloudinary etc.).
- **Link names stay.** A painting keeps its link name (`?work=…`, the share page `/w/<name>.html`, prices, likes, statistics)
  when it is renamed. A new painting gets its link name from its name when first published.
- **Hanging.** A painting left on *Automatic* hangs as before (each series together, on the wall with more room). As soon as
  a room has any painting placed by hand, the numbered ones hang in order on their wall and the automatic ones follow.
  *Place all of these by hand* sets every painting to where it hangs now (checked: the same positions). A series split
  across walls gets its title over each part. The arch follows the gallery's rule (the painting chosen, else The Surya
  if in the room, else the room's last painting); the editor shows which one it is now.
- A painting with no photo is kept off the walls until it has one (the Golden Frame is the exception: it is unveiled later).
- How it reaches the page: `site.ts` puts the published content into `index.html` at the `<!--AH_SITE-->` marker as
  `window.AH_SITE`, and the page replaces its own `ART`, `SECS`, `ARTIST` and `MROOMS` with it. With nothing published,
  the page is exactly as written. `classic.html` is never changed.
- Not covered yet: guest artists' halls (still in `index.html`), and the Hindi translation of text changed here (it shows
  in English on the Hindi page until translated). It works only on the server-hosted site, not on a copy opened as a file.

`/enquiries?key=…` gives the requests as JSON. The panel also shows:

- **What visitors love** (last 30 days, per painting): how often its story was opened, how many people stood before it
  for 4 seconds or more (and for how long on average), how many saved it as a favourite, tried it *on their wall*, or
  listened to the artist's voice. This is anonymous: a random number per visit, no names, no addresses.
- **Collectors following a series**: registered collectors who asked *"Tell me first about new works in …"*
  Write to them first when a new painting joins that series.

A call-back request also lists the paintings the visitor saved as favourites ("Also saved: …").

**Visitors abroad.** Prices stay in rupees; a visitor outside India also sees roughly what that is in their own
currency (guessed from where they are, and they can change it), e.g. *₹ 4,50,000 · ≈ US$4,860*. The rates come from
ExchangeRate-API's free daily rates through `GET /rates` (fetched at most twice a day, kept in the database). Times are
shown in the visitor's own time zone with India time beside them, and every request tells the advisor the visitor's time zone
("Their time now: Tue 1:30 am (America/New_York)"), so a call back for "this evening" means *their* evening.

| Variable             | Default            | What it does                                                    |
|----------------------|--------------------|-----------------------------------------------------------------|
| `MANAGER_EMAIL`      |                    | Who receives the requests by email                              |
| `SMTP_HOST` `SMTP_PORT` `SMTP_USER` `SMTP_PASS` `MAIL_FROM` | | The mailbox that sends them (and the collectors' codes)      |
| `TELEGRAM_BOT_TOKEN` `TELEGRAM_CHAT_ID` |    | Instant alerts on the manager's phone                           |
| `ADMIN_KEY`          |                    | Opens the manager's page (use a long random word)               |
| `ADVISOR_HOURS`      | 10 am – 7 pm IST   | Shown to buyers ("Your advisor answers …")                      |
| `VIEWING_TIMES`      | 11:00,13:00,15:00,17:00 | Private-viewing times (India time)                         |
| `VIEWING_DAYS`       | 1,2,3,4,5,6        | Days with viewings (0 = Sunday)                                  |
| `RESERVE_HOURS`      | 48                 | How long a reservation holds a work                             |
| `DATABASE_URL`       | (from `.env` here) | The PostgreSQL database (on Railway: from its PostgreSQL service) |
| `DATA_DIR`           | `./data`           | Where artists' application photos are kept (until Cloudinary is connected) |
| `RAZORPAY_KEY_ID` `RAZORPAY_KEY_SECRET` |    | Turns on the online 20% deposit (from your Razorpay dashboard → API keys) |
| `DEPOSIT_PERCENT`    | 20                 | The deposit that secures a reserved work                        |
| `SITE_URL`           |                    | The gallery's address, printed on certificates (e.g. https://anjaansarthouse.com) |
| `PUBLIC_URL`         | (this server's address) | The address artists' photos are served from in exhibition entries |
| `ANTHROPIC_API_KEY`  |                    | Turns on the AI picks in "Find your painting" (from console.anthropic.com → API keys). Without it the page picks by itself; conversations are kept either way |
| `MATCH_MODEL`        | claude-opus-5-5    | The Claude model that reads the conversation                    |
| `MATCH_EFFORT`       | low                | How long it thinks (low keeps the answer quick; medium or high for more care) |
| `MATCH_DAILY_MAX`    | 400                | The most AI answers a day (a ceiling on the cost); past it, the page picks by itself |

## The local database (this computer)

PostgreSQL 17 is installed as a Windows service (`postgresql-x64-17`, port 5432, starts with Windows). Its tools
(`psql`, `pg_dump`) are on the PATH.

- Database **`arthouse`**: the gallery server's data on this computer. Database **`arthouse_test`**: for automated tests only.
- Both are owned by the account **`arthouse`**; both use UTC (as the live server will), with the `btree_gist` extension.
- The passwords are in `server/.env` (never committed): `DATABASE_URL` for the server, and `PG_SUPERUSER_PASSWORD` for the
  `postgres` superuser (maintenance only).
- Look inside: `psql "<DATABASE_URL from .env>"`, then e.g. `\dt` to list tables.
- An old, empty-looking `C:\Program Files\PostgreSQL\15\data` folder from a 2024 install was left untouched.

## Artists apply to exhibit

The gallery's menu has **Exhibit with us**: an artist anywhere fills in their details, a statement and up to 8 photos (made
web-sized in their browser). Share the link `https://<gallery>/?apply` to invite artists directly. Each application is saved
(in the database; photos in `data/applications/<id>/`), the manager is alerted, and the artist gets a confirmation.
On the manager's page, **Accept** (choose a hall and dates) or **Decline**; the artist is emailed either way. An accepted show
gets its ready-made entry for `EXHIBITIONS` in `index.html` (photos served from `/art/<id>/<n>.jpg`, public only once accepted).

## Certificates, the registry and deposits

- **Registry:** every painting shows a registry number (`AAH-` + six characters, worked out from its link name).
- **Certificates of Authenticity:** on the manager's page, *Issue certificate* when a work sells. It gets a number
  (`AAH-C-2026-0001`) and a private check code; open it, print it on good paper, and have the artist sign it.
- **Verify a certificate:** anyone can check a certificate in the gallery's menu (or the link
  `https://<gallery>/?verify=AAH-C-2026-0001&code=XXXXXXXX`). It shows the work, never the buyer's name.
- **Deposit:** with Razorpay keys set, a collector who has reserved a work sees **Pay the 20% deposit**; it opens Razorpay's
  own secure window (Indian and international cards, UPI, net banking). Payments are confirmed by checking Razorpay's
  signature with your secret, then the manager is alerted and the buyer gets a receipt. Without keys, the advisor sends bank
  details with the invoice.

Protections: robots that fill a hidden field are ignored; limits per visitor (5 enquiries or call backs in 15 minutes,
codes 3 per email in 15 minutes, 5 tries per code, a code lasts 10 minutes); the manager's page needs the key.

## The database

All records live in **PostgreSQL**: collectors, requests, reservations, prices, payments, certificates, artists' applications and
the visitor statistics. The tables are created and upgraded automatically when the server starts (the numbered steps in
`src/db.ts`), so a new database needs nothing but `DATABASE_URL`. The database itself refuses a second hold on a painting at
the same time, a second booking of a viewing slot, and a payment recorded twice.

- `npm run db:import` copies records kept in files before the database (`data/*.jsonl`, `prices.json`) into it. Safe to run
  again; the files are left as a backup.
- `npm run db:reset-test` empties the **test** database (`arthouse_test`) for the automated tests; it refuses any other database.

Note: artists' application photos are still kept as files in `data/applications/` until Cloudinary is connected; on Railway,
attach a **Volume** at `/app/data` for them until then.

## Settings (environment variables)

| Variable          | Default | What it does                                                        |
|-------------------|---------|---------------------------------------------------------------------|
| `PORT`            | 2567    | Port to listen on (Railway sets this itself)                        |
| `ALLOWED_ORIGINS` | (any)   | Website addresses allowed to connect; set this in production         |
| `MAX_VISITORS`    | 30      | Visitors per copy of the gallery                                     |
| `MAX_PER_IP`      | 20      | Connections from one network at once (a school group still fits)    |

## Tests

With the server running for testing (`MAX_PER_IP=500 npm run dev`, since every test visitor comes from
one address), run `npm test`: joining, names, moving, leaving, flood protection, a full gallery opening
a second copy, and 100 visitors walking at once.

## Files

- `src/index.ts` — starts the server (and answers `ok` on `/` and `/health`)
- `src/GalleryRoom.ts` — one shared copy of the gallery: who is where, sent out 10 times a second
- `src/enquiry.ts` — written enquiries
- `src/advisor.ts` — collectors, prices, reservations, call backs, private viewings, the manager's page
- `src/admin.ts` — the admin panel (`/admin`)
- `src/sitecms.ts` — site management: the draft, publishing, versions, photos (`/media/…`), share pages for edited paintings
- `src/sitecms-page.ts` — the Site editor page itself (`/admin/site`)
- `src/site.ts` — serves the gallery's pages (and puts the published content into `index.html`)
- `src/legal.ts` — the policy pages and the sample certificate, with the standard policy text
- `src/globe.ts` — `/globe`: visitors by country for the landing page's globe
- `src/geo.ts` — rough places for time zones and cities (generated from the time zone table; add a city by hand if needed)
- `src/util.ts` — shared checks, records, email and Telegram alerts
- `src/names.ts` — cleans visitor names and blocks rude ones (extend the list as needed)
- `test/smoke.ts` — the tests above

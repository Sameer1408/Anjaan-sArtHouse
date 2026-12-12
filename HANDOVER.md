# Handover: Anjaan's Art House

You are taking over an ongoing project. Read this whole brief before doing anything, then read the memory notes and code it points to. The person you are working with is the artist's son. He is not a programmer: explain things in plain English, keep replies short, and ask before big changes.

## 1. What this is

**Anjaan's Art House** is a walkable 3D virtual art gallery on the web, for the painter **Anjaan Vivek** (Bhopal, India; born 1972; his concept is the *Pictorial Biography in a Single Frame*). It is the user's father's gallery. Visitors walk real exhibitions in the browser and buy original paintings from home.

**Master plan (the yardstick for every decision):** an international virtual gallery and art fair. Ordinary collectors anywhere can walk exhibitions and buy real art; artists anywhere can exhibit. Anjaan Vivek is the flagship, guest artists come next, and private sales and auctions come later, once there is a documented sales record. Everything must feel professional, trustworthy and world-class to a collector in London, Dubai or New York.

## 2. Where things are

- **Repo:** GitHub `Sameer1408/Anjaan-sArtHouse`; local path on the original PC: `D:\Anjaan's Art House`.
- **`index.html`:** the whole site (three.js r128, one large file, about 585 KB, no build step). Open it with VS Code Live Server.
- **`server/`:** Node 20, TypeScript, Colyseus 0.16 (live visitors) and PostgreSQL through node-postgres. Plain SQL migrations live in `server/src/db.ts` (MIGRATIONS, applied at startup; never edit a step that has run, add a new one). Run it with `cd server && npm install && npm run dev` (port 2567). Read `server/README.md`.
- **Server modules:** `advisor.ts` (Speak to an Advisor, collectors, prices, reservations, the manager page), `enquiry.ts`, `artists.ts` (artist applications), `trust.ts` (certificates, Razorpay deposits), `match.ts` ("Find your painting" AI), `GalleryRoom.ts` (live visitors).
- **`server/.env`** holds secrets (DATABASE_URL and others). It is gitignored and must never be committed or shown. Create your own on a new machine. Local Postgres: databases `arthouse` and `arthouse_test`, role `arthouse`, with the btree_gist extension.
- **`index-v2.html`:** an alternative floor plan, PARKED. Don't extend it unless asked.
- **`classic.html`:** the site as it was on 8 Dec 2026 (the curved gallery with white walls and the realistic frames), before the entrance photo and the straight corridor. Kept to compare and to return to. The server shows it at `/classic` (not indexed by search engines), and its live visitors use their own room (`classic`). Don't extend it unless asked.
- **`marketing/`:** an Instagram reel and its build scripts.
- **`assets/`:** logos (the user's original calligraphic mark, always use these), the advisor model `manager.glb`, `plant.glb`, the globe, and `hall-4`, `hall-5` (photos of the 3D hall; since 12 Dec 2026 no longer in *The gallery in 3D*, at the user's wish, only fallbacks for two *At the house* cards; taken in the 3D gallery with the floating room titles hidden: retake them if the hall changes a lot).
- **Paintings:** hosted on Cloudinary. The catalogue is the `ART` array near the top of the script in index.html (once something is published in the admin panel's **Site** section, that replaces it on the server-hosted site; see *Site management* below): 27 works in series (World Frames, Udaan, Prahar, Mythological, Rani Kamlapati, Abstract & Contemporary, Mother & Child, Golden Frames). 3 are sold.
- **Prints (9 Dec 2026):** a shop of its own, kept apart from the originals (the user's wish: a print option beside an original doesn't look right). Open it from **Prints** in the top bar, "Shop prints" in the phone menu and in The House menu, or with `?prints` (`?prints=<painting-slug>` opens that print). Every Anjaan Vivek painting with at least two photos is in it; each card shows the painting's **second** photo, the painting hung in a room (the user's choice). There are three sizes, kept to the painting's shape. Live size is 4 ft wide for a landscape or square painting and 3 ft wide for a portrait one, and never more than 4 ft on any side (the user's rule; so Kunti and Shiva Parvati are 24 × 48 in). Medium is two thirds of Live size, Small half. In the list a card shows only the picture and the painting's name (the user's wish); everything else is on the print's own page. Clicking a print opens it: all its photos, the sizes, a drawing of the chosen size to scale above a sofa, quantity, Add to cart, Buy now, a Like heart (the same favourites as the gallery's Save), and a link to the original in the gallery. The cart stays in the visitor's browser (`ahCart`). Checkout asks for name, phone or email and delivery address, and the order arrives as an enquiry "Print order · n prints" (admin panel, and Telegram/email once set up). There is no online payment yet: visitors are told the team confirms the price, delivery and payment before anything is charged. **Prices:** set `PRINT_PRICE` in index.html (rupees per print for small, medium and live). While they are 0 no prices show; once all three are set, prices and a total appear, with a converted price for visitors abroad. The series and "Liked" filters, like the list view's filters, stay folded behind a **Filters** button (showing how many are on) on laptops as well as phones: the user doesn't want every filter always on screen. All the code is in the `// ---- Prints` block (`openShop`, `prSize`, `cartRender`, `cartSend`).
- **Halls and rooms (Dec 2026):** the gallery is one straight corridor at a time. Anjaan Vivek's works hang in rooms walked one after another, then each guest artist has a hall of their own (`?hall=room-2`, `?hall=<artist-slug>`; `?hall=main` is Room I). Only the room you are in is built; moving on reloads the page behind a "Now entering" screen. The user chose the rooms: I Abstract & Contemporary, Mother & Child; II Mythological Works, Prahar Anthology, Rani Kamlapati, Udaan Series; III The World Frames; IV The Golden Frames (the user didn't name Prahar Anthology and Rani Kamlapati; they were put in Room II). Change them in the admin panel's **Site → Rooms & walls** (or, for the built-in copy, `MROOMS` in index.html; `arch:'Title'` picks a room's arch painting). A room with fewer than 3 works joins the one before it, so Room IV appears only once the Golden Frames have pictures. The sketches and the custom-work wall are in the last room. Each hall ends in a white plaster alcove holding its arch painting under a brass picture light. Archways on both sides of the alcove open onto passages, lettered with the next hall's name, and the "Next" card's button, or a click on either opening, walks the visitor through (`hallWalk`). The start wall works the same way in reverse: two arched doorways either side of the introduction open onto a passage lettered "Previous room" or "Previous hall" with that hall's name. Clicking either doorway, or the button on the "Previous" card, walks the visitor through (`hallWalkBack`). Scrolling never takes anyone into another hall on its own; the user wants a click at both ends. At the end, scrolling stops at the alcove with the "Next" card showing. At the start, scrolling back turns the visitor round to face the start wall and shows the "Previous" card (`hallFaceBack`). Scrolling forward again carries on down the hall. The artist's photo on the start wall has no frame (the user's choice): it is a print on a thin dark backing with a soft shadow (`buildPortrait`). **The Empty Frame** (Room III; replaces the old "Commission a Pictorial Biography" text panel). It hangs on the bare right-hand wall, across from the middle of the World Frames (`SLOT.bio`; if that wall is ever full it falls back to the end of the World Frames). It is a blank primed canvas in a World Frames brass frame, with pencil scenes that draw themselves in as you approach, and the user's invitation text. A click opens "Their story, in one frame" (the `#efStory` panel, `FSTORY` in index.html): whose story (grandfather, grandmother, parents, own, family business, someone else), who they were, five chapters, then contact. Every step can be skipped: a "Skip to your details" link jumps straight to contact, the name is optional, and an empty step's button reads "Skip". Each chapter is sketched onto the canvas as it's written. The draft stays in the visitor's own browser (`ahBio`), and other visitors never see it. It is sent as an enquiry with the topic "Pictorial biography · …", chapters laid out, so it shows in the admin panel; `server/src/enquiry.ts` now accepts messages up to 6,000 characters for this. Visitors are told: if the story is selected, the team gets in touch to take it forward. The panel's element ids start with `ef` because the intro film already uses `story`, `stB` and `stGo`. Other visitors are seen only in the same room or hall: each one is its own live room (`filterBy(["hall"])`). The halls loop, so Room I's previous hall is the last guest hall. Works from other rooms are never hung (`a.away`/`a.skip`) and get no wall glow; earlier their glows all piled up at the start wall and made a white glare. `?hall=curved` shows the old curved layout.
- **Site management (10 Dec 2026):** the user asked to manage the gallery themselves "so that i dont want to need to give prompt again and again". The admin panel has a **Site: paintings, rooms, artist** link (`/admin/site?key=…`, `server/src/sitecms.ts` and `sitecms-page.ts`). In it the user can change every painting (name, series, year, size, medium, sold, show or hide, photos by upload or link, story), choose each painting's room, wall (left or right as you walk in) and number (1 = nearest the entrance), the end-arch painting, room names (shown in the hall menu and on the passages), series names and order, and the artist's text and photo. Changes save as a draft; **Preview** shows the draft (`/?draft=<token>`), **Publish** makes it live, and **Versions** keeps every publish (open one as the draft to go back). Uploaded photos are kept in the database and served from `/media/…`. Renaming keeps a painting's link name, so prices, likes, statistics and share links keep working. How it works: `server/src/site.ts` puts the published content into index.html at `<!--AH_SITE-->` as `window.AH_SITE`; the page replaces its own `ART`, `SECS`, `ARTIST` and `MROOMS` in place (so the literals stay readable by `tools/share-pages.js` and by the Site section's first draft). Paintings placed by hand hang through `hangByHand()` in index.html; a series split across walls gets extra titles (`XRUN`). A painting with no photo is kept off the walls (except the Golden Frame). With nothing published the page is exactly as before (tested: every painting in the same place). Not covered yet: guest artists' halls, and Hindi for text changed there (it shows in English until translated). **Important for future changes:** once the user has published, the live gallery's paintings, rooms and artist text come from the database, not from index.html, so edit index.html's `ART`/`MROOMS`/`ARTIST` only for the built-in copy, and tell the user to make content changes in the Site section.

## 3. Standing rules from the user (follow them strictly)

- **Painting colours are sacred.** Painting surfaces use an unlit MeshBasicMaterial with `toneMapped:false` and `fog:false`, and no overlays. Never use a painting as a dimmed background.
- **Plan first** for any larger or layout change. Show the plan and wait for "go ahead". Small fixes can go ahead directly.
- **Test in a real browser.** The original PC used Puppeteer with real-GPU flags (`--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`). Take screenshots and look at them before saying something works. Report failures honestly.
- **Look and feel:** dark, luxurious and restrained. The user rejected ornate decoration as "cheap" and prefers plain surfaces. Walls are white in both themes.
- **Sound:** calm piano music only. No footsteps, no auto-tour.
- **Phone controls:** "a display, not a game", so no joystick. Swipe up or down to glide; drag and hold keeps walking. On laptops, arrow keys and the mouse wheel.
- **Series hanging:** each series hangs whole on one wall, with the same gap between series as inside them, and titles above.
- **Visitors never see placeholders.** Hide anything not yet real. Prices are never in the public page; they are shown only to registered collectors through the server.
- **Fairness:** guest artists get equal treatment (equal bays, names only).
- **Never** put the user's private details in requests to outside services. Don't commit unless asked.
- **Watch for this bug:** a `//` comment added in the middle of a minified line silently comments out the code after it. This has happened several times.

## 4. What is built (as of 6 Dec 2026)

**The gallery**
- A curved main hall: plain barrel vault, beige stone floor, heritage round arches.
- Two dark rotundas: The World Frames and The Golden Frames.
- A Sketches room, an upstairs Salon (private viewing and auctions) with a staircase and glass lift, a glass entrance onto a blurred garden, plants, and a 3D advisor at the reception.
- Live visitors (see each other walking), "View as list", Hindi and English, currency display for visitors abroad, and time zones.

**Two phases**
- **Launch** (now): the founder's inaugural exhibition fills the main hall.
- **Artists** (from GRAND_FROM = 2027-02-01, a DRAFT date; preview with `?phase=artists`): guest artists get equal bays in the main hall, each starting with an intro panel. A welcome wall carries the logo, raised in plaster. Anjaan's works move to the Founder's Collection through the first archway on the right:
  - a walkway with the reception desk and advisor
  - About the Artist on the wall facing the desk
  - behind the desk, an "Udaan" relief frieze generated from his three Udaan paintings
  - a curved hall with the World Frames and Golden Frames rotundas facing each other
  - Custom Work ("Commission a Painting") on the far end wall

**The opening film**
- Plays on the first visit; scroll to play it, with Skip always available.
- Default is illustrated ivory line art (`storyMake`); a 3D version is at `?story=3d` (`storyMake3D`). The user has not yet chosen between them.
- The story of Udaan – 1 Red: painted in the studio, signed and given its certificate, photographed and hung online, visitors arrive.
- Then a buying chapter (`buyMake`): found from home, then "View price & reserve" (held 48 h), then a private viewing by video call, then the 20% deposit with the balance before shipping.
- Then the red sold dot, crated, flown, and delivered to a home.
- Scroll position P maps to film time p through `inner()` / `outer()` in the STORY controller.

**Front page:** (redesigned Dec 2026, "Curtain reveal") a dark gallery wall: the white logo and tagline appear first, then a brass picture light comes up and The Surya fades in, centred, in a gold frame with a museum label beside it; then the Enter button and the links. Any tap, key or scroll hurries the reveal; it is quick on a reload and for reduced motion. The live-visitor name box moved off the front page: a small card asks once, after entering (`nameAsk`).

**Buying (server):**
- Register once as a collector (email code) to see prices.
- Reserve a work for 48 h, request a call back, book a private viewing (in Bhopal or by video call), or send an enquiry.
- The manager is alerted by Telegram and email.
- The admin panel is at `/admin?key=ADMIN_KEY` (`server/src/admin.ts`; `/manager` redirects there). Tabs: Site (paintings, rooms, artist: see *Site management* above), Today (live visitor count, Needs you, live activity feed), Requests (new → contacted → done, with notes), Visitors (visits per day, country from time zone, source such as Instagram, device, paintings people love), Collectors, Prices, Artists, Certificates. It refreshes every 20 s. Visits are anonymous: the page sends one "arrived" note per visit (time zone, source, device, language), then a heartbeat every 30 s.
- Other parts: favourites, search and filters, "See it on your wall", brushstroke zoom, the registry (AAH numbers), certificates of authenticity with public verification, a "How buying works" sheet, and a Razorpay 20% deposit (hidden until keys are set).
- Artists apply at `?apply`.

**Landing page (12 Dec 2026, not committed):** *View as list* opens a landing page. The user's first version (a lit wall) was not liked; this second version follows dagworld.com, which the user pointed to ("make it like this"). Only its style and layout were followed: the words and pictures are our own. It has:
- a white page, always (also in the dark theme), Cinzel capitals in tan for titles, tan buttons, beige and charcoal panels
- a white header: logo, Walk in 3D, Search, and Menu (a full-screen menu of every part of the page and the house, and the policies)
- the top: the user's photo of Anjaan Vivek with a visitor beside The Surya (on Cloudinary; `LPHOTO` in `index.html`), on the right, with the name and two buttons on the hall's deep blue beside it. Nothing is drawn over the photo. On a phone the photo is on top, whole, and the words below.
- Commission a painting uses the user's photo of the artist sketching (`CUSTOM.photo` in `index.html`): on the landing page's card, the Commissions card in the collection, and the commission page itself (it used to show his portrait).
- At the house: How buying works shows the painting Uttejana (filling the whole picture, at the user's wish), and Exhibit with us shows the user's photo of visitors at one of his exhibitions (`LEXHIBIT` in `index.html`).
- **Current exhibition** (`#lexh`, 12 Dec 2026, the user's idea): the front page no longer lists every painting. Under the banner, cards side by side, one per artist (the user's sketch): the painting fills the card, slightly cropped, with a round photo of the artist on the card's bottom edge, beside their name (the user's choice after a corner photo over the painting looked wrong); on hover (on a phone, as it scrolls to the middle) the photo turns transparent and the painting draws back to show itself complete. The founder's card shows **The Eravat** (`XPICK`); guest artists (GRD) get cards when their exhibitions open. A click opens the artist's page; *See all paintings* opens the whole collection. Both are the old collection (`#lcol`) shown as a page of its own (`colOpen(who)`, `#list.coll`, browser Back closes it). *In focus* is off the front page; *On view* stays. The dates line uses `GRAND_FROM` (a DRAFT date).
- **How buying works** (the `#buying` sheet, rebuilt 12 Dec 2026 at the user's wish to be interactive): Uttejana stays in view (whole, nothing over it) with a row of six stops; each step has something to try: a 48-hour hold clock, a letter that opens, the deposit bar, a balance slider, *Where is home?* (a dot map from Bhopal to the visitor's country, guessed from their time zone, with delivery times read from `SHIPPING`), a certificate that turns over, and the returns days (`RETURN_DAYS`). Words still come from `buySteps()`/`SHIPPING`; percentages only, never prices. Code: `buyFill`, `buyW`, `buySet` in `index.html`; Hindi DRAFT.
- On view: a slider, one slide per collection (works, years, room; View shows it in the collection, Walk to it in 3D goes there)
- In focus: a dark slider of paintings with a story (Explore opens the painting)
- the collection with its search and filters, then At the house (commission, prints, how buying works, exhibit with us), the artist, the gallery in 3D, the globe, collectors' words and the people (once filled in), a charcoal foot (contact, Register as a collector, Instagram, policies) and a round back-to-top button
Tested on desktop, tablet and phone, in light, dark and Hindi (new words are DRAFT), with reduced motion and with no 3D. Details are in server/README.md.

**Trust and credibility (11 Dec 2026, not committed):** everything below shows on the website only once it is filled in.
- Admin → Site → **The gallery** tab: contact (email, phone, WhatsApp, address), business (registered name, GSTIN, grievance officer), *Who we are* (people with photo, role, one line; adds *About us → Who we are* to the menu), *From our collectors* (real buyers' words, shown in "How buying works" and "Who we are"), and the four policies.
- **Policy pages** `/privacy`, `/terms`, `/shipping`, `/returns` (`server/src/legal.ts`): DRAFT standard text written for this gallery, editable in the admin, with the business and contact details added at the end. Linked from Contact us, How buying works, Who we are and the foot of the menu. **A lawyer or CA must check them before launch.**
- **Sample certificate** `/certificate/sample` (marked SAMPLE, no buyer), linked from How buying works and Verify a certificate.
- **The artist** tab also takes photos from exhibitions and press cuttings (caption + link) and a studio video (YouTube link); both appear in About the Artist.
- The DUMMY email and phone were removed from `index.html`; Contact us shows only the forms until real details are entered.
- The photo hint in the editor asks for a close-up of the signature and the back of the canvas.

**"Find your painting":** about 5 s after the gallery finishes appearing, an advisor card offers 7 personality questions and then 2–3 picks with reasons. The AI is Claude (`claude-opus-5-5`, effort low, with server-side fallbacks) in `server/src/match.ts`. It needs `ANTHROPIC_API_KEY`, which is NOT set yet, so the page's built-in tag matcher answers for now. The conversations are saved for the manager, and a call back links to them.

**Performance work already done:** merged static meshes (`freeze`), shadow maps that update only on change, meshopt and WebP models, lazy sample paintings, shaders warmed before Enter.

## 5. Not done / waiting on the user

**Information needed from the user** (most of it goes straight into Admin → Site → The gallery / The artist)
- the real email, phone, WhatsApp, address
- the registered business name, GSTIN, a grievance officer (name and email)
- photos of the people behind the gallery, each with role and one line
- a studio video of Anjaan painting, photos from exhibitions, scans of press cuttings
- words from real buyers (with their permission)
- close-up photos of each painting's signature and the back of the canvas
- the advisor's name, phone, hours and viewing slots
- prices per work, entered on the manager page
- a domain, and a business bank account (the terms promise "never a personal account")

**Wording marked DRAFT, awaiting approval**
- the certificate and shipping text (TRUST)
- the "How buying works" steps and the 14-day returns policy
- GOLD_TEXT
- the Shivaji Maharaj plaque, plus that painting's photo, medium and orientation
- the Covid-years paragraph in the bio
- all Hindi text, which needs a native reviewer

**Deployment**
- Dec 2026: first test deployment on Railway with friends, no payments yet. One Railway service runs the server **and** serves the website (server/src/site.ts serves only index.html, assets/, w/, catalogue.json and the policy pages; the page is told to use its own address as LIVE_URL), plus a Railway Postgres. Root `package.json` and `railway.json` hold the build/start commands and the /health check.
- Railway settings: DATABASE_URL (from the Postgres service), ADMIN_KEY, ALLOWED_ORIGINS and SITE_URL (the Railway address), DEV_CODES=1 while there is no SMTP (codes show on screen: testing only), DATA_DIR=/data on a volume
- still to do: SMTP, Razorpay (test keys first; start Razorpay's business verification early), Telegram bot, ANTHROPIC_API_KEY, the real Art House contact details (in the admin, The gallery tab), a domain, then turn TEST_SITE off in `index.html`
- going public on Hostinger needs a VPS plan for the server (normal web hosting can only serve the page); or keep Railway and point the domain at it

**Decisions**
- the illustrated or 3D opening film
- the real GRAND_FROM date
- insured shipping: the shipping and returns drafts promise "fully insured", door to door; confirm or change
- what happens to a deposit if the buyer cancels (the terms now say "set out in your written confirmation")
- how many days a refund takes (Razorpay asks for this), and who pays return shipping (the draft says the buyer)
- returns for prints and commissions (the draft says "confirmed in writing with each order")
- courts at Bhopal for disputes (in the terms draft)
- whether the front page should also show Udaan – 1 Red

**Other**
- the four policy pages exist as DRAFTS (see Trust and credibility above): a lawyer or CA must check them before launch
- a security review before launch
- testing on a real iPhone/Safari (so far only Chrome in emulation)

## 6. Business: decisions so far and the current plan

**Decided**
- Payment by Razorpay plus bank transfer: a 20% deposit, and the balance before shipping.
- Returns within 14 days of delivery; the buyer pays return shipping.
- Works ship framed, in a made-to-fit crate, worldwide, with a certificate of authenticity.
- Guest artists: free to apply, commission only on sales. The percentage is NOT set yet (suggested 25–35%).

**Pricing (proposed, awaiting the family's choice)**
- Price = square inches × a base rate × a series factor:
  - World Frames and Golden Frames ×1.3
  - Mythological ×1.1
  - everything else ×1.0
  - small works +15%
- Three base-rate options, ₹75, ₹125 or ₹200 per sq in, put the whole available collection at about ₹37 L, ₹62 L or ₹99 L. ₹125 was suggested as the start, with rises of 10–15% after early sales.
- Never cut prices publicly. Keep the first World Frame (Elon Musk) "Not for sale – from the artist's collection". Price The Surya and The Eravat as the flagships.
- Pictorial Biography commissions as a premium service: 50% advance, 8–12 weeks.
- Still needed from the user: past sale prices, which rate level, a marketing budget, who runs Instagram, and a launch date.

**Getting buyers and artists (the user's own plan, with very little money)**
1. Make the site live first.
2. Post a launch video: "We're launching Anjaan's Art House, a virtual living gallery with real exhibitions; selecting artists."
3. Invite about 4–6 artists for an inaugural show: 2 from abroad, the rest Indian. Stress "no fee to exhibit".
4. Each accepted artist sends a short video, posted as an Instagram Collab, so their followers see it too.
5. Hold one opening date for everyone, so all the artists bring their own audiences.
6. Then a little advertising for collectors, boosting only the reels that already work.

Also suggested: presenting a World Frames portrait to its subject (for example Sonu Sood or Sudha Murty) as a press story; a trade programme for interior designers (10% finder's fee); diaspora targeting (UAE, US, UK, Canada); signed limited prints, corporate leasing, and auctions only later. A sensible first step for auctions is to consign one work to an established Indian auction house to create a public price record. Never suggest shill bidding or price manipulation.

**Outreach:** the assistant can research artists and draft personal messages, but must NOT send DMs or emails itself. The user sends 5–10 personal messages a day from the gallery account. The user was asked which style of artists to look for (close to his father's figurative, story-driven work, or a wider mix) and which countries for the two foreign artists. Waiting on that answer.

## 7. How to work with this user

- Short, plain answers. No jargon. Say what changed and how to see it (for example "reload with Ctrl+F5, add `?phase=artists`").
- He makes decisions quickly when given 2–3 clear options with a recommendation.
- Keep the Hindi translations (the I18N dictionary in index.html) in step with any new visible English text, marked as a draft for review.
- For anything legal or tax-related (GST, export, company type), give the outline and say a chartered accountant or lawyer must confirm.

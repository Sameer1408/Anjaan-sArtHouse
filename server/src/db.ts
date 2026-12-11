// The database: PostgreSQL (DATABASE_URL). Every record the buyer services keep lives here: collectors, requests, reservations,
// payments, certificates, artists' applications, visitor statistics. The tables are made and upgraded by the numbered steps in
// MIGRATIONS below, applied in order when the server starts (each once, recorded in schema_migrations); never edit a step that
// has run, add a new one.
import pg from "pg";

const URL_ = process.env.DATABASE_URL || "";
export const dbOn = () => !!URL_;
pg.types.setTypeParser(20, v => Number(v)); // bigint counts and paise come back as numbers (all well within safe range)
pg.types.setTypeParser(1700, v => Number(v)); // numeric (sizes in cm)
const pool = URL_ ? new pg.Pool({ connectionString: URL_, max: 8, ssl: /sslmode=require|\.railway\.|neon\.tech|supabase\.co/.test(URL_) ? { rejectUnauthorized: false } : undefined }) : null;
pool?.on("error", e => console.error("database:", e.message));

export async function q<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  if (!pool) throw new Error("The database is not set up (DATABASE_URL).");
  return (await pool.query(sql, params)).rows as T[];
}
export const one = async <T = any>(sql: string, params: unknown[] = []) => (await q<T>(sql, params))[0];
// several steps that must all happen or none (a reservation, a payment)
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  if (!pool) throw new Error("The database is not set up (DATABASE_URL).");
  const c = await pool.connect();
  try { await c.query("BEGIN"); const r = await fn(c); await c.query("COMMIT"); return r }
  catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e } finally { c.release() }
}
export const isConflict = (e: unknown) => ["23505", "23P01"].includes((e as any)?.code); // unique value taken / overlapping reservation

const MIGRATIONS: { id: number; name: string; sql: string }[] = [
  { id: 1, name: "the buyer services", sql: `
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- registered collectors: one per email; each browser they register on keeps its own key (only its hash is stored)
CREATE TABLE collectors (
  id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
  name text NOT NULL, email text NOT NULL UNIQUE, phone text NOT NULL);
CREATE TABLE collector_keys (
  key_hash text PRIMARY KEY, collector_id text NOT NULL REFERENCES collectors(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now());
-- the 6-digit codes on their way by email (only the hash), with their expiry and the tries left
CREATE TABLE login_codes (
  email text PRIMARY KEY, code_hash text NOT NULL, name text NOT NULL, phone text NOT NULL, expires_at timestamptz NOT NULL, tries int NOT NULL DEFAULT 0);

-- prices, by each work's link name; never public
CREATE TABLE prices (slug text PRIMARY KEY, price text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());

-- reservations: the database itself refuses two holds on the same work at overlapping times
CREATE TABLE reservations (
  id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), until timestamptz NOT NULL,
  slug text NOT NULL, title text NOT NULL, url text NOT NULL DEFAULT '', collector_id text NOT NULL REFERENCES collectors(id),
  CONSTRAINT one_hold_at_a_time EXCLUDE USING gist (slug WITH =, tstzrange(created_at, until) WITH &&));
CREATE INDEX reservations_until ON reservations (until);

-- requests from visitors
CREATE TABLE enquiries (
  id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), topic text NOT NULL, work jsonb,
  name text NOT NULL, email text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '', message text NOT NULL, page text NOT NULL DEFAULT '',
  tz text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '', mailed boolean NOT NULL DEFAULT false);
CREATE TABLE callbacks (
  id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), name text NOT NULL, phone text NOT NULL, when_text text NOT NULL,
  work jsonb, likes jsonb NOT NULL DEFAULT '[]', tz text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '');
CREATE TABLE viewings (
  id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), name text NOT NULL, phone text NOT NULL, email text NOT NULL DEFAULT '',
  mode text NOT NULL CHECK (mode IN ('visit','video')), slot timestamptz NOT NULL UNIQUE, link text NOT NULL DEFAULT '', work jsonb,
  tz text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '');
CREATE TABLE follows (
  id bigserial PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), collector_id text NOT NULL REFERENCES collectors(id) ON DELETE CASCADE,
  series text NOT NULL, UNIQUE (collector_id, series));

-- anonymous visitor statistics (a random number per visit; no names, no addresses)
CREATE TABLE visit_events (
  id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), session text NOT NULL, slug text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('open','look','fav','wall','voice')), value int NOT NULL DEFAULT 0);
CREATE INDEX visit_events_at ON visit_events (at);

-- exchange rates for visitors abroad (one row)
CREATE TABLE exchange_rates (id int PRIMARY KEY CHECK (id = 1), fetched_at timestamptz NOT NULL, rates jsonb NOT NULL);

-- artists applying to exhibit, and their works
CREATE TABLE applications (
  id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), name text NOT NULL, email text NOT NULL, country text NOT NULL,
  city text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '', web text NOT NULL DEFAULT '', bio text NOT NULL, title text NOT NULL,
  statement text NOT NULL, dates text NOT NULL DEFAULT '', ip text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','accepted','declined')), decided_at timestamptz, hall int, show_dates text NOT NULL DEFAULT '', note text NOT NULL DEFAULT '');
CREATE TABLE application_works (
  application_id text NOT NULL REFERENCES applications(id) ON DELETE CASCADE, n int NOT NULL, title text NOT NULL, year text NOT NULL DEFAULT '',
  medium text NOT NULL DEFAULT '', w_cm numeric NOT NULL DEFAULT 0, h_cm numeric NOT NULL DEFAULT 0, price text NOT NULL DEFAULT '', currency text NOT NULL DEFAULT '',
  file text NOT NULL, PRIMARY KEY (application_id, n));

-- certificates of authenticity, and deposits paid online
CREATE TABLE certificates (
  no text PRIMARY KEY, code text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), slug text NOT NULL DEFAULT '', registry text NOT NULL DEFAULT '',
  title text NOT NULL, year text NOT NULL DEFAULT '', medium text NOT NULL DEFAULT '', size text NOT NULL DEFAULT '', buyer text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT '', sale_date date NOT NULL DEFAULT CURRENT_DATE);
CREATE TABLE payments (
  order_id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), slug text NOT NULL, title text NOT NULL,
  collector_id text NOT NULL REFERENCES collectors(id), amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid')), payment_id text, paid_at timestamptz);
` },
  { id: 2, name: "find your painting", sql: `
-- the gallery advisor's "find your painting" conversations (anonymous: a random number per visit) and what was suggested
CREATE TABLE matches (
  id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), session text NOT NULL DEFAULT '', lang text NOT NULL DEFAULT 'en',
  convo jsonb NOT NULL, picks jsonb NOT NULL DEFAULT '[]', message text NOT NULL DEFAULT '', source text NOT NULL CHECK (source IN ('ai','page')));
CREATE INDEX matches_at ON matches (created_at);
-- a call back asked for after such a conversation
ALTER TABLE callbacks ADD COLUMN match_id text REFERENCES matches(id) ON DELETE SET NULL;
` },
  { id: 3, name: "the admin panel", sql: `
-- one row per visit to the gallery (anonymous: the same random number as visit_events; no names, no addresses): when they arrived,
-- when they were last seen, the country guessed from their time zone, where they came from (Instagram, Google, a link…), phone or computer
CREATE TABLE visits (
  session text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), last_at timestamptz NOT NULL DEFAULT now(),
  tz text NOT NULL DEFAULT '', country text NOT NULL DEFAULT '', source text NOT NULL DEFAULT '', device text NOT NULL DEFAULT '', lang text NOT NULL DEFAULT '');
CREATE INDEX visits_at ON visits (at);
-- the manager's progress on each request: new → contacted → done, with a short note
CREATE TABLE request_status (
  kind text NOT NULL CHECK (kind IN ('enquiry','callback','viewing','reservation','collector')), id text NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','done')), note text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, id));
` },
  { id: 4, name: "site management", sql: `
-- the gallery's own content, edited in the admin panel's Site section (paintings, series, rooms and walls, the artist): the draft being
-- edited and the version visitors see. rev counts saves (two windows can't overwrite each other); token opens the draft's preview.
CREATE TABLE site_content (
  state text PRIMARY KEY CHECK (state IN ('draft','live')), content jsonb NOT NULL, rev int NOT NULL DEFAULT 1,
  token text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now());
-- every version that went live, to go back to
CREATE TABLE site_versions (id serial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), note text NOT NULL DEFAULT '', content jsonb NOT NULL);
-- photos uploaded in the panel (shrunk in the browser first): the large picture and a small copy, both JPEG
CREATE TABLE media (
  id text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), name text NOT NULL DEFAULT '', w int NOT NULL DEFAULT 0, h int NOT NULL DEFAULT 0,
  big bytea NOT NULL, small bytea NOT NULL);
` },
];

// bring the database up to date (one server at a time: an advisory lock)
export async function migrate() {
  if (!pool) { console.warn("database: DATABASE_URL is not set; the buyer services are off."); return }
  await tx(async c => {
    await c.query("SELECT pg_advisory_xact_lock(724100)");
    await c.query("CREATE TABLE IF NOT EXISTS schema_migrations (id int PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
    const done = new Set((await c.query("SELECT id FROM schema_migrations")).rows.map(r => r.id));
    for (const m of MIGRATIONS) if (!done.has(m.id)) { await c.query(m.sql); await c.query("INSERT INTO schema_migrations (id, name) VALUES ($1, $2)", [m.id, m.name]); console.log(`database: applied step ${m.id} (${m.name})`) }
  });
}
export const close = () => pool?.end();

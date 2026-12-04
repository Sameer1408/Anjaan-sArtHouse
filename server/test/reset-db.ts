// For tests only: empty every table of the TEST database (its name must end in _test, so the real records can never be touched),
// bring it up to date, and optionally fill in prices from a JSON file ({"bal-hanuman": "₹ 4,50,000"}).
//   npm run db:reset-test [-- prices.json]
// It uses TEST_DATABASE_URL, or DATABASE_URL with the database name changed to <name>_test.
import "../src/env";
import fs from "node:fs";
const base = process.env.DATABASE_URL || "";
const url = process.env.TEST_DATABASE_URL || base.replace(/\/([^/?]+)(\?|$)/, (m, db, end) => `/${db.endsWith("_test") ? db : db + "_test"}${end}`);
if (!/\/[^/?]+_test(\?|$)/.test(url)) { console.error("refusing: not a test database"); process.exit(1) }
process.env.DATABASE_URL = url;

(async () => {
  const { q, migrate, close } = await import("../src/db");
  await migrate();
  const tables = (await q<{ t: string }>(`SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`)).map(r => `"${r.t}"`);
  if (tables.length) await q(`TRUNCATE ${tables.join(", ")} RESTART IDENTITY CASCADE`);
  const file = process.argv[2]; let n = 0;
  if (file) for (const [slug, price] of Object.entries(JSON.parse(fs.readFileSync(file, "utf8")))) { await q(`INSERT INTO prices (slug, price) VALUES ($1, $2)`, [slug, String(price)]); n++ }
  console.log(`test database emptied (${tables.length} tables)${n ? `, ${n} prices set` : ""}`);
  await close();
})().catch(e => { console.error("reset failed:", e.message); process.exit(1) });

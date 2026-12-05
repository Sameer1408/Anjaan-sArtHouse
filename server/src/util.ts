// Shared helpers for the buyer services (enquiries, call backs, private viewings, collectors, reservations): reading and checking what
// a visitor sends, answering with JSON, limits per visitor, keeping records, and telling the manager at once.
import type { IncomingMessage, ServerResponse } from "node:http";
import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";

export const DATA = process.env.DATA_DIR || path.join(process.cwd(), "data");
const ALLOWED = (process.env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean); // empty: any (local testing)
export const MANAGER = process.env.MANAGER_EMAIL || "";
export const ADMIN_KEY = process.env.ADMIN_KEY || "";

// text from a form: a string, no control characters, trimmed, cut to a sensible length
export const clean = (v: unknown, max: number) => (typeof v === "string" ? v : "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
export const isEmail = (s: string) => /^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$/.test(s);
export const isPhone = (s: string) => /^\+?[\d\s()-]{7,20}$/.test(s) && s.replace(/\D/g, "").length >= 7;
export const ipOf = (req: IncomingMessage) => (String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "?");
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// the website may call us from its own address only (ALLOWED_ORIGINS); answers true if this one may
export function cors(req: IncomingMessage, res: ServerResponse) {
  const origin = String(req.headers.origin || "");
  const ok = !ALLOWED.length || ALLOWED.includes(origin);
  if (ok) res.setHeader("Access-Control-Allow-Origin", origin || "*");
  res.setHeader("Vary", "Origin"); res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS"); res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  return ok;
}
export const send = (res: ServerResponse, code: number, body: unknown) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(body)) };

export function readBody(req: IncomingMessage, limit = 16 * 1024): Promise<any> {
  return new Promise((ok, no) => { let size = 0; const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => { size += c.length; if (size > limit) { no(new Error("too large")); req.destroy() } else parts.push(c) });
    req.on("end", () => { try { ok(JSON.parse(Buffer.concat(parts).toString("utf8") || "{}")) } catch (e) { no(e) } }); req.on("error", no) });
}

// at most `max` uses of `kind` by one key (a visitor's address, or an email) within `ms`
const uses = new Map<string, number[]>();
export function allow(kind: string, key: string, max: number, ms: number) {
  const k = kind + "|" + key, now = Date.now(), mine = (uses.get(k) || []).filter(t => now - t < ms);
  if (mine.length >= max) { uses.set(k, mine); return false }
  mine.push(now); uses.set(k, mine); return true;
}

// records: one JSON object per line, appended (nothing is ever overwritten)
export function append(file: string, obj: unknown) { fs.mkdirSync(DATA, { recursive: true }); fs.appendFileSync(path.join(DATA, file), JSON.stringify(obj) + "\n") }
export function readLines<T = any>(file: string): T[] {
  const p = path.join(DATA, file); if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map(l => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean);
}
export function writeJson(file: string, obj: unknown) { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(path.join(DATA, file), JSON.stringify(obj)) }
export function readJson<T>(file: string, fallback: T): T { const p = path.join(DATA, file); try { return JSON.parse(fs.readFileSync(p, "utf8")) } catch { return fallback } }

// email, through any SMTP mailbox (MANAGER_EMAIL, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM)
const mailer = process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
  ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT) || 465, secure: (Number(process.env.SMTP_PORT) || 465) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
  : null;
export const canMail = () => !!mailer;
export async function mail(to: string, subject: string, text: string, replyTo?: string) {
  if (!mailer || !to) return false;
  await mailer.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, replyTo: replyTo || undefined, subject, text }); return true;
}
// the manager hears at once: a Telegram message to their phone (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID), and an email as the record
export async function notifyManager(subject: string, lines: string[], replyTo?: string) {
  const text = lines.filter(l => l !== undefined && l !== null).join("\n"); let telegram = false, emailed = false;
  const tok = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (tok && chat) try {
    const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: `${subject}\n\n${text}`, disable_web_page_preview: true }) });
    telegram = r.ok; if (!r.ok) console.error("telegram:", r.status, await r.text());
  } catch (e) { console.error("telegram:", (e as Error).message) }
  try { emailed = await mail(MANAGER, subject, text, replyTo) } catch (e) { console.error("email:", (e as Error).message) }
  console.log(`${subject}${telegram ? " · telegram" : ""}${emailed ? " · email" : ""}${!telegram && !emailed ? " (saved; alerts not set up)" : ""}`);
  return { telegram, emailed };
}
// a visitor's time zone, as their browser names it (e.g. "America/New_York"); "" if it is not a real one
export const tzOf = (v: unknown) => { const t = clean(v, 60); if (!t) return ""; try { new Intl.DateTimeFormat("en", { timeZone: t }); return t } catch { return "" } };
// a moment in the visitor's own time, e.g. "Tue, 8 Dec, 1:30 am (America/New_York)"
export const abroadTz = (tz: unknown) => typeof tz === "string" && !!tz && tz !== "Asia/Kolkata" && tz !== "Asia/Calcutta"; // a visitor outside India
export const theirTime = (d: Date | number | string, tz: string) => tz ? new Date(d).toLocaleString("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) + ` (${tz})` : "";
export const indiaTime = (d: Date | number | string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

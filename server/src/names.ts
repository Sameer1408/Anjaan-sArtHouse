// Visitor names: a first name only, shown to others when they point at (or tap) that visitor's figure.
// Letters in any script (so Hindi names work), spaces, hyphens, apostrophes and dots; at most 16 characters.
// Anything rude or not name-like becomes "" and the visitor shows as "Visitor".

// A short list of words that must never appear, matched after removing spaces, dots and look-alike digits.
// Extend it with whatever else you see in practice.
const BLOCK = [
  "fuck", "shit", "bitch", "cunt", "dick", "cock", "pussy", "whore", "slut", "bastard", "asshole", "nigg", "fag",
  "fck", "fuk", "phuck", "sht", "btch", "bich", "dik", "rape", "porn", "sex", "nazi", "hitler", // spellings left once symbols like "*" are dropped
  "chutiya", "chutia", "madarchod", "behenchod", "bhenchod", "bhosdi", "gandu", "randi", "lund", "lauda", "loda",
  "harami", "kutta", "kutti", "saala", "kamina",
  "चूतिया", "मादरचोद", "बहनचोद", "भोसड़ी", "गांडू", "रंडी", "लंड", "हरामी", "कमीना",
  "admin", "moderator", "anjaan", "artist", // nobody may pose as the artist or as staff ("Vivek" alone is a common name, so it stays allowed)
];
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s" };

export function cleanName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let s = raw.normalize("NFKC").replace(/[^\p{L}\p{M} .'\-]/gu, "").replace(/\s+/g, " ").trim();
  s = [...s].slice(0, 16).join("").trim();
  if (!/\p{L}/u.test(s)) return "";
  const flat = raw.normalize("NFKC").toLowerCase().replace(/[013457@$]/g, c => LEET[c]).replace(/[^\p{L}\p{M}]/gu, "");
  if (BLOCK.some(w => flat.includes(w))) return "";
  return s;
}

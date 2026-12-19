// Pure helpers for links: no DOM, no Stellar SDK, so they can be unit tested in Node.

const SECRET_NAME = /key|seed|secret|priv|mnemonic/i;
const HEX64 = /(?:0x)?[0-9a-fA-F]{64}/g;
const STELLAR_SECRET = /\bS[A-Z2-7]{55}\b/g;
const looksSecret = (v: string) => new RegExp(`^(?:${HEX64.source}|${STELLAR_SECRET.source})$`).test(v.trim());

/** Drops key-like parameters. Returns the query unchanged (same text) when nothing was dropped. */
function cleanQuery(q: string): { q: string; dropped: boolean } {
  const params = new URLSearchParams(q);
  let dropped = false;
  for (const [name, value] of [...params]) {
    if (SECRET_NAME.test(name) || looksSecret(value)) { params.delete(name); dropped = true; }
  }
  return dropped ? { q: params.toString(), dropped } : { q, dropped };
}

/**
 * Removes anything that looks like a key from a URL's query and hash: parameters named like a key
 * (key, auditorKey, seed, secret, private_key ...), any value that is 64 hex characters or a Stellar
 * secret seed, and the same patterns anywhere in the hash path. The app never reads a key from a link,
 * so this only stops one from sitting in the address bar, history or a shared link.
 */
export function stripSecrets(search: string, hash: string): { search: string; hash: string; removed: boolean } {
  const s = cleanQuery(search.replace(/^\?/, ""));

  const h0 = hash.replace(/^#/, "");
  // Split the hash route from its query. Tolerate malformed links such as "#/auditor&key=..." or "#key=...".
  let path = h0, query = "";
  const at = h0.indexOf("?") >= 0 ? h0.indexOf("?") : h0.indexOf("&");
  if (at >= 0) { path = h0.slice(0, at); query = h0.slice(at + 1); }
  else if (h0.includes("=")) { path = ""; query = h0; }
  const q = cleanQuery(query);
  let p = path.replace(HEX64, "").replace(STELLAR_SECRET, "");
  const pathChanged = p !== path;
  if (pathChanged) p = p.replace(/\/{2,}/g, "/").replace(/(.)\/$/, "$1");

  const removed = s.dropped || q.dropped || pathChanged;
  if (!removed) return { search, hash, removed };
  const h1 = p + (q.q ? `?${q.q}` : "");
  return { search: s.q ? `?${s.q}` : "", hash: h1 ? `#${h1}` : "", removed };
}

export type NavKey = "run" | "round" | "issuer" | "invest" | "auditor" | "market" | null;

/**
 * Which nav item is current. "Showcase round" is underlined only for the showcase (main) book: a round
 * page for your own judge run belongs to "Run a round", and one for your own desk to "Issuer".
 */
export function navActive(path: string[], books: { main: string; run?: string | null; runRound?: number | null; desk?: string | null }): NavKey {
  const [first, book, id] = path;
  if (first !== "round") return (["run", "issuer", "invest", "auditor", "market"] as const).find((k) => k === first) ?? null;
  // Your own judge run's round belongs to "Run a round", even when it was made on the main book.
  if (book && book === books.run && (books.runRound == null || String(books.runRound) === id || books.run !== books.main)) return "run";
  if (!book || book === books.main) return "round";
  if (book === books.desk) return "issuer";
  return null;
}

/** The investor page's round status, from the round's close time and the current time (both in seconds). */
export function biddingStatus(closeAt: number, nowSec: number, settled: boolean): { open: boolean; label: string } {
  if (settled) return { open: false, label: "Settled" };
  const s = Math.floor(closeAt - nowSec);
  if (s <= 0) return { open: false, label: "Bidding closed" };
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const left = d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${String(sec).padStart(2, "0")}s`;
  return { open: true, label: `Bidding open · closes in ${left}` };
}

// ---- Auditor address: book and round live in the link, the key never does ----

const BOOK = /^C[A-Z2-7]{55}$/;

/** The auditor page's address for a book and round. Never carries a key. */
export function auditorHash(book: string, round: string | number): string {
  const q = new URLSearchParams();
  if (book) q.set("book", book);
  if (String(round)) q.set("round", String(round));
  const s = q.toString();
  return `#/auditor${s ? `?${s}` : ""}`;
}

/**
 * Reads book and round from the auditor page's query. A missing or malformed value falls back to the
 * given default, and `bad` lists what was ignored so the page can say so.
 */
export function auditorFromQuery(query: URLSearchParams, fallback: { book: string; round: string }): { book: string; round: string; bad: string[] } {
  const bad: string[] = [];
  let book = query.get("book")?.trim() ?? "";
  let round = query.get("round")?.trim() ?? "";
  if (!book) book = fallback.book;
  else if (!BOOK.test(book)) { bad.push("book"); book = fallback.book; }
  if (!round) round = fallback.round;
  else if (!/^[1-9]\d{0,8}$/.test(round)) { bad.push("round"); round = fallback.round; }
  return { book, round, bad };
}

/** Same book and round? Used to decide whether the address needs updating, so typing never loops. */
export function sameAuditorView(a: { book: string; round: string }, b: { book: string; round: string }): boolean {
  return a.book === b.book && a.round === b.round;
}

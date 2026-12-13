// Addictive-beautiful engagement layer: deterministic daily card,
// related chain, collection shelves, completion seals, Ramadan arc.
// All on-device; personalisation uses only local bookmarks/read state.
import type { Entry } from "./types";

export type Tier = "curated" | "qaf-verified" | "qaf-sampled" | "auto-classified";

export function entryTier(e: Entry): Tier {
  return e.tier ?? "curated";
}

/** Stable string hash (FNV-1a) for deterministic daily picks. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function dateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Deterministic personalised daily pick: same card all day, weighted
 * toward sciences the user bookmarks, curated/qaf-verified preferred,
 * already-read cards deprioritised. Pure function of (date, entries,
 * bookmarks, readIds) so it is testable and stable across reloads.
 */
export function dailyPick(
  entries: Entry[],
  bookmarks: string[],
  readIds: string[],
  day: string = dateKey(),
): Entry | null {
  if (entries.length === 0) return null;
  const bookmarkedSciences = new Set(
    entries.filter((e) => bookmarks.includes(e.id)).map((e) => e.topicPath[0]),
  );
  const read = new Set(readIds);
  const scored = entries.map((e) => {
    let score = hashSeed(`${day}:${e.id}`) / 0xffffffff;
    if (bookmarkedSciences.has(e.topicPath[0])) score += 0.6;
    const tier = entryTier(e);
    if (tier === "curated") score += 0.35;
    else if (tier === "qaf-verified") score += 0.25;
    else if (tier === "qaf-sampled") score += 0.15;
    if (e.strength === "direct-mention") score += 0.1;
    if (read.has(e.id)) score -= 0.8;
    return { e, score };
  });
  scored.sort((a, b) => b.score - a.score || a.e.id.localeCompare(b.e.id));
  return scored[0].e;
}

export function tomorrowPick(
  entries: Entry[], bookmarks: string[], readIds: string[], now: Date = new Date(),
): Entry | null {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return dailyPick(entries, bookmarks, readIds, dateKey(t));
}

/** "One more" chain: same topic first, then same subcategory/science,
 *  unread preferred, deterministic order. */
export function relatedChain(entry: Entry, entries: Entry[], readIds: string[], limit = 3): Entry[] {
  const read = new Set(readIds);
  const rank = (e: Entry): number => {
    if (e.id === entry.id) return -1;
    let r = 0;
    if (e.topicPath[2] === entry.topicPath[2] && e.topicPath[0] === entry.topicPath[0]) r += 4;
    else if (e.topicPath[1] === entry.topicPath[1] && e.topicPath[0] === entry.topicPath[0]) r += 2;
    else if (e.topicPath[0] === entry.topicPath[0]) r += 1;
    if (entry.relatedIds.includes(e.id)) r += 3;
    if (!read.has(e.id)) r += 0.5;
    if (entryTier(e) === "curated") r += 0.25;
    return r;
  };
  return entries
    .map((e) => ({ e, r: rank(e) }))
    .filter((x) => x.r > 0)
    .sort((a, b) => b.r - a.r || a.e.id.localeCompare(b.e.id))
    .slice(0, limit)
    .map((x) => x.e);
}

export interface ShelfProgress { scienceId: string; total: number; read: number; pct: number }

export function shelfProgress(entries: Entry[], readIds: string[]): ShelfProgress[] {
  const read = new Set(readIds);
  const byScience = new Map<string, { total: number; read: number }>();
  for (const e of entries) {
    const s = byScience.get(e.topicPath[0]) ?? { total: 0, read: 0 };
    s.total++;
    if (read.has(e.id)) s.read++;
    byScience.set(e.topicPath[0], s);
  }
  return [...byScience.entries()].map(([scienceId, s]) => ({
    scienceId, total: s.total, read: s.read,
    pct: s.total === 0 ? 0 : Math.round((s.read / s.total) * 100),
  }));
}

export interface SealState { done: number; total: number; complete: boolean }

/** Topic/subcategory completion: read every entry in scope -> gold seal. */
export function sealFor(entries: Entry[], readIds: string[], pathPrefix: string[]): SealState {
  const read = new Set(readIds);
  const scoped = entries.filter((e) => pathPrefix.every((p, i) => e.topicPath[i] === p));
  const done = scoped.filter((e) => read.has(e.id)).length;
  return { done, total: scoped.length, complete: scoped.length > 0 && done === scoped.length };
}

export type RamadanArc = "beginning" | "middle" | "last-ten" | "eid" | "outside";

/** Ramadan arc state from Hijri month/day (9=Ramadan, 10=Shawwal). */
export function ramadanArc(hijriMonth: number, hijriDay: number): RamadanArc {
  if (hijriMonth === 9) {
    if (hijriDay <= 10) return "beginning";
    if (hijriDay <= 20) return "middle";
    return "last-ten";
  }
  if (hijriMonth === 10 && hijriDay <= 3) return "eid";
  return "outside";
}

/** Hijri date via Intl islamic calendar; null when unsupported. */
export function hijriToday(now: Date = new Date()): { month: number; day: number; year: number } | null {
  try {
    const parts = new Intl.DateTimeFormat("en-u-ca-islamic", {
      day: "numeric", month: "numeric", year: "numeric",
    }).formatToParts(now);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const month = get("month"), day = get("day"), year = get("year");
    if (!month || !day || !year) return null;
    return { month, day, year };
  } catch {
    return null;
  }
}

/** Chunk keys into proxy-sized batches (sync batching fix). */
export function chunkKeys<T>(items: T[], size = 300): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// Addictive-beautiful engagement layer: deterministic daily card,
// related chain, collection shelves, completion seals, Ramadan arc.
// All on-device; personalisation uses only local bookmarks/read state.
import type { Entry } from "./types";
import { isWave1Gem } from "./gems";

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

/**
 * Local date key with a 04:00 AM rollover boundary: times between 00:00 and
 * 03:59 count as the previous night so late-night readers keep the same deck.
 */
export function rolloverDateKey(now: Date = new Date(), rolloverHour = 4): string {
  const shifted = new Date(now.getTime());
  if (shifted.getHours() < rolloverHour) {
    shifted.setDate(shifted.getDate() - 1);
  }
  return dateKey(shifted);
}

/**
 * Deterministic Tonight's 3 Wonders deck: 3 varied entries (preferring distinct
 * sciences, curated/qaf-verified, unread first) stable for the 04:00-rollover night.
 */
export function tonightThreePicks(
  entries: Entry[],
  bookmarks: string[],
  readIds: string[],
  day: string = rolloverDateKey(),
): Entry[] {
  if (entries.length === 0) return [];
  const bookmarkedSciences = new Set(
    entries.filter((e) => bookmarks.includes(e.id)).map((e) => e.topicPath[0]),
  );
  const read = new Set(readIds);
  const scored = entries.map((e) => {
    let score = hashSeed(`tonight:${day}:${e.id}`) / 0xffffffff;
    if (bookmarkedSciences.has(e.topicPath[0])) score += 0.45;
    const tier = entryTier(e);
    if (tier === "curated") score += 0.35;
    else if (tier === "qaf-verified") score += 0.25;
    else if (tier === "qaf-sampled") score += 0.1;
    if (e.strength === "direct-mention") score += 0.1;
    if (read.has(e.id)) score -= 0.8;
    return { e, score };
  });
  scored.sort((a, b) => b.score - a.score || a.e.id.localeCompare(b.e.id));

  const picked: Entry[] = [];
  const usedSciences = new Set<string>();
  // Slots 1 & 2: top distinct-science picks
  for (const item of scored) {
    if (picked.length >= 2) break;
    if (!usedSciences.has(item.e.topicPath[0])) {
      picked.push(item.e);
      usedSciences.add(item.e.topicPath[0]);
    }
  }
  // Slot 3: prioritise Wave-1 Lesser-Known Sign (distinct science first, then any gem)
  if (picked.length < 3) {
    const gemDistinct = scored.find(
      (item) => isWave1Gem(item.e.id) && !picked.some((p) => p.id === item.e.id) && !usedSciences.has(item.e.topicPath[0]),
    );
    const gemAny = scored.find(
      (item) => isWave1Gem(item.e.id) && !picked.some((p) => p.id === item.e.id),
    );
    const slot3 = gemDistinct ?? gemAny;
    if (slot3) {
      picked.push(slot3.e);
      usedSciences.add(slot3.e.topicPath[0]);
    }
  }
  for (const item of scored) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.id === item.e.id) && !usedSciences.has(item.e.topicPath[0])) {
      picked.push(item.e);
      usedSciences.add(item.e.topicPath[0]);
    }
  }
  for (const item of scored) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.id === item.e.id)) {
      picked.push(item.e);
    }
  }
  return picked;
}

/** True when the effective 04:00-rollover local day is Friday (day === 5). */
export function isFridayInRollover(now: Date = new Date(), rolloverHour = 4): boolean {
  const shifted = new Date(now.getTime());
  if (shifted.getHours() < rolloverHour) {
    shifted.setDate(shifted.getDate() - 1);
  }
  return shifted.getDay() === 5;
}

/** Deterministic Friday Tafakkur pick (prioritises Wave-1 Lesser-Known Signs, then curated). */
export function fridayTafakkurPick(entries: Entry[], now: Date = new Date()): Entry | null {
  if (entries.length === 0) return null;
  const key = rolloverDateKey(now);
  const gemPool = entries.filter((e) => isWave1Gem(e.id));
  const curatedPool = entries.filter((e) => entryTier(e) === "curated");
  const list = gemPool.length > 0 ? gemPool : curatedPool.length > 0 ? curatedPool : entries;
  const idx = hashSeed(`friday:${key}`) % list.length;
  return list[idx];
}

/** Build an offline .ics calendar reminder for Friday Tafakkur (weekly or next Friday). */
export function buildFridayIcs(entry: Entry, now: Date = new Date()): string {
  const nextFri = new Date(now.getTime());
  const daysAhead = (5 - nextFri.getDay() + 7) % 7;
  nextFri.setDate(nextFri.getDate() + daysAhead);
  const y = nextFri.getFullYear();
  const m = String(nextFri.getMonth() + 1).padStart(2, "0");
  const d = String(nextFri.getDate()).padStart(2, "0");
  const startStamp = `${y}${m}${d}T090000`;
  const endStamp = `${y}${m}${d}T091500`;
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const dtStampUtc = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const cleanTitle = entry.title.replace(/[\r\n,;]+/g, " ");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ayat & Science//Friday Tafakkur//EN",
    "BEGIN:VEVENT",
    `UID:friday-tafakkur-${y}${m}${d}@sci-qh.local`,
    `DTSTAMP:${dtStampUtc}`,
    `DTSTART:${startStamp}`,
    `DTEND:${endStamp}`,
    `SUMMARY:Friday Tafakkur — ${cleanTitle}`,
    "DESCRIPTION:Parallel for reflection — not scientific proof. Open Ayat & Science for your Friday reflection.",
    "RRULE:FREQ=WEEKLY;BYDAY=FR",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

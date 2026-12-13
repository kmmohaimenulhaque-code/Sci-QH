import { useEffect, useState } from "react";
import type { LangCode } from "./i18n";
import type { Entry } from "./types";
import { hashSeed, rolloverDateKey, tonightThreePicks } from "./engage";
import pioneersRaw from "../data/pioneers-data.json";
import enPioneersRaw from "../../public/locales/pioneers/en.json";

export interface PioneerCore {
  id: string;
  arabicName: string;
  dates: string;
  era: string;
  region: string;
  scienceIds: string[];
  works: string[];
  primarySource: string;
  secondarySource: string;
  linkedEntryIds: string[];
  relatedPioneerIds: string[];
  tags: string[];
}

export interface PioneerLocaleEntry {
  name: string;
  fields: string[];
  summary: string;
}

export type PioneerLocaleMap = Record<string, PioneerLocaleEntry>;

export const PIONEERS: PioneerCore[] = pioneersRaw as PioneerCore[];
const EN_LOCALE: PioneerLocaleMap = enPioneersRaw as PioneerLocaleMap;

const cache = new Map<LangCode, PioneerLocaleMap>();
cache.set("en", EN_LOCALE);
const inflight = new Map<LangCode, Promise<PioneerLocaleMap>>();

export function loadPioneerLocale(lang: LangCode): Promise<PioneerLocaleMap> {
  if (lang === "en") return Promise.resolve(EN_LOCALE);
  const hit = cache.get(lang);
  if (hit) return Promise.resolve(hit);
  const pending = inflight.get(lang);
  if (pending) return pending;
  const p = fetch(`/locales/pioneers/${lang}.json`)
    .then((r) => (r.ok ? (r.json() as Promise<PioneerLocaleMap>) : EN_LOCALE))
    .catch(() => EN_LOCALE)
    .then((data) => {
      cache.set(lang, data);
      inflight.delete(lang);
      return data;
    });
  inflight.set(lang, p);
  return p;
}

export function usePioneerLocale(lang: LangCode): PioneerLocaleMap {
  const [loc, setLoc] = useState<PioneerLocaleMap>(() => cache.get(lang) ?? EN_LOCALE);
  useEffect(() => {
    let cancelled = false;
    loadPioneerLocale(lang).then((data) => {
      if (!cancelled) setLoc(data);
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);
  return loc;
}

export function pioneerName(p: PioneerCore, loc?: PioneerLocaleMap | null): string {
  return loc?.[p.id]?.name ?? EN_LOCALE[p.id]?.name ?? p.id;
}

export function pioneerFields(p: PioneerCore, loc?: PioneerLocaleMap | null): string[] {
  return loc?.[p.id]?.fields ?? EN_LOCALE[p.id]?.fields ?? [];
}

export function pioneerSummary(p: PioneerCore, loc?: PioneerLocaleMap | null): string {
  return loc?.[p.id]?.summary ?? EN_LOCALE[p.id]?.summary ?? "";
}

export function pioneerById(id: string): PioneerCore | undefined {
  return PIONEERS.find((p) => p.id === id);
}

export function pioneersForScience(scienceId: string): PioneerCore[] {
  return PIONEERS.filter((p) => p.scienceIds.includes(scienceId));
}

/** All pioneers linked to an entry (direct linkedEntryIds first, then scienceIds). */
export function pioneersForEntry(entry: Entry): PioneerCore[] {
  const direct = PIONEERS.filter((p) => p.linkedEntryIds.includes(entry.id));
  const byScience = PIONEERS.filter(
    (p) => !p.linkedEntryIds.includes(entry.id) && p.scienceIds.includes(entry.topicPath[0]),
  );
  return [...direct, ...byScience];
}

export function uniqueEras(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of PIONEERS) {
    if (!seen.has(p.era)) {
      seen.add(p.era);
      out.push(p.era);
    }
  }
  return out;
}

export function uniqueRegions(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of PIONEERS) {
    if (!seen.has(p.region)) {
      seen.add(p.region);
      out.push(p.region);
    }
  }
  return out.sort();
}

export function uniqueFields(loc?: PioneerLocaleMap | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of PIONEERS) {
    for (const f of pioneerFields(p, loc)) {
      if (!seen.has(f)) {
        seen.add(f);
        out.push(f);
      }
    }
  }
  return out;
}

export function searchPioneers(
  query: string,
  loc?: PioneerLocaleMap | null,
  opts?: { field?: string; era?: string; region?: string },
): PioneerCore[] {
  const q = query.trim().toLowerCase();
  return PIONEERS.filter((p) => {
    if (opts?.era && opts.era !== "all" && p.era !== opts.era) return false;
    if (opts?.region && opts.region !== "all" && p.region !== opts.region) return false;
    if (opts?.field && opts.field !== "all") {
      const fields = pioneerFields(p, loc);
      const enFields = EN_LOCALE[p.id]?.fields ?? [];
      if (!fields.includes(opts.field) && !enFields.includes(opts.field)) return false;
    }
    if (!q) return true;
    const hay = [
      p.id,
      p.arabicName,
      p.dates,
      p.era,
      p.region,
      pioneerName(p, loc),
      EN_LOCALE[p.id]?.name ?? "",
      ...pioneerFields(p, loc),
      ...(EN_LOCALE[p.id]?.fields ?? []),
      pioneerSummary(p, loc),
      ...p.works,
      ...p.tags,
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

function dayIndexFromKey(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);
}

function keyFromDayIndex(dayIdx: number): string {
  const dt = new Date(dayIdx * 86_400_000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Deterministic Muslim Contribution bonus card for Tonight's 3 Wonders:
 * - 04:00 AM local rollover via rolloverDateKey
 * - Cycles through the entire PIONEERS pool without repeats before repeating
 * - Prefers pioneers linked to tonight's 3 wonders' entries/sciences
 */
export function bonusPioneerForNight(
  entries: Entry[],
  bookmarks: string[] = [],
  readIds: string[] = [],
  now: Date = new Date(),
): PioneerCore | null {
  if (PIONEERS.length === 0) return null;
  const targetKey = rolloverDateKey(now, 4);
  const targetDayIdx = dayIndexFromKey(targetKey);
  const cycleSize = PIONEERS.length;
  const cycleStart = Math.floor(targetDayIdx / cycleSize) * cycleSize;

  const used = new Set<string>();
  let chosen: PioneerCore = PIONEERS[0];

  for (let dIdx = cycleStart; dIdx <= targetDayIdx; dIdx++) {
    const dKey = keyFromDayIndex(dIdx);
    const remaining = PIONEERS.filter((p) => !used.has(p.id));
    const pool = remaining.length > 0 ? remaining : PIONEERS;
    const tonight = dIdx === targetDayIdx
      ? tonightThreePicks(entries, bookmarks, readIds, dKey)
      : tonightThreePicks(entries, [], [], dKey);
    const tonightIds = new Set(tonight.map((e) => e.id));
    const tonightSciences = new Set(tonight.map((e) => e.topicPath[0]));

    let best = pool[0];
    let bestScore = -Infinity;
    for (const p of pool) {
      let score = hashSeed(`bonus:${dKey}:${p.id}`) / 0xffffffff;
      if (p.linkedEntryIds.some((id) => tonightIds.has(id))) score += 2.0;
      else if (p.scienceIds.some((s) => tonightSciences.has(s))) score += 1.0;
      if (score > bestScore || (score === bestScore && p.id.localeCompare(best.id) < 0)) {
        best = p;
        bestScore = score;
      }
    }
    chosen = best;
    used.add(best.id);
  }

  return chosen;
}

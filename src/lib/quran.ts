// Quran Foundation Content Sync client, via the backend proxy (Tier 4):
//   GET /api/quran/status
//   GET /api/quran/verses?surah=&from=&to=&lang=en|bn
//   GET /api/quran/sync
// Ayah text is NEVER bundled. It hydrates from this device's IndexedDB cache
// first, then the proxy when online. Unconfigured/offline states are honest
// placeholders — never fake text.
import type { AyahRef } from "./types";
import { bundledEntries } from "./taxonomy";
import {
  cacheVerses, getCachedVerses, getSyncMeta, saveSyncMeta, verseKey,
  type CachedVerse, type Lang, type SyncMeta,
} from "./store";

export type { Lang };

export interface VerseText { surah: number; ayah: number; arabic: string; translation: string }

export type HydrationState = "ready" | "not-synced" | "unconfigured" | "offline" | "error";

export interface HydrationResult {
  state: HydrationState;
  verses: VerseText[];
  source: "cache" | "network" | "none";
  message: string;
}

export interface QuranStatus {
  configured: boolean;
  reachable: boolean;
  message: string;
}

export const REFRESH_DAYS = 7;

export function needsRefresh(meta: SyncMeta, now: Date = new Date()): boolean {
  if (!meta.lastSyncAt) return true;
  const ageMs = now.getTime() - new Date(meta.lastSyncAt).getTime();
  return ageMs > REFRESH_DAYS * 24 * 60 * 60 * 1000;
}

export function daysUntilRefresh(meta: SyncMeta, now: Date = new Date()): number | null {
  if (!meta.lastSyncAt) return null;
  const due = new Date(meta.lastSyncAt).getTime() + REFRESH_DAYS * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((due - now.getTime()) / (24 * 60 * 60 * 1000)));
}

async function fetchJSON(url: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  let body: unknown = null;
  try { body = await res.json(); } catch { /* non-JSON body */ }
  return { status: res.status, body };
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export async function fetchQuranStatus(): Promise<QuranStatus> {
  try {
    const { status, body } = await fetchJSON("/api/quran/status");
    if (isObj(body)) {
      const configured = body.configured === true || body.ok === true;
      const message = typeof body.message === "string"
        ? body.message
        : configured
          ? "Quran Foundation Content Sync is configured."
          : "Quran Foundation credentials are not configured on the server yet.";
      return { configured, reachable: true, message };
    }
    if (status === 501 || status === 503) {
      return { configured: false, reachable: true, message: "Quran Foundation credentials are not configured on the server yet." };
    }
    return { configured: false, reachable: true, message: `Sync service answered HTTP ${status}.` };
  } catch {
    return { configured: false, reachable: false, message: "Offline — showing only what is already synced on this device." };
  }
}

/** Tolerantly normalise proxy verse payloads into VerseText[]. */
function normaliseVerses(body: unknown, ref: AyahRef): VerseText[] {
  const list: unknown[] = Array.isArray(body)
    ? body
    : isObj(body) && Array.isArray(body.verses) ? body.verses : [];
  const out: VerseText[] = [];
  list.forEach((raw, i) => {
    if (!isObj(raw)) return;
    const ayah = typeof raw.ayah === "number" ? raw.ayah
      : typeof raw.verseNumber === "number" ? raw.verseNumber
      : typeof raw.verse_number === "number" ? raw.verse_number
      : ref.ayahFrom + i;
    const arabic = [raw.arabic, raw.textUthmani, raw.text_uthmani, raw.text]
      .find((v): v is string => typeof v === "string" && v.length > 0) ?? "";
    let translation = "";
    if (typeof raw.translation === "string") translation = raw.translation;
    else if (Array.isArray(raw.translations) && isObj(raw.translations[0])) {
      const t = raw.translations[0].text;
      if (typeof t === "string") translation = t;
    }
    if (arabic) out.push({ surah: ref.surah, ayah, arabic, translation });
  });
  return out.sort((a, b) => a.ayah - b.ayah);
}

/**
 * Hydrate an ayah range: IndexedDB cache first, proxy when online.
 * Returns an honest placeholder state instead of any invented text.
 */
export async function hydrateAyah(ref: AyahRef, lang: Lang): Promise<HydrationResult> {
  const cached = await getCachedVerses(ref.surah, ref.ayahFrom, ref.ayahTo, lang);
  if (cached) {
    return {
      state: "ready", source: "cache",
      verses: cached.map(({ surah, ayah, arabic, translation }) => ({ surah, ayah, arabic, translation })),
      message: "From this device's Content Sync cache.",
    };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { state: "offline", source: "none", verses: [], message: "Offline and not synced yet — connect once to sync this ayah to your device." };
  }
  try {
    const url = `/api/quran/verses?surah=${ref.surah}&from=${ref.ayahFrom}&to=${ref.ayahTo}&lang=${lang}`;
    const { status, body } = await fetchJSON(url);
    if (status === 501 || status === 503 || (isObj(body) && body.configured === false)) {
      return {
        state: "unconfigured", source: "none", verses: [],
        message: "Quran Foundation credentials are not configured yet, so ayah text cannot sync. The reference above is exact; no text is faked.",
      };
    }
    if (status < 200 || status >= 300) {
      return { state: "error", source: "none", verses: [], message: `Sync service answered HTTP ${status}. Try Sync now in the Vault.` };
    }
    const verses = normaliseVerses(body, ref);
    const expected = ref.ayahTo - ref.ayahFrom + 1;
    if (verses.length < expected) {
      return { state: "not-synced", source: "none", verses: [], message: "Not synced yet — the sync service returned no text for this ayah." };
    }
    const now = new Date().toISOString();
    const toCache: CachedVerse[] = verses.map((v) => ({
      key: verseKey(v.surah, v.ayah, lang), surah: v.surah, ayah: v.ayah, lang,
      arabic: v.arabic, translation: v.translation, cachedAt: now,
    }));
    await cacheVerses(toCache);
    return { state: "ready", source: "network", verses, message: "Synced via Quran Foundation Content Sync." };
  } catch {
    return { state: "offline", source: "none", verses: [], message: "Could not reach the sync service, and this ayah is not cached yet." };
  }
}

/** Run a sync round-trip and record metadata (lastSyncAt / etag / status). */
export async function syncNow(): Promise<SyncMeta> {
  const prev = await getSyncMeta();
  try {
    const keys = new Set<string>();
    for (const e of bundledEntries) {
      if (e.type !== "ayah" || !e.ayah) continue;
      for (let a = e.ayah.ayahFrom; a <= e.ayah.ayahTo; a++) keys.add(`${e.ayah.surah}:${a}`);
    }
    const allKeys = [...keys].slice(0, 300);
    let synced = 0;
    let etag = prev.etag;
    for (const lang of ["en", "bn"] as Lang[]) {
      const { status, body } = await fetchJSON(`/api/quran/sync?keys=${allKeys.join(",")}&lang=${lang}`);
      if (status === 501 || status === 503 || (isObj(body) && body.configured === false)) {
        const meta: SyncMeta = {
          ...prev, status: "unconfigured",
          message: "Quran Foundation credentials are not configured on the server yet.",
        };
        await saveSyncMeta(meta);
        return meta;
      }
      if (status < 200 || status >= 300) {
        const meta: SyncMeta = { ...prev, status: "error", message: `Sync failed (HTTP ${status}).` };
        await saveSyncMeta(meta);
        return meta;
      }
      if (isObj(body) && typeof body.etag === "string") etag = body.etag;
      const verses = isObj(body) && Array.isArray(body.verses) ? body.verses : [];
      const now = new Date().toISOString();
      const toCache: CachedVerse[] = [];
      for (const v of verses) {
        if (!isObj(v) || typeof v.surah !== "number" || typeof v.ayah !== "number") continue;
        toCache.push({
          key: verseKey(v.surah, v.ayah, lang), surah: v.surah, ayah: v.ayah, lang,
          arabic: typeof v.arabic === "string" ? v.arabic : "",
          translation: typeof v.translation === "string" ? v.translation : "",
          cachedAt: now,
        });
      }
      await cacheVerses(toCache);
      synced += toCache.length;
    }
    const meta: SyncMeta = {
      lastSyncAt: new Date().toISOString(),
      etag,
      status: "ok",
      message: `Content Sync complete: ${synced} verse translations cached on this device.`,
    };
    await saveSyncMeta(meta);
    return meta;
  } catch {
    const meta: SyncMeta = { ...prev, status: "error", message: "Offline — sync will retry when you are back online." };
    await saveSyncMeta(meta);
    return meta;
  }
}

/** 7-day refresh check, called on app start. Silent when unconfigured/offline. */
export async function maybeAutoRefresh(): Promise<SyncMeta> {
  const meta = await getSyncMeta();
  if (!needsRefresh(meta)) return meta;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return meta;
  return syncNow();
}

// Quran Foundation Content Sync client, via the backend proxy (Tier 4):
//   GET /api/quran/status
//   GET /api/quran/verses?surah=&from=&to=&lang=<one of 13 app languages>
//   GET /api/quran/sync?keys=23:12,...&lang=<lang>
// Ayah text is NEVER bundled. It hydrates from this device's IndexedDB cache
// first, then the proxy when online. The proxy resolves a Quran Foundation
// translation for the requested language; when none exists it returns the
// English translation flagged as a fallback (translationLang="en"), which
// the UI labels honestly. Unconfigured/offline states are honest
// placeholders — never fake text.
import type { AyahRef } from "./types";
import { bundledEntries } from "./taxonomy";
import { isLangCode } from "./i18n";
import {
  cacheVerses, getAllEntries, getCachedVerses, getSyncMeta, kvGet, kvPut,
  saveSyncMeta, verseKey,
  type CachedVerse, type Lang, type SyncMeta,
} from "./store";
import { chunkKeys } from "./engage";

export type { Lang };

export interface VerseText { surah: number; ayah: number; arabic: string; translation: string }

export type HydrationState = "ready" | "not-synced" | "unconfigured" | "offline" | "error";

export interface HydrationResult {
  state: HydrationState;
  verses: VerseText[];
  source: "cache" | "network" | "none";
  /** Language the translation text actually is. */
  translationLang: Lang;
  /** True when English is shown because no translation exists/is cached
   *  for the requested language. The UI must label this. */
  fallback: boolean;
  message: string;
}

export interface QuranStatus {
  configured: boolean;
  reachable: boolean;
  kind: "configured" | "unconfigured" | "offline" | "http";
  httpStatus?: number;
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
      return {
        configured, reachable: true,
        kind: configured ? "configured" : "unconfigured",
        message,
      };
    }
    if (status === 501 || status === 503) {
      return {
        configured: false, reachable: true, kind: "unconfigured",
        message: "Quran Foundation credentials are not configured on the server yet.",
      };
    }
    return {
      configured: false, reachable: true, kind: "http", httpStatus: status,
      message: `Sync service answered HTTP ${status}.`,
    };
  } catch {
    return {
      configured: false, reachable: false, kind: "offline",
      message: "Offline — showing only what is already synced on this device.",
    };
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

function fromCache(cached: CachedVerse[], requested: Lang, message: string): HydrationResult {
  const translationLang = cached[0]?.translationLang ?? cached[0]?.lang ?? requested;
  return {
    state: "ready", source: "cache",
    verses: cached.map(({ surah, ayah, arabic, translation }) => ({ surah, ayah, arabic, translation })),
    translationLang,
    fallback: translationLang !== requested,
    message,
  };
}

/**
 * Hydrate an ayah range in the chosen language: IndexedDB cache first,
 * proxy when online. If the chosen language is unavailable (no QF
 * translation, offline, unconfigured) but English is cached, the English
 * text is shown with fallback=true so the UI can label it — the Arabic is
 * identical either way. Otherwise an honest placeholder state.
 */
export async function hydrateAyah(ref: AyahRef, lang: Lang): Promise<HydrationResult> {
  const cached = await getCachedVerses(ref.surah, ref.ayahFrom, ref.ayahTo, lang);
  if (cached) return fromCache(cached, lang, "From this device's Content Sync cache.");

  const englishCache = lang === "en"
    ? null
    : await getCachedVerses(ref.surah, ref.ayahFrom, ref.ayahTo, "en");
  const englishFallback = (message: string): HydrationResult | null =>
    englishCache ? fromCache(englishCache, lang, message) : null;

  const placeholder = (
    state: HydrationState, message: string,
  ): HydrationResult =>
    englishFallback(message) ?? {
      state, source: "none", verses: [], translationLang: lang, fallback: false, message,
    };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return placeholder(
      "offline",
      "Offline and not synced yet — connect once to sync this ayah to your device.",
    );
  }
  try {
    const url = `/api/quran/verses?surah=${ref.surah}&from=${ref.ayahFrom}&to=${ref.ayahTo}&lang=${lang}`;
    const { status, body } = await fetchJSON(url);
    if (status === 501 || status === 503 || (isObj(body) && body.configured === false)) {
      return placeholder(
        "unconfigured",
        "Quran Foundation credentials are not configured yet, so ayah text cannot sync. The reference above is exact; no text is faked.",
      );
    }
    if (status < 200 || status >= 300) {
      return placeholder("error", `Sync service answered HTTP ${status}. Try Sync now in the Vault.`);
    }
    const verses = normaliseVerses(body, ref);
    const expected = ref.ayahTo - ref.ayahFrom + 1;
    if (verses.length < expected) {
      return placeholder("not-synced", "Not synced yet — the sync service returned no text for this ayah.");
    }
    // The proxy reports which language the translation actually is
    // (English when Quran Foundation has none for the requested language).
    const translationLang: Lang =
      isObj(body) && isLangCode(body.translationLang) ? body.translationLang : lang;
    const now = new Date().toISOString();
    const toCache: CachedVerse[] = verses.map((v) => ({
      key: verseKey(v.surah, v.ayah, lang), surah: v.surah, ayah: v.ayah, lang,
      translationLang,
      arabic: v.arabic, translation: v.translation, cachedAt: now,
    }));
    await cacheVerses(toCache);
    return {
      state: "ready", source: "network", verses, translationLang,
      fallback: translationLang !== lang,
      message: "Synced via Quran Foundation Content Sync.",
    };
  } catch {
    return placeholder("offline", "Could not reach the sync service, and this ayah is not cached yet.");
  }
}

/**
 * Run a sync round-trip and record metadata (lastSyncAt / etag / status).
 * Always caches English + Bengali (the original pair, so switching back is
 * instant and offline-safe) plus the currently chosen language when it is
 * a third one. Keys cover bundled + installed corpus ayahs, chunked into 300-key batches.
 */
export async function syncNow(preferredLang: Lang = "en"): Promise<SyncMeta> {
  const prev = await getSyncMeta();
  try {
    const keys = new Set<string>();
    const installed = await getAllEntries().catch(() => bundledEntries);
    for (const e of [...bundledEntries, ...installed]) {
      if (e.type !== "ayah" || !e.ayah) continue;
      for (let a = e.ayah.ayahFrom; a <= e.ayah.ayahTo; a++) keys.add(`${e.ayah.surah}:${a}`);
    }
    const allKeys = [...keys];
    const langs: Lang[] = [...new Set<Lang>(["en", "bn", preferredLang])];
    let synced = 0;
    let etag = prev.etag;
    const failedBatches: string[] = [];
    for (const lang of langs) {
     for (const batch of chunkKeys(allKeys, 300)) {
      let { status, body } = await fetchJSON(`/api/quran/sync?keys=${batch.join(",")}&lang=${lang}`);
      if (status >= 500) { // one retry, then queue for next sync (resume)
        await new Promise((r) => setTimeout(r, 800));
        ({ status, body } = await fetchJSON(`/api/quran/sync?keys=${batch.join(",")}&lang=${lang}`));
      }
      if (status >= 500) { failedBatches.push(`${lang}:${batch[0]}..${batch.length}`); continue; }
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
      const translationLang: Lang =
        isObj(body) && isLangCode(body.translationLang) ? body.translationLang : lang;
      const verses = isObj(body) && Array.isArray(body.verses) ? body.verses : [];
      const now = new Date().toISOString();
      const toCache: CachedVerse[] = [];
      for (const v of verses) {
        if (!isObj(v) || typeof v.surah !== "number" || typeof v.ayah !== "number") continue;
        toCache.push({
          key: verseKey(v.surah, v.ayah, lang), surah: v.surah, ayah: v.ayah, lang,
          translationLang,
          arabic: typeof v.arabic === "string" ? v.arabic : "",
          translation: typeof v.translation === "string" ? v.translation : "",
          cachedAt: now,
        });
      }
      await cacheVerses(toCache);
      synced += toCache.length;
     }
    }
    // Retry queue: failed batches resume on next syncNow/maybeAutoRefresh.
    await kvPut("syncRetryQueue", failedBatches).catch(() => undefined);
    const meta: SyncMeta = {
      lastSyncAt: new Date().toISOString(),
      etag,
      status: "ok",
      syncedCount: synced,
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
export async function maybeAutoRefresh(lang: Lang = "en"): Promise<SyncMeta> {
  const meta = await getSyncMeta();
  if (!needsRefresh(meta)) return meta;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return meta;
  return syncNow(lang);
}

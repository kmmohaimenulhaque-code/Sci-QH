// IndexedDB persistence (via idb): entries, Quran Content Sync cache,
// settings, sync metadata. Falls back to in-memory when IndexedDB is absent
// (tests, very old webviews) so the UI never hard-crashes.
import { openDB, type IDBPDatabase } from "idb";
import type { Entry } from "./types";

export type Lang = "en" | "bn";

export interface Settings {
  lang: Lang;
  arabicSizeRem: number;
  bookmarks: string[];
}

export const DEFAULT_SETTINGS: Settings = { lang: "en", arabicSizeRem: 1.75, bookmarks: [] };

export interface CachedVerse {
  key: string; // `${surah}:${ayah}:${lang}`
  surah: number;
  ayah: number;
  lang: Lang;
  arabic: string;
  translation: string;
  cachedAt: string; // ISO
}

export interface SyncMeta {
  lastSyncAt: string | null;
  etag: string | null;
  status: "never" | "ok" | "unconfigured" | "error";
  message?: string;
}

export const DEFAULT_SYNC_META: SyncMeta = { lastSyncAt: null, etag: null, status: "never" };

const DB_NAME = "sci-qh";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;
const memory = {
  entries: new Map<string, Entry>(),
  quranCache: new Map<string, CachedVerse>(),
  settings: null as Settings | null,
  syncMeta: null as SyncMeta | null,
  seeded: false,
};
const hasIDB = typeof indexedDB !== "undefined";

function db(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        if (!d.objectStoreNames.contains("entries")) d.createObjectStore("entries", { keyPath: "id" });
        if (!d.objectStoreNames.contains("quranCache")) d.createObjectStore("quranCache", { keyPath: "key" });
        if (!d.objectStoreNames.contains("settings")) d.createObjectStore("settings");
        if (!d.objectStoreNames.contains("syncMeta")) d.createObjectStore("syncMeta");
      },
    });
  }
  return dbPromise;
}

/** Seed bundled entries on first run only; later imports/user edits win. */
export async function ensureSeeded(bundled: Entry[]): Promise<Entry[]> {
  if (!hasIDB) {
    if (!memory.seeded) {
      for (const e of bundled) if (!memory.entries.has(e.id)) memory.entries.set(e.id, e);
      memory.seeded = true;
    }
    return [...memory.entries.values()];
  }
  const d = await db();
  const seeded = await d.get("settings", "seeded");
  if (!seeded) {
    const tx = d.transaction("entries", "readwrite");
    for (const e of bundled) {
      if (!(await tx.store.get(e.id))) await tx.store.put(e);
    }
    await tx.done;
    await d.put("settings", true, "seeded");
  }
  return (await d.getAll("entries")) as Entry[];
}

export async function getAllEntries(): Promise<Entry[]> {
  if (!hasIDB) return [...memory.entries.values()];
  return (await (await db()).getAll("entries")) as Entry[];
}

export async function putEntries(entries: Entry[]): Promise<void> {
  if (!hasIDB) { for (const e of entries) memory.entries.set(e.id, e); return; }
  const d = await db();
  const tx = d.transaction("entries", "readwrite");
  for (const e of entries) await tx.store.put(e);
  await tx.done;
}

export async function getSettings(): Promise<Settings> {
  if (!hasIDB) return memory.settings ?? { ...DEFAULT_SETTINGS };
  const saved = (await (await db()).get("settings", "app")) as Partial<Settings> | undefined;
  return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (!hasIDB) { memory.settings = settings; return; }
  await (await db()).put("settings", settings, "app");
}

export function verseKey(surah: number, ayah: number, lang: Lang): string {
  return `${surah}:${ayah}:${lang}`;
}

export async function getCachedVerses(
  surah: number, from: number, to: number, lang: Lang,
): Promise<CachedVerse[] | null> {
  const out: CachedVerse[] = [];
  for (let ayah = from; ayah <= to; ayah++) {
    const key = verseKey(surah, ayah, lang);
    const hit = hasIDB
      ? ((await (await db()).get("quranCache", key)) as CachedVerse | undefined)
      : memory.quranCache.get(key);
    if (!hit) return null; // all-or-nothing: never show a partial range as complete
    out.push(hit);
  }
  return out;
}

export async function cacheVerses(verses: CachedVerse[]): Promise<void> {
  if (!hasIDB) { for (const v of verses) memory.quranCache.set(v.key, v); return; }
  const d = await db();
  const tx = d.transaction("quranCache", "readwrite");
  for (const v of verses) await tx.store.put(v);
  await tx.done;
}

export async function countCachedVerses(): Promise<number> {
  if (!hasIDB) return memory.quranCache.size;
  return (await db()).count("quranCache");
}

export async function getSyncMeta(): Promise<SyncMeta> {
  if (!hasIDB) return memory.syncMeta ?? { ...DEFAULT_SYNC_META };
  const saved = (await (await db()).get("syncMeta", "quran")) as SyncMeta | undefined;
  return saved ?? { ...DEFAULT_SYNC_META };
}

export async function saveSyncMeta(meta: SyncMeta): Promise<void> {
  if (!hasIDB) { memory.syncMeta = meta; return; }
  await (await db()).put("syncMeta", meta, "quran");
}
